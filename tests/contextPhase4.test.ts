import {
  buildContext,
  ContextStore,
  cosineSimilarity,
  indexConversationEmbeddings,
  retrieveContextSnippets,
} from "../src/lib/context";
import { ContextSummaryData } from "../src/lib/context/types";
import { translations } from "../src/lib/i18n";
import { DEFAULT_SETTINGS } from "../src/lib/storage";
import { AppSettings, ChatMessage } from "../src/types";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function makeMsg(
  id: string,
  role: "user" | "assistant",
  content: string,
  extra: Partial<ChatMessage> = {}
): ChatMessage {
  return {
    id,
    role,
    content,
    timestamp: Date.now(),
    ...extra,
  };
}

async function runTests() {
  console.log("--- Testing Phase 4 Semantic Retrieval & Fallback ---");

  const settings: AppSettings = {
    ...DEFAULT_SETTINGS,
    endpoint: "http://127.0.0.1:11434",
    connectionMode: "direct",
    numCtx: 4096,
    enableGlobalSystemPrompt: true,
    globalSystemPrompt: "Base system rule.",
  };

  // 1. Cosine similarity edge cases
  {
    assert(Math.abs(cosineSimilarity([1, 2, 3], [1, 2, 3]) - 1) < 1e-6, "Identical vectors should be 1");
    assert(Math.abs(cosineSimilarity([1, 0], [0, 1])) < 1e-6, "Orthogonal vectors should be 0");
    assert(Math.abs(cosineSimilarity([1, 0], [-1, 0]) + 1) < 1e-6, "Opposite vectors should be -1");
    assert(cosineSimilarity([], []) === 0, "Empty vectors should be 0");
    assert(cosineSimilarity([0, 0], [1, 2]) === 0, "Zero vector should be 0");
    assert(cosineSimilarity([1, 2], [1, 2, 3]) === 0, "Mismatched dimensions should be 0");
    assert(cosineSimilarity([NaN, 1], [1, 1]) === 0, "NaN element should safely return 0");
    console.log("✓ [PASS] cosineSimilarity math & edge cases");
  }

  // 2. ContextStore v2 embeddings CRUD (in-memory backend in Node)
  {
    const store = new ContextStore();
    await store.init();
    await store.saveEmbedding({
      id: "e1",
      conversationId: "c1",
      conversationTitle: "Chat 1",
      messageId: "m1",
      role: "user",
      text: "alpha",
      model: "nomic-embed-text",
      vector: [1, 0, 0],
      contentHash: "h1",
      createdAt: 1,
    });
    await store.saveEmbedding({
      id: "e2",
      conversationId: "c1",
      conversationTitle: "Chat 1",
      messageId: "m2",
      role: "assistant",
      text: "beta",
      model: "nomic-embed-text",
      vector: [0, 1, 0],
      contentHash: "h2",
      createdAt: 2,
    });
    await store.saveEmbedding({
      id: "e3",
      conversationId: "c2",
      conversationTitle: "Chat 2",
      messageId: "m3",
      role: "user",
      text: "gamma",
      model: "nomic-embed-text",
      vector: [0, 0, 1],
      contentHash: "h3",
      createdAt: 3,
    });

    assert((await store.getAllEmbeddings()).length === 3, "Expected 3 total embeddings");
    assert((await store.getEmbeddingsByConversation("c1")).length === 2, "Expected 2 embeddings in c1");

    const deletedCount = await store.deleteEmbeddingsByMessageIds("c1", ["m1"]);
    assert(deletedCount === 1, "Expected 1 embedding deleted by messageId");
    assert((await store.getEmbeddingsByConversation("c1")).length === 1, "Expected 1 remaining in c1");

    const deletedConv = await store.deleteEmbeddingsByConversation("c2");
    assert(deletedConv === 1, "Expected 1 embedding deleted by conversationId");
    assert((await store.getAllEmbeddings()).length === 1, "Expected 1 remaining total");

    await store.clearAll();
    assert((await store.getAllEmbeddings()).length === 0, "Expected 0 embeddings after clearAll");
    console.log("✓ [PASS] ContextStore v2 embeddings CRUD");
  }

  // 3. indexConversationEmbeddings batching, content-hash dedup, stale removal, and skipping streaming/error
  const originalFetch = globalThis.fetch;
  try {
    const store = new ContextStore();
    await store.init();
    const fetchCalls: string[][] = [];

    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      assert(String(url).endsWith("/api/embed"), `Expected /api/embed call, got ${String(url)}`);
      const body = JSON.parse(String(init?.body || "{}"));
      const inputs: string[] = body.input || [];
      fetchCalls.push(inputs);
      const embeddings = inputs.map((text) => {
        if (text.includes("postgres")) return [1, 0, 0];
        if (text.includes("docker")) return [0, 1, 0];
        if (text.includes("فارسی")) return [0, 0, 1];
        return [0.5, 0.5, 0];
      });
      return new Response(JSON.stringify({ embeddings }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    const conv1 = {
      id: "conv-1",
      title: "Infra Notes",
      messages: [
        makeMsg("u1", "user", "We chose postgres 16 with pgvector"),
        makeMsg("a1", "assistant", "Configured docker compose volume mounts"),
        makeMsg("s1", "assistant", "partial streaming", { isStreaming: true }),
        makeMsg("e1", "assistant", "failed reply", { isError: true }),
      ],
    };

    const first = await indexConversationEmbeddings({
      conversation: conv1,
      settings,
      model: "nomic-embed-text",
      store,
      maxBatchSize: 16,
    });
    assert(first.indexedCount === 2, `Expected 2 indexed, got ${first.indexedCount}`);
    assert(first.skippedCount === 2, `Expected 2 skipped (streaming+error), got ${first.skippedCount}`);
    assert(first.removedCount === 0, "Expected 0 removed on first run");
    assert(fetchCalls.length === 1 && fetchCalls[0].length === 2, "Expected single batched /api/embed request");

    // Second run with unchanged messages: deduped (0 fetch calls)
    const second = await indexConversationEmbeddings({
      conversation: conv1,
      settings,
      model: "nomic-embed-text",
      store,
    });
    assert(second.indexedCount === 0, "Unchanged messages must not be re-embedded");
    assert(fetchCalls.length === 1, "No network call expected when all hashes match");

    // Delete a1 -> stale vector must be removed
    const third = await indexConversationEmbeddings({
      conversation: { ...conv1, messages: [conv1.messages[0]] },
      settings,
      model: "nomic-embed-text",
      store,
    });
    assert(third.removedCount === 1, `Expected 1 stale vector removed, got ${third.removedCount}`);
    assert((await store.getEmbeddingsByConversation("conv-1")).length === 1, "Only u1 should remain indexed");
    console.log("✓ [PASS] indexConversationEmbeddings batching, dedup & stale cleanup");

    // 4. retrieveContextSnippets semantic search, dimension/model filtering, excludeMessageIds, & attribution
    await store.clearAll();
    await store.saveEmbedding({
      id: "emb-conv-1-u1-nomic",
      conversationId: "conv-1",
      conversationTitle: "Infra Notes",
      messageId: "u1",
      role: "user",
      text: "We chose postgres 16 with pgvector",
      model: "nomic-embed-text",
      vector: [1, 0, 0],
      contentHash: "h-u1",
      createdAt: 1,
    });
    // Mismatched model should be ignored
    await store.saveEmbedding({
      id: "emb-conv-1-wrong-model",
      conversationId: "conv-1",
      conversationTitle: "Infra Notes",
      messageId: "wm",
      role: "user",
      text: "wrong model entry",
      model: "other-embed-model",
      vector: [1, 0, 0],
      contentHash: "h-wm",
      createdAt: 2,
    });
    // Mismatched vector dimension should be ignored
    await store.saveEmbedding({
      id: "emb-conv-1-wrong-dim",
      conversationId: "conv-1",
      conversationTitle: "Infra Notes",
      messageId: "wd",
      role: "user",
      text: "wrong dim entry",
      model: "nomic-embed-text",
      vector: [1, 0],
      contentHash: "h-wd",
      createdAt: 3,
    });
    // Second conversation entry for cross-conversation recall safety check
    await store.saveEmbedding({
      id: "emb-conv-2-x1-nomic",
      conversationId: "conv-2",
      conversationTitle: "DB Migration Chat",
      messageId: "x1",
      role: "assistant",
      text: "postgres backup schedule runs nightly at 02:00 UTC",
      model: "nomic-embed-text",
      vector: [0.95, 0.05, 0],
      contentHash: "h-x1",
      createdAt: 4,
    });

    const conv2 = {
      id: "conv-2",
      title: "DB Migration Chat",
      messages: [makeMsg("x1", "assistant", "postgres backup schedule runs nightly at 02:00 UTC")],
    };

    // Cross-conversation recall OFF by default
    const semOff = await retrieveContextSnippets({
      query: "postgres database",
      conversation: conv1,
      allConversations: [conv1, conv2],
      settings,
      embeddingModel: "nomic-embed-text",
      store,
    });
    assert(semOff.mode === "semantic", `Expected semantic mode, got ${semOff.mode}`);
    assert(semOff.snippets.length === 1, `Expected only conv-1 match when cross-conv is off, got ${semOff.snippets.length}`);
    assert(semOff.snippets[0].conversationId === "conv-1", "Must not leak another conversation when flag is omitted");
    assert(semOff.snippets[0].sourceMessageIds[0] === "u1", "Expected sourceMessageIds=[u1]");
    assert(semOff.snippets[0].sourceLabel.includes("msg:u1"), "Expected source attribution label");
    assert(semOff.snippets[0].score === 1, "Expected cosine score 1 for identical vector");

    // Exclude already-active message id
    const semExcluded = await retrieveContextSnippets({
      query: "postgres database",
      conversation: conv1,
      allConversations: [conv1, conv2],
      settings,
      embeddingModel: "nomic-embed-text",
      excludeMessageIds: ["u1"],
      store,
    });
    assert(
      !semExcluded.snippets.some((s) => s.sourceMessageIds.includes("u1")),
      "Excluded message IDs must not appear in results"
    );

    // Cross-conversation recall explicitly ON
    const semOn = await retrieveContextSnippets({
      query: "postgres database",
      conversation: conv1,
      allConversations: [conv1, conv2],
      settings,
      embeddingModel: "nomic-embed-text",
      crossConversationRecall: true,
      store,
    });
    assert(semOn.mode === "semantic", "Expected semantic mode");
    const crossHit = semOn.snippets.find((s) => s.conversationId === "conv-2");
    assert(Boolean(crossHit), "Expected cross-conversation hit when explicitly enabled");
    assert(crossHit!.sourceLabel.includes("DB Migration Chat"), "Cross-chat hit must label source conversation title");
    console.log("✓ [PASS] Semantic retrieval, model/dim filtering & cross-conversation default OFF");

    // 5. Fallback to keyword/trigram search when /api/embed fails
    globalThis.fetch = (async () => {
      return new Response("embed offline", { status: 500 });
    }) as typeof fetch;

    const fbOnError = await retrieveContextSnippets({
      query: "docker compose",
      conversation: conv1,
      allConversations: [conv1, conv2],
      settings,
      embeddingModel: "nomic-embed-text",
      store,
    });
    assert(fbOnError.mode === "keyword", `Expected keyword fallback on HTTP 500, got ${fbOnError.mode}`);
    assert(Boolean(fbOnError.error), "Expected error metadata when falling back from failed /api/embed");
    assert(fbOnError.snippets.some((s) => s.sourceMessageIds.includes("a1")), "Expected docker message via keyword fallback");

    // Fallback when no embedding model is selected (no network call)
    const fbNoModel = await retrieveContextSnippets({
      query: "pgvector",
      conversation: conv1,
      allConversations: [conv1, conv2],
      settings,
      embeddingModel: "",
      store,
    });
    assert(fbNoModel.mode === "keyword", "Expected keyword mode when no embedding model selected");
    assert(!fbNoModel.error, "No error expected when keyword mode is used intentionally");
    assert(fbNoModel.snippets.some((s) => s.sourceMessageIds.includes("u1")), "Expected pgvector match");
    console.log("✓ [PASS] Keyword/trigram fallback on offline /api/embed & empty model");

    // 6. buildContext() ordering & accounting with retrieved snippets
    const now = Date.now();
    const summary: ContextSummaryData = {
      id: "sum-1",
      conversationId: "conv-1",
      version: 1,
      coveredMessageIds: [],
      coveredRange: { startId: "u1", endId: "u1", startIndex: 0, endIndex: 0 },
      goal: "Set up Postgres database",
      decisions: [{ text: "Use pgvector", sourceMessageIds: ["u1"] }],
      facts: [],
      constraints: [],
      openTasks: [],
      artifacts: [],
      createdAt: now,
      updatedAt: now,
    };

    const built = buildContext(
      { id: "conv-1", title: "Infra Notes", messages: [] },
      makeMsg("q-now", "user", "Explain backup retention"),
      "llama3.1:8b",
      settings,
      {
        summary,
        pinnedNotes: [{ id: "pin-1", text: "Always prefer UTC timestamps" }],
        retrievedSnippets: semOn.snippets.slice(0, 2),
      }
    );

    const sys = built.effectiveSystemPrompt;
    const idxBase = sys.indexOf("Base system rule.");
    const idxPin = sys.indexOf("Always prefer UTC timestamps");
    const idxSum = sys.indexOf("Set up Postgres database");
    const idxRet = sys.indexOf("[RETRIEVED |");
    assert(idxBase >= 0 && idxPin > idxBase && idxSum > idxPin && idxRet > idxSum, "Expected strict order: system -> pinned -> summary -> retrieved");
    assert(built.report.retrievedCount === 2, `Expected retrievedCount=2, got ${built.report.retrievedCount}`);
    assert(built.report.breakdown.retrieved > 0, "Expected non-zero breakdown.retrieved tokens");
    console.log("✓ [PASS] buildContext() assembly order & retrieved token accounting");

    // 7. EN/FA i18n keys exist
    for (const key of ["ctxEmbeddingModel", "ctxKeywordFallbackOnly", "ctxCrossConvRecall"] as const) {
      assert(Boolean(translations.en[key]), `Missing EN translation for ${key}`);
      assert(Boolean(translations.fa[key]), `Missing FA translation for ${key}`);
    }
    console.log("✓ [PASS] EN/FA retrieval translation keys");
  } finally {
    globalThis.fetch = originalFetch;
  }

  console.log("All Phase 4 tests passed.");
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
