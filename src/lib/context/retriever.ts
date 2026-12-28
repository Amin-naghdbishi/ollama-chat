import { AppSettings, ChatMessage, Conversation } from "../../types";
import { extractKeywords, trigramSimilarity } from "../retrievalEngine";
import { ContextStore, contextStore } from "./store";
import { RetrievedSnippet, VectorEmbeddingRecord } from "./types";

export const DEFAULT_RETRIEVAL_TOP_K = 4;
export const DEFAULT_SEMANTIC_MIN_SCORE = 0.25;
export const DEFAULT_KEYWORD_MIN_SCORE = 0.18;
const MAX_INDEX_TEXT_CHARS = 2000;
const MAX_SNIPPET_CHARS = 500;

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a || !b || a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (!Number.isFinite(x) || !Number.isFinite(y)) return 0;
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return dot / denom;
}

function hashText(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `e${(h >>> 0).toString(16)}`;
}

function getOllamaEmbedUrl(settings: AppSettings): { url: string; headers: Record<string, string> } {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const baseUrl = (settings.endpoint || "http://127.0.0.1:11434").replace(/\/$/, "");
  if (settings.connectionMode === "direct") {
    return { url: `${baseUrl}/api/embed`, headers };
  }
  return {
    url: "/api/ollama/embed",
    headers: {
      ...headers,
      "x-ollama-endpoint": baseUrl,
    },
  };
}

/**
 * Calls native Ollama `/api/embed` endpoint with batch inputs.
 */
