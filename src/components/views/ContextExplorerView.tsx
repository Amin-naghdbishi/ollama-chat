import React, { useState, useEffect, useMemo } from "react";
import {
  Search,
  Trash2,
  Edit3,
  Pin,
  Layers,
  Zap,
  CheckSquare,
  Square,
  X,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  Play,
} from "lucide-react";
import {
  ContextMemoryItem,
  ContextMemoryFolder,
  ContextCompressionConfig,
  ContextCompressionEvent,
  Conversation,
  MemoryImportance,
  AppSettings,
  OllamaModel,
  MemoryAuditLogEntry,
  StressTestResult,
} from "../../types";
import { MemoryService } from "../../services/memoryService";
import { retrieveRelevantMemories } from "../../lib/contextCompressor";
import { Language, getTranslation } from "../../lib/i18n";
import {
  BuildContextResult,
  ContextSummaryData,
  ConversationContextOverrides,
  ConversationContextSettings,
} from "../../lib/context/types";
import { LiveContextPanel } from "../context/LiveContextPanel";

interface ContextExplorerViewProps {
  conversations: Conversation[];
  activeConversationId: string | null;
  selectedModel: string | null;
  models: OllamaModel[];
  settings: AppSettings;
  onBack: () => void;
  language?: Language;
  isEmbeddedInSettings?: boolean;
  liveBuildResult?: BuildContextResult | null;
  liveSummaryHistory?: ContextSummaryData[];
  liveOverrides?: ConversationContextOverrides | null;
  isCompactingLive?: boolean;
  onTogglePinMessage?: (messageId: string) => void;
  onToggleExcludeMessage?: (messageId: string) => void;
  onJumpToMessage?: (messageId: string) => void;
  onSaveSummaryEdit?: (updated: ContextSummaryData) => void;
  onRestoreSummaryVersion?: (summaryId: string) => void;
  onCompactNow?: () => Promise<void> | void;
  onCancelCompaction?: () => void;
  onSaveConversationSettings?: (next: ConversationContextSettings) => void;
  onNewChatWithSummary?: (summary: ContextSummaryData) => void;
}

