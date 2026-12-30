import React, { useState, useEffect, useRef, useMemo } from "react";
import { motion } from "motion/react";
import {
  Brain,
  MessageSquare,
  BookOpen,
  Search,
  X,
  Pin,
  ExternalLink,
  Plus,
  Folder,
  Check,
} from "lucide-react";
import { ContextMemoryItem, Conversation } from "../types";
import { MemoryService } from "../services/memoryService";
import { UnifiedSearchResultItem } from "../lib/retrievalEngine";
import { Language, getTranslation } from "../lib/i18n";
import { ContextBuildReport } from "../lib/context/types";

interface ContextToolsModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialMode: "search_memories" | "search_conversations" | "search_context";
  conversations: Conversation[];
  activeConversation: Conversation | null;
  onInsertText: (textToInsert: string) => void;
  onSwitchConversation?: (id: string) => void;
  onOpenContextExplorer?: () => void;
  activeContextReport?: ContextBuildReport | null;
  initialQuery?: string;
  language?: Language;
}

export const ContextToolsModal: React.FC<ContextToolsModalProps> = ({
  isOpen,
  onClose,
  initialMode,
  conversations,
  activeConversation,
  onInsertText,
  onSwitchConversation,
  onOpenContextExplorer,
  activeContextReport,
  initialQuery = "",
  language = "en",
}) => {
  const t = (key: Parameters<typeof getTranslation>[1]) =>
    getTranslation(language, key);

  const [activeTab, setActiveTab] = useState<
    "search_memories" | "search_conversations" | "search_context"
  >(initialMode);
  const [query, setQuery] = useState("");
  const [selectedFolderId, setSelectedFolderId] = useState<string>("all");
  const [onlyPinned, setOnlyPinned] = useState(false);
  const [insertedId, setInsertedId] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);

  // Sync initialMode and optional initialQuery when modal opens
  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialMode);
      setQuery(initialQuery || "");
      setInsertedId(null);
      setTimeout(() => {
        inputRef.current?.focus();
      }, 50);
    }
  }, [isOpen, initialMode, initialQuery]);

  // Handle ESC key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  const folders = useMemo(() => MemoryService.getFolders(), [isOpen]);

  // Unified Search Results based on Active Tab
  const results: UnifiedSearchResultItem[] = useMemo(() => {
    if (!isOpen) return [];

    if (activeTab === "search_memories") {
      return MemoryService.searchMemories(query, {
        folderId: selectedFolderId === "all" ? undefined : selectedFolderId,
        onlyPinned: onlyPinned ? true : undefined,
        maxResults: 30,
      });
    } else if (activeTab === "search_conversations") {
      return MemoryService.searchConversations(query, conversations, {
        maxResults: 30,
      });
    } else if (activeTab === "search_context") {
      return MemoryService.searchActiveContext(query, activeConversation, {
        maxResults: 30,
      });
    }

    return [];
  }, [
    isOpen,
    activeTab,
    query,
    selectedFolderId,
    onlyPinned,
    conversations,
    activeConversation,
  ]);

  // Handle Insertion / Citation into Chat Composer
  const handleInsert = (item: UnifiedSearchResultItem) => {
    let textToInsert = "";

    if (item.type === "memory") {
      const rawMem = item.metadata?.rawObject as ContextMemoryItem | undefined;
      if (rawMem) {
        textToInsert = `[Context Memory: "${rawMem.title}" - ${rawMem.summary}${
          rawMem.keyFacts.length > 0
            ? ` | Facts: ${rawMem.keyFacts.join("; ")}`
            : ""
        }]`;
      } else {
        textToInsert = `[Memory: "${item.title}" - ${item.snippet}]`;
      }
    } else if (item.type === "conversation") {
      textToInsert = `[Reference from chat "${item.title}" (${item.subtitle}): "${item.snippet}"]`;
    } else if (item.type === "context") {
      textToInsert = `[Quoted from ${item.title}: "${item.snippet}"]`;
    } else if (item.type === "file") {
      textToInsert = `[Attached File Context: "${item.title}" - ${item.snippet}]`;
    }

    if (textToInsert) {
      onInsertText(textToInsert);
      setInsertedId(item.id);
      setTimeout(() => {
        onClose();
      }, 350);
    }
  };

  if (!isOpen) return null;

  const tabs: Array<{
    id: "search_memories" | "search_conversations" | "search_context";
    label: string;
    icon: React.FC<{ className?: string; strokeWidth?: number }>;
  }> = [
    {
      id: "search_memories",
      label: language === "fa" ? "حافظه‌ها" : "Memories",
      icon: Brain,
    },
    {
      id: "search_conversations",
      label: language === "fa" ? "گفتگوها" : "Conversations",
      icon: MessageSquare,
    },
    {
      id: "search_context",
      label: language === "fa" ? "متن فعال" : "Active context",
      icon: BookOpen,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/50 animate-fadeIn"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={
        language === "fa" ? "ابزارهای متنی و حافظه" : "Context & Memory Tools"
      }
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.98, y: 6 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.98, y: 6 }}
        transition={{ duration: 0.16, ease: "easeOut" }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[85vh] flex flex-col rounded-[var(--radius-card)] bg-[var(--surface-raised)] border border-[var(--border)] overflow-hidden text-[var(--text)]"
      >
        {/* Header */}
        <div className="px-5 pt-4 border-b border-[var(--border)] flex flex-col gap-3 shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="font-serif-display text-[20px] font-medium leading-tight text-[var(--text)]">
                {language === "fa"
                  ? "ابزارهای متنی و حافظه"
                  : "Context & Memory"}
              </h3>
              <p className="text-[12.5px] text-[var(--text-3)] mt-0.5">
                {language === "fa"
                  ? "جستجو در حافظه‌های عمومی، تاریخچه گفتگوها و متن فعال"
                  : "Search saved memories, conversation history, and active context"}
              </p>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {onOpenContextExplorer && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenContextExplorer();
                  }}
                  className="px-2.5 py-1.5 rounded-[var(--radius-control)] text-[12px] border border-[var(--border)] hover:bg-[var(--surface-hover)] text-[var(--text-2)] hover:text-[var(--text)] flex items-center gap-1.5 transition-colors cursor-pointer"
                  title={t("contextExplorer")}
                >
                  <Brain className="w-3.5 h-3.5" strokeWidth={1.6} />
                  <span className="hidden sm:inline">{t("contextExplorer")}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-[var(--radius-control)] text-[var(--text-3)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                title="Close (Esc)"
                aria-label="Close"
              >
                <X className="w-4 h-4" strokeWidth={1.6} />
              </button>
            </div>
          </div>

          {/* Underline Tabs */}
          <div className="flex items-center gap-5 -mb-px overflow-x-auto">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.id);
                    setQuery("");
                  }}
                  className={`flex items-center gap-1.5 pb-2.5 text-[13px] border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                    isActive
                      ? "border-[var(--accent)] text-[var(--text)] font-medium"
                      : "border-transparent text-[var(--text-3)] hover:text-[var(--text-2)]"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" strokeWidth={1.6} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Context Usage Strip */}
        {activeContextReport && (
          <div className="px-5 py-2 border-b border-[var(--border-subtle-token)] bg-[var(--surface)] flex items-center justify-between gap-3 text-[11.5px] font-mono">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-24 h-1 rounded-full bg-[var(--surface-active)] overflow-hidden shrink-0">
                <span
                  className={`block h-full transition-all ${
                    activeContextReport.isBlockedOverflow ||
                    activeContextReport.utilizationPercent >= 90
                      ? "bg-[var(--danger)]"
                      : activeContextReport.shouldCompact
                      ? "bg-[var(--warning-token)]"
                      : "bg-[var(--accent)]"
                  }`}
                  style={{
                    width: `${Math.min(
                      100,
                      Math.max(2, activeContextReport.utilizationPercent)
                    )}%`,
                  }}
                />
              </span>
              <span dir="ltr" className="text-[var(--text)]">
                {activeContextReport.usedTokens.toLocaleString()} /{" "}
                {activeContextReport.budget.inputBudget.toLocaleString()} tok
              </span>
              <span dir="ltr" className="text-[var(--text-3)] hidden sm:inline">
                ({activeContextReport.utilizationPercent}% ·{" "}
                {activeContextReport.tokenSource === "measured"
                  ? t("ctxMeasured")
                  : t("ctxEstimated")}
                )
              </span>
            </div>
            {activeContextReport.hasSummary && (
              <span className="text-[var(--success-token)] shrink-0">
                {t("ctxSummary")}
              </span>
            )}
          </div>
        )}

        {/* Search & Filters */}
        <div className="px-5 py-3 border-b border-[var(--border)] flex flex-col gap-2.5 shrink-0">
          <div className="relative">
            <Search
              className="w-4 h-4 absolute start-3 top-1/2 -translate-y-1/2 text-[var(--text-3)]"
              strokeWidth={1.6}
            />
            <input
              ref={inputRef}
              type="text"
              dir="auto"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                activeTab === "search_memories"
                  ? language === "fa"
                    ? "جستجو در حافظه‌ها، تصمیمات و حقایق..."
                    : "Search global memories, decisions, facts..."
                  : activeTab === "search_conversations"
                  ? language === "fa"
                    ? "جستجو در عنوان و متن گفتگوها..."
                    : "Search past conversations and dialogue turns..."
                  : language === "fa"
                  ? "جستجو در پیام‌ها و فایل‌های این گفتگو..."
                  : "Search messages, system prompt & attachments..."
              }
              className="w-full bg-[var(--canvas)] border border-[var(--border)] focus:border-[var(--focus-border)] rounded-[var(--radius-control)] ps-9 pe-8 py-2 text-[13.5px] text-[var(--text)] placeholder-[var(--text-3)] outline-none transition-colors"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="absolute end-2.5 top-1/2 -translate-y-1/2 text-[var(--text-3)] hover:text-[var(--text)] p-0.5 cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" strokeWidth={1.6} />
              </button>
            )}
          </div>

          {activeTab === "search_memories" && (
            <div className="flex items-center gap-2 flex-wrap text-[12px]">
              <div className="flex items-center gap-1.5">
                <Folder
                  className="w-3.5 h-3.5 text-[var(--text-3)]"
                  strokeWidth={1.6}
                />
                <select
                  value={selectedFolderId}
                  onChange={(e) => setSelectedFolderId(e.target.value)}
                  className="bg-[var(--canvas)] border border-[var(--border)] rounded-[var(--radius-control)] px-2 py-1 text-[12px] text-[var(--text-2)] outline-none cursor-pointer focus:border-[var(--focus-border)]"
                >
                  <option value="all">
                    {language === "fa" ? "همه دسته‌ها" : "All categories"}
                  </option>
                  {folders.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() => setOnlyPinned((prev) => !prev)}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--radius-control)] text-[12px] border transition-colors cursor-pointer ${
                  onlyPinned
                    ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text)]"
                    : "border-[var(--border)] text-[var(--text-2)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                }`}
              >
                <Pin className="w-3 h-3" strokeWidth={1.6} />
                <span>
                  {language === "fa" ? "فقط سنجاق‌شده‌ها" : "Pinned only"}
                </span>
              </button>

              <span className="text-[12px] text-[var(--text-3)] ms-auto">
                {results.length}{" "}
                {language === "fa" ? "مورد یافت شد" : "results"}
              </span>
            </div>
          )}
        </div>

        {/* Results List */}
        <div className="flex-1 overflow-y-auto px-5 custom-scrollbar min-h-[260px] max-h-[420px]">
          {results.length === 0 ? (
            <div className="py-14 flex flex-col items-center justify-center text-center px-4">
              <Search
                className="w-6 h-6 text-[var(--text-3)] mb-3"
                strokeWidth={1.5}
              />
              <h4 className="text-[14px] font-medium text-[var(--text)] mb-1">
                {language === "fa" ? "موردی یافت نشد" : "No results found"}
              </h4>
              <p className="text-[12.5px] text-[var(--text-3)] max-w-sm leading-relaxed">
                {query
                  ? language === "fa"
                    ? `هیچ نتیجه‌ای با عبارت "${query}" مطابقت نداشت.`
                    : `No matches for "${query}". Try different keywords or clear filters.`
                  : activeTab === "search_memories"
                  ? language === "fa"
                    ? "هنوز حافظه‌ای ثبت نشده است. با گفتگو یا در Context Explorer حافظه بسازید."
                    : "No memories saved yet. Memories are created from chats or in Context Explorer."
                  : language === "fa"
                  ? "هیچ پیامی برای نمایش وجود ندارد."
                  : "No messages available in this view."}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-subtle-token)]">
              {results.map((item) => {
                const isJustInserted = insertedId === item.id;
                const isMem = item.type === "memory";
                const isConv = item.type === "conversation";
                const rawMem = item.metadata?.rawObject as
                  | ContextMemoryItem
                  | undefined;

                return (
                  <div
                    key={item.id}
                    className="py-3.5 flex flex-col gap-1.5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2 min-w-0">
                        {isMem ? (
                          <Brain
                            className="w-4 h-4 text-[var(--text-3)] shrink-0"
                            strokeWidth={1.6}
                          />
                        ) : isConv ? (
                          <MessageSquare
                            className="w-4 h-4 text-[var(--text-3)] shrink-0"
                            strokeWidth={1.6}
                          />
                        ) : (
                          <BookOpen
                            className="w-4 h-4 text-[var(--text-3)] shrink-0"
                            strokeWidth={1.6}
                          />
                        )}

                        <h4
                          dir="auto"
                          className="font-medium text-[13.5px] text-[var(--text)] truncate"
                        >
                          {item.title}
                        </h4>

                        {rawMem?.isPinned && (
                          <Pin
                            className="w-3 h-3 text-[var(--text-3)] shrink-0"
                            strokeWidth={1.6}
                          />
                        )}

                        {rawMem?.importance && rawMem.importance !== "low" && (
                          <span className="text-[11px] text-[var(--text-3)] font-mono shrink-0">
                            {rawMem.importance}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {isConv &&
                          item.provenance.conversationId &&
                          onSwitchConversation && (
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onSwitchConversation(
                                  item.provenance.conversationId!
                                );
                              }}
                              className="px-2 py-1 rounded-[var(--radius-control)] text-[12px] border border-[var(--border)] hover:bg-[var(--surface-hover)] text-[var(--text-2)] hover:text-[var(--text)] flex items-center gap-1 transition-colors cursor-pointer"
                              title={
                                language === "fa"
                                  ? "رفتن به این گفتگو"
                                  : "Open conversation"
                              }
                            >
                              <ExternalLink
                                className="w-3 h-3"
                                strokeWidth={1.6}
                              />
                              <span className="hidden sm:inline">
                                {language === "fa" ? "باز کردن" : "Open"}
                              </span>
                            </button>
                          )}

                        <button
                          type="button"
                          onClick={() => handleInsert(item)}
                          disabled={isJustInserted}
                          className={`px-2.5 py-1 rounded-[var(--radius-control)] text-[12px] font-medium flex items-center gap-1 transition-colors cursor-pointer ${
                            isJustInserted
                              ? "bg-[var(--surface-active)] text-[var(--success-token)] border border-[var(--border)]"
                              : "bg-[var(--accent)] hover:opacity-90 text-[var(--accent-ink)]"
                          }`}
                        >
                          {isJustInserted ? (
                            <>
                              <Check className="w-3.5 h-3.5" strokeWidth={1.8} />
                              <span>
                                {language === "fa" ? "اضافه شد" : "Inserted"}
                              </span>
                            </>
                          ) : (
                            <>
                              <Plus className="w-3.5 h-3.5" strokeWidth={1.8} />
                              <span>
                                {isMem
                                  ? language === "fa"
                                    ? "درج"
                                    : "Insert"
                                  : isConv
                                  ? language === "fa"
                                    ? "نقل قول"
                                    : "Cite"
                                  : language === "fa"
                                  ? "نقل در پیام"
                                  : "Quote"}
                              </span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    {item.subtitle && (
                      <div className="text-[11.5px] font-mono text-[var(--text-3)] flex items-center gap-2 ps-6">
                        <span dir="auto">{item.subtitle}</span>
                        {item.metadata?.tokenEstimate && (
                          <span dir="ltr">
                            · ~{item.metadata.tokenEstimate} tok
                          </span>
                        )}
                      </div>
                    )}

                    <p
                      dir="auto"
                      className="text-[13px] text-[var(--text-2)] leading-relaxed line-clamp-3 ps-6"
                    >
                      {item.snippet}
                    </p>

                    {rawMem?.keyFacts && rawMem.keyFacts.length > 0 && (
                      <div className="flex flex-wrap gap-x-3 gap-y-1 ps-6 pt-0.5">
                        {rawMem.keyFacts.slice(0, 3).map((f, fIdx) => (
                          <span
                            key={fIdx}
                            dir="auto"
                            className="text-[11.5px] text-[var(--text-3)] truncate max-w-[260px]"
                          >
                            · {f}
                          </span>
                        ))}
                        {rawMem.keyFacts.length > 3 && (
                          <span className="text-[11.5px] text-[var(--text-3)]">
                            +{rawMem.keyFacts.length - 3} more
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-2.5 border-t border-[var(--border)] flex items-center justify-between text-[11.5px] text-[var(--text-3)] shrink-0">
          <span>
            {language === "fa"
              ? "حافظه مستقل از مدل"
              : "Application-level global memory"}
          </span>
          <span className="font-mono text-[11px]">Esc</span>
        </div>
      </motion.div>
    </div>
  );
};