export async function fetchOllamaEmbeddings({
  settings,
  model,
  inputs,
  signal,
}: {
  settings: AppSettings;
  model: string;
  inputs: string[];
  signal?: AbortSignal;
}): Promise<number[][]> {
  if (!model || !model.trim()) {
    throw new Error("No embedding model selected.");
  }
  if (inputs.length === 0) return [];

  const rawModel = model.includes("::") ? model.split("::").slice(1).join("::") : model;
  const { url, headers } = getOllamaEmbedUrl(settings);

  const res = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: rawModel,
      input: inputs,
    }),
    signal,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Ollama /api/embed failed (${res.status}): ${errText.slice(0, 160)}`);
  }

  const data: any = await res.json();
  if (Array.isArray(data?.embeddings) && data.embeddings.every((v: any) => Array.isArray(v))) {
    return data.embeddings as number[][];
  }
  if (Array.isArray(data?.embedding) && inputs.length === 1) {
    return [data.embedding as number[]];
  }
  throw new Error("Unexpected /api/embed response format.");
}

function messageTextForIndex(msg: ChatMessage): string {
  const base = (msg.content || "").trim();
  if (!base) return "";
  return base.length > MAX_INDEX_TEXT_CHARS ? base.slice(0, MAX_INDEX_TEXT_CHARS) : base;
}

/**
 * Indexes unindexed or modified messages for a conversation in the IndexedDB vector store.
 */
export async function indexConversationEmbeddings({
  conversation,
  settings,
  model,
  store = contextStore,
  signal,
  maxBatchSize = 16,
}: {
  conversation: Pick<Conversation, "id" | "title" | "messages">;
  settings: AppSettings;
  model: string;
  store?: ContextStore;
  signal?: AbortSignal;
  maxBatchSize?: number;
}): Promise<{ indexedCount: number; skippedCount: number; removedCount: number }> {
  const existing = await store.getEmbeddingsByConversation(conversation.id);
  const existingByMsgId = new Map<string, VectorEmbeddingRecord>();
  for (const rec of existing) {
    existingByMsgId.set(rec.messageId, rec);
  }

  const liveMsgIds = new Set(conversation.messages.map((m) => m.id));
  const staleIds = existing
    .filter((rec) => !liveMsgIds.has(rec.messageId))
    .map((rec) => rec.messageId);
  const removedCount =
    staleIds.length > 0 ? await store.deleteEmbeddingsByMessageIds(conversation.id, staleIds) : 0;

  const toIndex: { msg: ChatMessage; text: string; contentHash: string }[] = [];
  let skippedCount = 0;

  for (const msg of conversation.messages) {
    if (msg.isStreaming || msg.isError) {
      skippedCount++;
      continue;
    }
    const text = messageTextForIndex(msg);
    if (!text) {
      skippedCount++;
      continue;
    }
    const contentHash = hashText(`${model}|${text}`);
    const prev = existingByMsgId.get(msg.id);
    if (prev && prev.model === model && prev.contentHash === contentHash && prev.vector.length > 0) {
      skippedCount++;
      continue;
    }
    toIndex.push({ msg, text, contentHash });
  }

  let indexedCount = 0;
  for (let i = 0; i < toIndex.length; i += maxBatchSize) {
    const batch = toIndex.slice(i, i + maxBatchSize);
    const vectors = await fetchOllamaEmbeddings({
      settings,
      model,
      inputs: batch.map((b) => b.text),
      signal,
    });
    if (vectors.length !== batch.length) {
      throw new Error("Embedding batch count mismatch.");
    }
    const now = Date.now();
    for (let j = 0; j < batch.length; j++) {
      const item = batch[j];
      const vec = vectors[j];
      if (!Array.isArray(vec) || vec.length === 0) continue;
      await store.saveEmbedding({
        id: `emb-${conversation.id}-${item.msg.id}-${model}`,
        conversationId: conversation.id,
        conversationTitle: conversation.title,
        messageId: item.msg.id,
        role: item.msg.role,
        text: item.text,
        model,
        vector: vec,
        contentHash: item.contentHash,
        createdAt: now,
      });
      indexedCount++;
    }
  }

  return { indexedCount, skippedCount, removedCount };
}

function scoreKeywordOverlap(query: string, queryKeywords: string[], candidateText: string): number {
  const lowerQuery = query.toLowerCase().trim();
  const lowerCand = candidateText.toLowerCase();
  if (!lowerQuery || !lowerCand) return 0;

  let kwHits = 0;
  for (const kw of queryKeywords) {
    if (lowerCand.includes(kw)) kwHits++;
  }
  const kwScore = queryKeywords.length > 0 ? kwHits / queryKeywords.length : 0;
  const fuzzy = trigramSimilarity(lowerQuery, lowerCand.slice(0, 600));
  const substringBonus = lowerCand.includes(lowerQuery) ? 0.25 : 0;
  return Math.min(1, kwScore * 0.65 + fuzzy * 0.35 + substringBonus);
}

function formatSnippetText(text: string): string {
  const compact = text.trim();
  if (compact.length <= MAX_SNIPPET_CHARS) return compact;
  return `${compact.slice(0, MAX_SNIPPET_CHARS)}…`;
}

export interface RetrieveContextSnippetsResult {
  snippets: RetrievedSnippet[];
  mode: "semantic" | "keyword" | "none";
  error?: string;
}

/**
 * Retrieves relevant historical snippets with explicit source attribution.
 * - Cross-conversation recall is OFF by default (`crossConversationRecall = false`).
 * - Tries Ollama `/api/embed` + cosine search in IndexedDB when `embeddingModel` is set.
 * - Gracefully falls back to keyword/trigram search when no model is selected or `/api/embed` fails.
 */
export async function retrieveContextSnippets({
  query,
  conversation,
  allConversations = [],
  settings,
  embeddingModel,
  crossConversationRecall = false,
  excludeMessageIds = [],
  maxResults = DEFAULT_RETRIEVAL_TOP_K,
  minSemanticScore = DEFAULT_SEMANTIC_MIN_SCORE,
  minKeywordScore = DEFAULT_KEYWORD_MIN_SCORE,
  store = contextStore,
  signal,
}: {
  query: string;
  conversation: Pick<Conversation, "id" | "title" | "messages">;
  allConversations?: Array<Pick<Conversation, "id" | "title" | "messages">>;
  settings: AppSettings;
  embeddingModel?: string;
  crossConversationRecall?: boolean;
  excludeMessageIds?: string[];
  maxResults?: number;
  minSemanticScore?: number;
  minKeywordScore?: number;
  store?: ContextStore;
  signal?: AbortSignal;
}): Promise<RetrieveContextSnippetsResult> {
  const trimmedQuery = (query || "").trim();
  if (!trimmedQuery) {
    return { snippets: [], mode: "none" };
  }

  const excludedSet = new Set(excludeMessageIds);
  const scopeConversations = crossConversationRecall
    ? [
        conversation,
        ...allConversations.filter((c) => c.id !== conversation.id),
      ]
    : [conversation];
  const allowedConvIds = new Set(scopeConversations.map((c) => c.id));
  const titleByConvId = new Map(scopeConversations.map((c) => [c.id, c.title || "Chat"]));

  let semanticError: string | undefined;

  // 1. Semantic retrieval via `/api/embed` + IndexedDB cosine search
  if (embeddingModel && embeddingModel.trim()) {
    try {
      const [queryVec] = await fetchOllamaEmbeddings({
        settings,
        model: embeddingModel,
        inputs: [trimmedQuery],
        signal,
      });

      if (queryVec && queryVec.length > 0) {
        const allEmbeddings = await store.getAllEmbeddings();
        const scored: { rec: VectorEmbeddingRecord; score: number }[] = [];

        for (const rec of allEmbeddings) {
          if (rec.model !== embeddingModel) continue;
          if (!allowedConvIds.has(rec.conversationId)) continue;
          if (excludedSet.has(rec.messageId)) continue;
          if (rec.vector.length !== queryVec.length) continue;

          const score = cosineSimilarity(queryVec, rec.vector);
          if (score >= minSemanticScore) {
            scored.push({ rec, score });
          }
        }

        if (scored.length > 0) {
          scored.sort((a, b) => b.score - a.score);
          const snippets: RetrievedSnippet[] = scored.slice(0, maxResults).map(({ rec, score }) => {
            const isCross = rec.conversationId !== conversation.id;
            const convTitle = rec.conversationTitle || titleByConvId.get(rec.conversationId) || "Chat";
            return {
              id: `sem-${rec.conversationId}-${rec.messageId}`,
              text: formatSnippetText(rec.text),
              sourceLabel: isCross
                ? `${convTitle} · ${rec.role} · msg:${rec.messageId}`
                : `${rec.role} · msg:${rec.messageId}`,
              sourceMessageIds: [rec.messageId],
              conversationId: rec.conversationId,
              score: Number(score.toFixed(4)),
            };
          });
          return { snippets, mode: "semantic" };
        }
      }
    } catch (err: any) {
      semanticError = err?.message || "Embedding retrieval failed; falling back to keyword search.";
    }
  }

  // 2. Keyword + trigram fallback (no network required)
  const queryKeywords = extractKeywords(trimmedQuery, 12);
  const keywordCandidates: {
    convId: string;
    convTitle: string;
    msg: ChatMessage;
    score: number;
  }[] = [];

  for (const conv of scopeConversations) {
    for (const msg of conv.messages) {
      if (msg.isStreaming || msg.isError) continue;
      if (excludedSet.has(msg.id)) continue;
      if (!msg.content || !msg.content.trim()) continue;
      const score = scoreKeywordOverlap(trimmedQuery, queryKeywords, msg.content);
      if (score >= minKeywordScore) {
        keywordCandidates.push({
          convId: conv.id,
          convTitle: conv.title || "Chat",
          msg,
          score,
        });
      }
    }
  }

  keywordCandidates.sort((a, b) => b.score - a.score);
  const snippets: RetrievedSnippet[] = keywordCandidates.slice(0, maxResults).map((c) => {
    const isCross = c.convId !== conversation.id;
    return {
      id: `kw-${c.convId}-${c.msg.id}`,
      text: formatSnippetText(c.msg.content),
      sourceLabel: isCross
        ? `${c.convTitle} · ${c.msg.role} · msg:${c.msg.id}`
        : `${c.msg.role} · msg:${c.msg.id}`,
      sourceMessageIds: [c.msg.id],
      conversationId: c.convId,
      score: Number(c.score.toFixed(4)),
    };
  });

  return {
    snippets,
    mode: snippets.length > 0 ? "keyword" : "none",
    error: semanticError,
  };
}