export const ContextExplorerView: React.FC<ContextExplorerViewProps> = ({
  conversations,
  activeConversationId,
  selectedModel,
  models,
  settings,
  onBack,
  language = "en",
  isEmbeddedInSettings = false,
  liveBuildResult = null,
  liveSummaryHistory = [],
  liveOverrides = null,
  isCompactingLive = false,
  onTogglePinMessage = () => {},
  onToggleExcludeMessage = () => {},
  onJumpToMessage = () => {},
  onSaveSummaryEdit = () => {},
  onRestoreSummaryVersion = () => {},
  onCompactNow = () => {},
  onCancelCompaction = () => {},
  onSaveConversationSettings = () => {},
  onNewChatWithSummary = () => {},
}) => {
  const t = (key: Parameters<typeof getTranslation>[1]) => getTranslation(language, key);

  const [activeTab, setActiveTab] = useState<
    "live" | "memories" | "stresstest" | "history" | "audit" | "tester" | "settings"
  >(liveBuildResult ? "live" : "memories");

  const [memories, setMemories] = useState<ContextMemoryItem[]>(() => MemoryService.getMemories());
  const [folders] = useState<ContextMemoryFolder[]>(() => MemoryService.getFolders());
  const [config, setConfig] = useState<ContextCompressionConfig>(() => MemoryService.getConfig());
  const [events, setEvents] = useState<ContextCompressionEvent[]>(() => MemoryService.getEvents());
  const [auditLogs, setAuditLogs] = useState<MemoryAuditLogEntry[]>(() => MemoryService.getAuditLogs());
  const [, setStressTests] = useState<StressTestResult[]>(() => MemoryService.getStressTestResults());

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedImportance, setSelectedImportance] = useState<string>("all");
  const [selectedConvFilter, setSelectedConvFilter] = useState<string>("all");
  const [selectedMemoryIds, setSelectedMemoryIds] = useState<Set<string>>(new Set());
  const [editingMemory, setEditingMemory] = useState<Partial<ContextMemoryItem> | null>(null);
  const [testQuery, setTestQuery] = useState("");
  const [isRunningStressTest, setIsRunningStressTest] = useState(false);
  const [activeStressResult, setActiveStressResult] = useState<StressTestResult | null>(
    () => MemoryService.getStressTestResults()[0] || null
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    const unsub = MemoryService.subscribe((updated) => {
      setMemories(updated);
      setAuditLogs(MemoryService.getAuditLogs());
      setEvents(MemoryService.getEvents());
    });
    return unsub;
  }, []);

  const filteredMemories = useMemo(() => {
    return memories.filter((m) => {
      if (selectedImportance !== "all" && m.importance !== selectedImportance) return false;
      if (selectedConvFilter !== "all" && m.conversationId !== selectedConvFilter) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          m.title.toLowerCase().includes(q) ||
          m.summary.toLowerCase().includes(q) ||
          m.topics.some((topic) => topic.toLowerCase().includes(q)) ||
          m.keyFacts.some((f) => f.toLowerCase().includes(q)) ||
          m.tags.some((tag) => tag.toLowerCase().includes(q)) ||
          (m.requirements || []).some((r) => r.content.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [memories, selectedImportance, selectedConvFilter, searchQuery]);

  const totalTokensSaved = useMemo(
    () => events.reduce((sum, e) => sum + (e.savedTokens || 0), 0),
    [events]
  );

  const toggleSelectMemory = (id: string) => {
    const next = new Set(selectedMemoryIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedMemoryIds(next);
  };

  const handleCombineSelected = () => {
    if (selectedMemoryIds.size < 2) return;
    const meta = MemoryService.combineMemories(Array.from(selectedMemoryIds));
    if (meta) {
      setSelectedMemoryIds(new Set());
      setStatusMessage(`Combined ${meta.childMemoryIds?.length || selectedMemoryIds.size} memories.`);
      setTimeout(() => setStatusMessage(null), 3000);
    }
  };

  const handleSaveMemory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMemory || !editingMemory.title?.trim() || !editingMemory.summary?.trim()) return;
    if (editingMemory.id) {
      MemoryService.updateMemory(editingMemory.id, editingMemory);
    }
    setEditingMemory(null);
  };

  const handleManualCompressActiveChat = () => {
    const activeConv = conversations.find((c) => c.id === activeConversationId);
    if (!activeConv || activeConv.messages.length < 2) {
      setStatusMessage("Active conversation needs at least 2 messages to compress.");
      setTimeout(() => setStatusMessage(null), 3000);
      return;
    }

    const result = MemoryService.compressConversation({
      conversation: activeConv,
      modelName: selectedModel || "default-model",
      config,
      triggerReason: "manual",
    });

    if (result.success && result.memoryItem) {
      setStatusMessage(`Saved ~${result.savedTokens} tokens.`);
      setEvents(MemoryService.getEvents());
    } else {
      setStatusMessage(result.error || "Could not compress active chat.");
    }
    setTimeout(() => setStatusMessage(null), 3500);
  };

  const handleSaveConfig = (updates: Partial<ContextCompressionConfig>) => {
    setConfig(MemoryService.updateConfig(updates));
  };

  const handleRunStressTest = () => {
    setIsRunningStressTest(true);
    setTimeout(() => {
      const res = MemoryService.runStressTest();
      setActiveStressResult(res);
      setStressTests(MemoryService.getStressTestResults());
      setAuditLogs(MemoryService.getAuditLogs());
      setMemories(MemoryService.getMemories());
      setIsRunningStressTest(false);
    }, 300);
  };

  const testResults = useMemo(() => {
    if (!testQuery.trim()) return null;
    return retrieveRelevantMemories({
      query: testQuery,
      memories,
      activeModel: selectedModel || undefined,
      maxResults: config.maxRetrievedMemories || 5,
      maxTokenBudget: config.maxMemoryContextBudget || 1800,
      minRelevanceThreshold: config.minRelevanceThreshold ?? 0.35,
      getConversationById: (id) => conversations.find((c) => c.id === id),
    });
  }, [testQuery, memories, selectedModel, config, conversations]);

  const tabs: Array<{ id: typeof activeTab; label: string; count?: number }> = [
    { id: "live", label: t("ctxActiveTab"), count: liveBuildResult ? liveBuildResult.report.utilizationPercent : undefined },
    { id: "memories", label: "Memories", count: memories.length },
    { id: "stresstest", label: "Stress test" },
    { id: "history", label: "Compression log", count: events.length },
    { id: "audit", label: "Audit log", count: auditLogs.length },
    { id: "tester", label: "Recall tester" },
    { id: "settings", label: "Configuration" },
  ];

  return (
    <div className="settings-canvas flex-1 flex flex-col h-full bg-[var(--canvas)] text-[var(--text)] overflow-hidden font-sans-ui">
      {/* Header */}
      <header className="settings-header context-readable-panel h-14 border-b border-[var(--border-subtle-token)] px-4 sm:px-6 flex items-center justify-between gap-3 shrink-0 bg-[var(--canvas)]">
        <div className="flex items-center gap-3 min-w-0">
          {!isEmbeddedInSettings && (
            <>
              <button
                type="button"
                onClick={onBack}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-[var(--radius-control)] text-[13px] font-medium text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-4 h-4 rtl:rotate-180" strokeWidth={1.6} />
                <span>Back</span>
              </button>
              <span className="h-4 w-px bg-[var(--border-subtle-token)]" />
            </>
          )}
          <h1 className="font-serif-display text-[19px] font-medium text-[var(--text)] truncate">
            {language === "fa" ? "حافظه و کانتکست" : "Context & memory"}
          </h1>
          <span className="hidden sm:inline font-mono text-[12px] text-[var(--text-2)] tabular-nums">
            ~{totalTokensSaved.toLocaleString()} tok saved
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {statusMessage && (
            <span className="text-[12.5px] text-[var(--success-token)] hidden md:inline">
              {statusMessage}
            </span>
          )}
          <button
            type="button"
            onClick={handleManualCompressActiveChat}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] text-[13px] text-[var(--text)] transition-colors cursor-pointer"
          >
            <Zap className="w-3.5 h-3.5" strokeWidth={1.6} />
            <span className="hidden sm:inline">
              {language === "fa" ? "فشرده‌سازی چت" : "Compress chat"}
            </span>
          </button>
        </div>
      </header>

      {/* Underline Tab Bar */}
      <nav className="settings-canvas context-readable-panel border-b border-[var(--border-subtle-token)] px-4 sm:px-6 overflow-x-auto shrink-0 bg-[var(--canvas)]">
        <div className="flex items-center gap-5 min-w-max">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`py-3 -mb-px border-b-2 text-[13.5px] flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                activeTab === tab.id
                  ? "border-[var(--accent)] text-[var(--text)] font-medium"
                  : "border-transparent text-[var(--text-2)] hover:text-[var(--text)]"
              }`}
            >
              <span>{tab.label}</span>
              {tab.count !== undefined && (
                <span className="font-mono text-[11.5px] text-[var(--text-2)] tabular-nums">
                  {tab.id === "live" ? `${tab.count}%` : tab.count}
                </span>
              )}
            </button>
          ))}
        </div>
      </nav>

      {/* Body */}
      <div className="flex-1 flex flex-col overflow-hidden context-readable-panel">
        {activeTab === "live" && (
          <LiveContextPanel
            conversation={conversations.find((c) => c.id === activeConversationId) || null}
            buildResult={liveBuildResult}
            summaryHistory={liveSummaryHistory}
            overrides={liveOverrides}
            selectedModel={selectedModel}
            models={models}
            settings={settings}
            language={language}
            isCompacting={isCompactingLive}
            onTogglePinMessage={onTogglePinMessage}
            onToggleExcludeMessage={onToggleExcludeMessage}
            onJumpToMessage={onJumpToMessage}
            onSaveSummaryEdit={onSaveSummaryEdit}
            onRestoreSummaryVersion={onRestoreSummaryVersion}
            onCompactNow={onCompactNow}
            onCancelCompaction={onCancelCompaction}
            onSaveConversationSettings={onSaveConversationSettings}
            onNewChatWithSummary={onNewChatWithSummary}
          />
        )}

        {activeTab === "memories" && (
          <div className="flex-1 flex flex-col overflow-hidden p-5 sm:p-6 gap-4">
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <div className="relative flex-1 min-w-[200px] max-w-md">
                <Search
                  className="w-4 h-4 text-[var(--text-3)] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  strokeWidth={1.6}
                />
                <input
                  type="text"
                  dir="auto"
                  placeholder="Search memories..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] ps-9 pe-8 py-1.5 text-[13.5px] text-[var(--text)] placeholder-[var(--text-3)] focus:outline-none focus:border-[var(--focus-border)]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="absolute end-2.5 top-1/2 -translate-y-1/2 text-[var(--text-3)] hover:text-[var(--text)] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" strokeWidth={1.6} />
                  </button>
                )}
              </div>

              <select
                value={selectedImportance}
                onChange={(e) => setSelectedImportance(e.target.value)}
                aria-label="Filter by importance"
                className="rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] px-3 py-1.5 text-[13px] text-[var(--text)] focus:outline-none cursor-pointer"
              >
                <option value="all" className="bg-[var(--surface-raised)] text-[var(--text)]">All importance</option>
                <option value="critical" className="bg-[var(--surface-raised)] text-[var(--text)]">Critical</option>
                <option value="high" className="bg-[var(--surface-raised)] text-[var(--text)]">High</option>
                <option value="medium" className="bg-[var(--surface-raised)] text-[var(--text)]">Medium</option>
                <option value="low" className="bg-[var(--surface-raised)] text-[var(--text)]">Low</option>
              </select>

              <select
                value={selectedConvFilter}
                onChange={(e) => setSelectedConvFilter(e.target.value)}
                aria-label="Filter by conversation"
                className="rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] px-3 py-1.5 text-[13px] text-[var(--text)] focus:outline-none cursor-pointer max-w-[180px] truncate"
              >
                <option value="all" className="bg-[var(--surface-raised)] text-[var(--text)]">All chats</option>
                {conversations.map((c) => (
                  <option key={c.id} value={c.id} className="bg-[var(--surface-raised)] text-[var(--text)]">
                    {c.title}
                  </option>
                ))}
              </select>

              {selectedMemoryIds.size >= 2 && (
                <button
                  type="button"
                  onClick={handleCombineSelected}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-control)] bg-[var(--accent)] text-[var(--accent-ink)] text-[13px] font-medium cursor-pointer"
                >
                  <Layers className="w-3.5 h-3.5" strokeWidth={1.6} />
                  <span>Combine ({selectedMemoryIds.size})</span>
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto custom-scrollbar divide-y divide-[var(--border-subtle-token)] border-t border-[var(--border-subtle-token)]">
              {filteredMemories.length === 0 ? (
                <div className="py-16 text-center space-y-1.5">
                  <p className="font-serif-display text-[20px] font-medium text-[var(--text)]">
                    No memories yet
                  </p>
                  <p className="text-[13.5px] text-[var(--text-2)] max-w-md mx-auto">
                    Memories are created automatically near your context threshold, or when you compress a chat.
                  </p>
                </div>
              ) : (
                filteredMemories.map((mem) => {
                  const isSelected = selectedMemoryIds.has(mem.id);
                  return (
                    <div key={mem.id} className="py-4 space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
                          <button
                            type="button"
                            onClick={() => toggleSelectMemory(mem.id)}
                            className="text-[var(--text-2)] hover:text-[var(--text)] cursor-pointer shrink-0"
                          >
                            {isSelected ? (
                              <CheckSquare className="w-4 h-4 text-[var(--accent)]" strokeWidth={1.6} />
                            ) : (
                              <Square className="w-4 h-4" strokeWidth={1.6} />
                            )}
                          </button>
                          <h3 dir="auto" className="text-[14.5px] font-medium text-[var(--text)] truncate">
                            {mem.title}
                          </h3>
                          <span className="font-mono text-[11.5px] text-[var(--text-2)]">
                            cycle {mem.compressionCycle || 1} · v{mem.version || 1}
                          </span>
                          {mem.importance && (
                            <span className="text-[11.5px] text-[var(--text-2)] capitalize">
                              · {mem.importance}
                            </span>
                          )}
                          {mem.isAuthoritative === false && (
                            <span className="text-[11.5px] text-[var(--warning-token)]">· Superseded</span>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => MemoryService.togglePinMemory(mem.id)}
                            className={`p-1.5 rounded-[var(--radius-control)] transition-colors cursor-pointer ${
                              mem.isPinned
                                ? "text-[var(--accent)]"
                                : "text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)]"
                            }`}
                            title={mem.isPinned ? "Unpin memory" : "Pin memory"}
                          >
                            <Pin className={`w-3.5 h-3.5 ${mem.isPinned ? "fill-current" : ""}`} strokeWidth={1.6} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingMemory(mem)}
                            className="p-1.5 rounded-[var(--radius-control)] text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] cursor-pointer transition-colors"
                            title="Edit memory"
                          >
                            <Edit3 className="w-3.5 h-3.5" strokeWidth={1.6} />
                          </button>
                          <button
                            type="button"
                            onClick={() => MemoryService.deleteMemory(mem.id)}
                            className="p-1.5 rounded-[var(--radius-control)] text-[var(--text-2)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] cursor-pointer transition-colors"
                            title="Delete memory"
                          >
                            <Trash2 className="w-3.5 h-3.5" strokeWidth={1.6} />
                          </button>
                        </div>
                      </div>

                      <p dir="auto" className="text-[13.5px] text-[var(--text)] leading-relaxed ps-6">
                        {mem.summary}
                      </p>

                      {mem.keyFacts && mem.keyFacts.length > 0 && (
                        <ul className="ps-6 space-y-0.5 text-[12.5px] text-[var(--text-2)]">
                          {mem.keyFacts.map((fact, idx) => (
                            <li key={idx} dir="auto">
                              • {fact}
                            </li>
                          ))}
                        </ul>
                      )}

                      <div className="ps-6 flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--text-2)]">
                        <span>{(mem.topics || []).slice(0, 5).map((t) => `#${t}`).join(" ")}</span>
                        <span className="font-mono tabular-nums text-[var(--success-token)]">
                          → {mem.compressedTokenEstimate} tok ({Math.round(mem.compressionRatio * 100)}% saved)
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {activeTab === "stresstest" && (
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6 custom-scrollbar">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-0.5">
                <h2 className="text-[15px] font-medium text-[var(--text)]">
                  5-cycle recall stress test
                </h2>
                <p className="text-[13px] text-[var(--text-2)]">
                  Verifies that early facts and decisions remain recoverable after repeated compression cycles.
                </p>
              </div>
              <button
                type="button"
                onClick={handleRunStressTest}
                disabled={isRunningStressTest}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[var(--radius-control)] bg-[var(--accent)] text-[var(--accent-ink)] text-[13px] font-medium hover:brightness-105 disabled:opacity-50 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" strokeWidth={1.6} />
                <span>{isRunningStressTest ? "Running..." : "Run stress test"}</span>
              </button>
            </div>

            {activeStressResult ? (
              <div className="space-y-5">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-y border-[var(--border-subtle-token)] font-mono tabular-nums">
                  <div>
                    <div className="text-[11.5px] font-sans-ui text-[var(--text-2)]">Status</div>
                    <div className={`text-[14px] font-medium mt-0.5 ${activeStressResult.allPassed ? "text-[var(--success-token)]" : "text-[var(--warning-token)]"}`}>
                      {activeStressResult.allPassed ? "All passed" : "Partial pass"}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11.5px] font-sans-ui text-[var(--text-2)]">Tokens saved</div>
                    <div className="text-[14px] font-medium mt-0.5 text-[var(--text)]">~{activeStressResult.totalTokensSaved.toLocaleString()}</div>
                  </div>
                  <div>
                    <div className="text-[11.5px] font-sans-ui text-[var(--text-2)]">Reduction</div>
                    <div className="text-[14px] font-medium mt-0.5 text-[var(--text)]">{(activeStressResult.compressionRatio * 100).toFixed(0)}%</div>
                  </div>
                  <div>
                    <div className="text-[11.5px] font-sans-ui text-[var(--text-2)]">Cycles</div>
                    <div className="text-[14px] font-medium mt-0.5 text-[var(--text)]">{activeStressResult.totalCycles}</div>
                  </div>
                </div>

                <div className="divide-y divide-[var(--border-subtle-token)]">
                  {activeStressResult.probes.map((probe, i) => (
                    <div key={probe.probeId || i} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[13px]">
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-2">
                          {probe.passed ? (
                            <CheckCircle2 className="w-4 h-4 text-[var(--success-token)] shrink-0" strokeWidth={1.6} />
                          ) : (
                            <AlertCircle className="w-4 h-4 text-[var(--danger)] shrink-0" strokeWidth={1.6} />
                          )}
                          <span className="font-medium text-[var(--text)]">{probe.category}</span>
                        </div>
                        <p className="text-[12.5px] text-[var(--text-2)] ps-6">&ldquo;{probe.question}&rdquo;</p>
                      </div>
                      <span className="font-mono text-[12px] tabular-nums text-[var(--text-2)] shrink-0 ps-6 sm:ps-0">
                        {probe.passed ? "Passed" : "Failed"} · {(probe.relevanceScore * 100).toFixed(0)}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="py-12 text-center text-[13.5px] text-[var(--text-2)] border-t border-[var(--border-subtle-token)]">
                No stress test results yet.
              </p>
            )}
          </div>
        )}

        {activeTab === "history" && (
          <div className="flex-1 flex flex-col overflow-hidden p-5 sm:p-6 gap-4">
            <div className="flex items-center justify-between shrink-0">
              <p className="text-[13px] text-[var(--text-2)]">
                Recent automatic and manual context compressions.
              </p>
              {events.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    MemoryService.clearEvents();
                    setEvents([]);
                  }}
                  className="text-[12.5px] text-[var(--text-2)] hover:text-[var(--text)] cursor-pointer"
                >
                  Clear log
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto custom-scrollbar divide-y divide-[var(--border-subtle-token)] border-t border-[var(--border-subtle-token)]">
              {events.length === 0 ? (
                <p className="py-12 text-center text-[13.5px] text-[var(--text-2)]">
                  No compression events logged yet.
                </p>
              ) : (
                events.map((ev) => (
                  <div key={ev.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[13px]">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-[var(--text)] truncate">
                          {ev.conversationTitle || ev.conversationId}
                        </span>
                        <span className="text-[12px] text-[var(--text-2)]">
                          {ev.triggerReason === "threshold_exceeded" ? "Auto" : "Manual"}
                        </span>
                      </div>
                      <div className="font-mono text-[11.5px] text-[var(--text-2)]">
                        Cycle {ev.compressionCycle || 1} · {ev.modelName} · {ev.durationMs}ms
                      </div>
                    </div>
                    <span className="font-mono text-[12.5px] tabular-nums text-[var(--success-token)] shrink-0">
                      -{ev.savedTokens.toLocaleString()} tok ({ev.percentageAfter}% kept)
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {activeTab === "audit" && (
          <div className="flex-1 flex flex-col overflow-hidden p-5 sm:p-6 gap-4">
            <div className="flex items-center justify-between shrink-0">
              <p className="text-[13px] text-[var(--text-2)]">
                Immutable lifecycle log of memory updates and merges.
              </p>
              {auditLogs.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    MemoryService.clearAuditLogs();
                    setAuditLogs([]);
                  }}
                  className="text-[12.5px] text-[var(--text-2)] hover:text-[var(--text)] cursor-pointer"
                >
                  Clear log
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto custom-scrollbar divide-y divide-[var(--border-subtle-token)] border-t border-[var(--border-subtle-token)] text-[12.5px]">
              {auditLogs.length === 0 ? (
                <p className="py-12 text-center text-[13.5px] text-[var(--text-2)]">
                  No audit entries yet.
                </p>
              ) : (
                auditLogs.map((log) => (
                  <div key={log.id} className="py-2.5 flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11.5px] text-[var(--text-2)] uppercase">
                          {log.action}
                        </span>
                        <span dir="auto" className="text-[var(--text)]">{log.details}</span>
                      </div>
                    </div>
                    <span className="font-mono text-[11.5px] text-[var(--text-2)] shrink-0 tabular-nums">
                      {new Date(log.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {activeTab === "tester" && (
          <div className="flex-1 flex flex-col overflow-hidden p-5 sm:p-6 gap-4">
            <input
              type="text"
              dir="auto"
              placeholder="Enter a test prompt to see which memories are retrieved..."
              value={testQuery}
              onChange={(e) => setTestQuery(e.target.value)}
              className="w-full max-w-2xl rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] px-3.5 py-2.5 text-[14px] text-[var(--text)] placeholder-[var(--text-3)] focus:outline-none focus:border-[var(--focus-border)]"
            />

            {testResults && (
              <div className="flex-1 overflow-y-auto custom-scrollbar space-y-4 max-w-2xl">
                <p className="font-mono text-[12px] text-[var(--text-2)]">
                  Retrieved {testResults.memories.length} matches ({testResults.totalMemoryTokens} tokens)
                </p>
                <div className="divide-y divide-[var(--border-subtle-token)] border-t border-[var(--border-subtle-token)]">
                  {testResults.memories.map((mem) => (
                    <div key={mem.id} className="py-3 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[13.5px]">
                        <span dir="auto" className="font-medium text-[var(--text)]">{mem.title}</span>
                        <span className="font-mono text-[12px] text-[var(--text-2)] tabular-nums">
                          {((testResults.retrievalScores[mem.id] || 0) * 100).toFixed(1)}%
                        </span>
                      </div>
                      <p dir="auto" className="text-[13px] text-[var(--text)]">{mem.summary}</p>
                    </div>
                  ))}
                </div>
                <pre
                  dir="ltr"
                  className="force-ltr p-4 rounded-[var(--radius-card)] bg-[var(--code-bg)] border border-[var(--code-border)] text-[11.5px] font-mono text-[var(--code-text)] whitespace-pre-wrap"
                >
                  {testResults.formattedPromptContext || "No memory payload generated."}
                </pre>
              </div>
            )}
          </div>
        )}

        {activeTab === "settings" && (
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 custom-scrollbar">
            <div className="max-w-[var(--settings-max-width)] divide-y divide-[var(--border-subtle-token)]">
              <div className="flex items-center justify-between gap-6 py-4">
                <div className="space-y-0.5">
                  <div className="text-[14px] font-medium text-[var(--text)]">Enable compression</div>
                  <p className="text-[13px] text-[var(--text-2)]">
                    Monitor context usage and extract structured memories automatically.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={config.enabled}
                  onClick={() => handleSaveConfig({ enabled: !config.enabled })}
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                    config.enabled
                      ? "bg-[var(--accent)] border-[var(--accent)]"
                      : "bg-[var(--surface-raised)] border-[var(--border-strong-token)]"
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 rounded-full transition-transform ${
                      config.enabled
                        ? "translate-x-[18px] rtl:-translate-x-[18px] bg-[var(--accent-ink)]"
                        : "translate-x-[2px] rtl:-translate-x-[2px] bg-[var(--text-2)]"
                    }`}
                  />
                </button>
              </div>

              {[
                {
                  label: t("triggerThreshold"),
                  value: `${config.triggerThresholdPercent}%`,
                  min: 50,
                  max: 95,
                  step: 5,
                  current: config.triggerThresholdPercent,
                  onChange: (v: number) => handleSaveConfig({ triggerThresholdPercent: v }),
                },
                {
                  label: t("preserveTurns"),
                  value: `${config.preserveRecentTurns} turns`,
                  min: 1,
                  max: 10,
                  step: 1,
                  current: config.preserveRecentTurns,
                  onChange: (v: number) => handleSaveConfig({ preserveRecentTurns: v }),
                },
                {
                  label: "Max injected memories",
                  value: `${config.maxRetrievedMemories}`,
                  min: 1,
                  max: 12,
                  step: 1,
                  current: config.maxRetrievedMemories,
                  onChange: (v: number) => handleSaveConfig({ maxRetrievedMemories: v }),
                },
                {
                  label: "Min relevance threshold",
                  value: `${Math.round((config.minRelevanceThreshold ?? 0.35) * 100)}%`,
                  min: 15,
                  max: 80,
                  step: 5,
                  current: Math.round((config.minRelevanceThreshold ?? 0.35) * 100),
                  onChange: (v: number) => handleSaveConfig({ minRelevanceThreshold: v / 100 }),
                },
                {
                  label: "Deduplication threshold",
                  value: `${Math.round((config.deduplicationThreshold ?? 0.75) * 100)}%`,
                  min: 50,
                  max: 95,
                  step: 5,
                  current: Math.round((config.deduplicationThreshold ?? 0.75) * 100),
                  onChange: (v: number) => handleSaveConfig({ deduplicationThreshold: v / 100 }),
                },
              ].map((slider) => (
                <div key={slider.label} className="flex items-center justify-between gap-6 py-4">
                  <div className="text-[14px] font-medium text-[var(--text)]">{slider.label}</div>
                  <div className="flex items-center gap-3">
                    <input
                      type="range"
                      min={slider.min}
                      max={slider.max}
                      step={slider.step}
                      value={slider.current}
                      onChange={(e) => slider.onChange(Number(e.target.value))}
                      className="w-32 sm:w-40 accent-[var(--accent)] cursor-pointer"
                    />
                    <span className="font-mono text-[12.5px] tabular-nums text-[var(--text-2)] w-16 text-end">
                      {slider.value}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Edit Memory Modal */}
      {editingMemory && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4 animate-fadeIn"
          onClick={() => setEditingMemory(null)}
        >
          <div
            className="w-full max-w-lg rounded-[var(--radius-card)] bg-[var(--surface-raised)] border border-[var(--border)] p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle-token)]">
              <h3 className="font-serif-display text-[20px] font-medium text-[var(--text)]">
                {editingMemory.id ? "Edit memory" : "Create memory"}
              </h3>
              <button
                type="button"
                onClick={() => setEditingMemory(null)}
                className="p-1 rounded-[6px] text-[var(--text-3)] hover:text-[var(--text)] cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.6} />
              </button>
            </div>

            <form onSubmit={handleSaveMemory} className="space-y-4">
              <label className="block space-y-1">
                <span className="text-[13px] font-medium text-[var(--text-2)]">Title</span>
                <input
                  type="text"
                  dir="auto"
                  required
                  value={editingMemory.title || ""}
                  onChange={(e) => setEditingMemory({ ...editingMemory, title: e.target.value })}
                  className="w-full rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] px-3 py-2 text-[14px] text-[var(--text)] focus:outline-none focus:border-[var(--focus-border)]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[13px] font-medium text-[var(--text-2)]">Summary</span>
                <textarea
                  dir="auto"
                  required
                  rows={4}
                  value={editingMemory.summary || ""}
                  onChange={(e) => setEditingMemory({ ...editingMemory, summary: e.target.value })}
                  className="w-full rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] px-3 py-2 text-[14px] text-[var(--text)] focus:outline-none focus:border-[var(--focus-border)]"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-[13px] font-medium text-[var(--text-2)]">Importance</span>
                  <select
                    value={editingMemory.importance || "medium"}
                    onChange={(e) =>
                      setEditingMemory({
                        ...editingMemory,
                        importance: e.target.value as MemoryImportance,
                      })
                    }
                    className="w-full rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] px-3 py-2 text-[13.5px] text-[var(--text)] focus:outline-none"
                  >
                    <option value="critical" className="bg-[var(--surface-raised)] text-[var(--text)]">Critical</option>
                    <option value="high" className="bg-[var(--surface-raised)] text-[var(--text)]">High</option>
                    <option value="medium" className="bg-[var(--surface-raised)] text-[var(--text)]">Medium</option>
                    <option value="low" className="bg-[var(--surface-raised)] text-[var(--text)]">Low</option>
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-[13px] font-medium text-[var(--text-2)]">Folder</span>
                  <select
                    value={editingMemory.folderId || ""}
                    onChange={(e) =>
                      setEditingMemory({
                        ...editingMemory,
                        folderId: e.target.value || undefined,
                      })
                    }
                    className="w-full rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] px-3 py-2 text-[13.5px] text-[var(--text)] focus:outline-none"
                  >
                    <option value="" className="bg-[var(--surface-raised)] text-[var(--text)]">No folder</option>
                    {folders.map((f) => (
                      <option key={f.id} value={f.id} className="bg-[var(--surface-raised)] text-[var(--text)]">
                        {f.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[var(--border-subtle-token)]">
                <button
                  type="button"
                  onClick={() => setEditingMemory(null)}
                  className="px-3 py-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] text-[13px] text-[var(--text-2)] hover:text-[var(--text)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-[var(--radius-control)] bg-[var(--accent)] text-[var(--accent-ink)] text-[13px] font-medium hover:brightness-105 cursor-pointer"
                >
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
