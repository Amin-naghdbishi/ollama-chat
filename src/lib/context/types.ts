import { ChatMessage, FileAttachment, MessageRole } from "../../types";

export type ContextItemKind =
  | "system"
  | "pinned"
  | "summary"
  | "retrieved"
  | "recent"
  | "new_message"
  | "attachment"
  | "tool";

export type TokenSource = "estimated" | "measured";

export interface ContextAssemblyItem {
  id: string;
  kind: ContextItemKind;
  label: string;
  role?: MessageRole;
  sourceMessageIds: string[];
  tokens: number;
  isEstimate: boolean;
  included: boolean;
  reason: string;
  preview?: string;
  isPinned?: boolean;
  isExcluded?: boolean;
  attachmentName?: string;
}

export interface ContextBreakdown {
  system: number;
  pinned: number;
  summary: number;
  retrieved: number;
  recent: number;
  attachments: number;
  reserve: number;
  safetyMargin: number;
  free: number;
}

export type ContextWarningCode =
  | "pinned_exceeds_budget"
  | "summary_exceeds_budget"
  | "single_message_too_large"
  | "new_message_too_large"
  | "near_threshold"
  | "over_budget"
  | "clamped_to_model_max"
  | "system_prompt_large"
  | "recent_turns_trimmed"
  | "ollama_flags_unverified";

export interface ContextWarning {
  code: ContextWarningCode;
  severity: "info" | "warning" | "error";
  message: string;
  messageFa: string;
  itemId?: string;
}

export interface ModelTokenCalibration {
  modelId: string;
  multiplier: number;
  sampleCount: number;
  lastPromptEvalCount?: number;
  lastEstimatedTokens?: number;
  lastUpdatedAt: number;
  rejectedOutliers: number;
}

export interface BudgetCalculation {
  numCtx: number;
  requestedNumCtx: number;
  modelMaxCtx?: number;
  wasClamped: boolean;
  outputReserve: number;
  safetyMargin: number;
  inputBudget: number;
  triggerThresholdTokens: number;
  targetTokensAfterCompaction: number;
  triggerThresholdPercent: number;
  targetPercent: number;
  thinkingEnabled: boolean;
}

export interface SummaryEntry {
  text: string;
  sourceMessageIds: string[];
}

export interface ContextSummaryData {
  id: string;
  conversationId: string;
  version: number;
  coveredMessageIds: string[];
  coveredRange?: {
    startId: string;
    endId: string;
    startIndex: number;
    endIndex: number;
  };
  goal: string;
  decisions: SummaryEntry[];
  facts: SummaryEntry[];
  constraints: SummaryEntry[];
  openTasks: SummaryEntry[];
  artifacts: SummaryEntry[];
  userEdited?: boolean;
  invalidated?: boolean;
  invalidatedReason?: string;
  previousVersion?: number;
  modelUsed?: string;
  createdAt: number;
  updatedAt: number;
  sourceHash?: string;
  formattedText?: string;
}

export interface RetrievedSnippet {
  id: string;
  text: string;
  sourceLabel: string;
  sourceMessageIds: string[];
  conversationId?: string;
  score?: number;
}

export interface PinnedNote {
  id: string;
  text: string;
  label?: string;
  sourceMessageIds?: string[];
}

export interface ConversationContextSettings {
  numCtx?: number;
  outputReserve?: number;
  triggerThresholdPercent?: number;
  targetPercent?: number;
  preserveRecentUserTurns?: number;
  summarizerModel?: string;
  autoCompact?: boolean;
  embeddingModel?: string;
  crossConversationRecall?: boolean;
}

export interface ContextBuildReport {
  items: ContextAssemblyItem[];
  budget: BudgetCalculation;
  usedTokens: number;
  freeTokens: number;
  utilizationPercent: number;
  breakdown: ContextBreakdown;
  systemPromptSource: "conversation" | "model" | "global" | "none";
  effectiveSystemPrompt: string;
  assemblyOrder: ContextItemKind[];
  coveredMessageIdsReplaced: string[];
  pinnedItemCount: number;
  excludedItemCount: number;
  retrievedCount: number;
  hasSummary: boolean;
  isOverBudget: boolean;
  isBlockedOverflow: boolean;
  shouldCompact: boolean;
  overflowMessage?: string;
  overflowMessageFa?: string;
  warnings: ContextWarning[];
  calibration: {
    modelId: string;
    multiplier: number;
    source: TokenSource;
    sampleCount: number;
  };
  measuredPromptTokens?: number;
  tokenSource: TokenSource;
  timestamp: number;
}

export interface BuiltChatMessage {
  role: MessageRole;
  content: string;
  images?: string[];
  sourceMessageIds: string[];
  attachments?: FileAttachment[];
}

export interface BuildContextResult {
  messages: BuiltChatMessage[];
  chatMessages: ChatMessage[];
  effectiveSystemPrompt: string;
  report: ContextBuildReport;
}

export interface BuildContextOptions {
  modelMaxCtx?: number;
  providerContextLength?: number;
  thinkingEnabled?: boolean;
  summary?: ContextSummaryData | null;
  pinnedMessageIds?: string[];
  excludedMessageIds?: string[];
  pinnedNotes?: PinnedNote[];
  retrievedSnippets?: RetrievedSnippet[];
  calibration?: ModelTokenCalibration | null;
  conversationSettings?: ConversationContextSettings;
  outputReserve?: number;
  triggerThresholdPercent?: number;
  targetPercent?: number;
  preserveRecentUserTurns?: number;
  measuredPromptTokens?: number;
  now?: number;
}

// ---------------------------------------------------------------------------
// Phase 2: Store, Tier 1 & Tier 2 Compaction Types
// ---------------------------------------------------------------------------

export interface Tier1Replacement {
  messageId: string;
  kind: "attachment" | "code_block" | "log_output";
  name: string;
  originalChars: number;
  savedTokensEstimate: number;
  placeholder: string;
}

export interface Tier1CompactionResult {
  messages: ChatMessage[];
  replacements: Tier1Replacement[];
  totalOriginalChars: number;
  totalSavedTokensEstimate: number;
}

export interface CompactionMarker {
  id: string;
  conversationId: string;
  summaryVersion: number;
  coveredCount: number;
  tier1Replacements: number;
  savedTokensEstimate: number;
  modelUsed?: string;
  createdAt: number;
  afterMessageId?: string;
}

export interface ConversationContextOverrides {
  conversationId: string;
  pinnedMessageIds: string[];
  excludedMessageIds: string[];
  pinnedNotes: PinnedNote[];
  markers: CompactionMarker[];
  updatedAt: number;
}

export interface MigratedLegacyMemory {
  id: string;
  legacyData: Record<string, any>;
  migratedAt: number;
  source: "localStorage";
}

export interface ContextStoreExport {
  schemaVersion: number;
  exportedAt: number;
  summaries: ContextSummaryData[];
  calibrations: ModelTokenCalibration[];
  overrides: ConversationContextOverrides[];
  legacyMemories: MigratedLegacyMemory[];
}

export type CompactionStatus = "idle" | "running" | "error" | "cancelled";

export interface CompactionState {
  status: CompactionStatus;
  conversationId: string;
  chunkIndex?: number;
  totalChunks?: number;
  startedAt?: number;
  lastError?: string;
}

export interface SummarizerLLMResult {
  summary: Omit<
    ContextSummaryData,
    "id" | "conversationId" | "version" | "coveredMessageIds" | "createdAt" | "updatedAt"
  >;
  rawText: string;
}

// ---------------------------------------------------------------------------
// Phase 4: Semantic Retrieval & Embeddings
// ---------------------------------------------------------------------------

export interface VectorEmbeddingRecord {
  id: string;
  conversationId: string;
  conversationTitle?: string;
  messageId: string;
  role: MessageRole;
  text: string;
  model: string;
  vector: number[];
  contentHash: string;
  createdAt: number;
}


