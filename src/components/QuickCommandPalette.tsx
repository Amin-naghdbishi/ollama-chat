import React, { useState, useEffect } from "react";
import { Search, MessageSquare, Cpu, Plus, X, Brain } from "lucide-react";
import { Conversation, OllamaModel } from "../types";
import { Language } from "../lib/i18n";

interface QuickCommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  conversations: Conversation[];
  models: OllamaModel[];
  onSelectConversation: (id: string) => void;
  onSelectModel: (modelName: string) => void;
  onNewConversation: () => void;
  onOpenContextExplorer?: () => void;
  language?: Language;
}

export const QuickCommandPalette: React.FC<QuickCommandPaletteProps> = ({
  isOpen,
  onClose,
  conversations,
  models,
  onSelectConversation,
  onSelectModel,
  onNewConversation,
  onOpenContextExplorer,
  language = "en",
}) => {
  const isFa = language === "fa";
  const [query, setQuery] = useState("");

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (isOpen) onClose();
      }
      if (e.key === "Escape" && isOpen) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (isOpen) setQuery("");
  }, [isOpen]);

  if (!isOpen) return null;

  const q = query.trim().toLowerCase();
  const filteredChats = conversations.filter((c) =>
    c.title.toLowerCase().includes(q)
  );
  const filteredModels = models.filter((m) =>
    m.name.toLowerCase().includes(q)
  );
  const hasResults = filteredChats.length > 0 || filteredModels.length > 0;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-start justify-center pt-[14vh] p-4 animate-fadeIn"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={isFa ? "پالت دستورات سریع" : "Quick command palette"}
    >
      <div
        className="glass-surface relative w-full max-w-xl bg-[var(--surface-raised)] border border-[var(--border)] rounded-[var(--radius-card)] overflow-hidden flex flex-col max-h-[70vh] animate-scaleIn"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input */}
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[var(--border)]">
          <Search
            className="w-4 h-4 text-[var(--text-3)] shrink-0"
            strokeWidth={1.6}
          />
          <input
            type="text"
            dir="auto"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={isFa ? "جستجوی چت‌ها یا مدل‌ها..." : "Search chats or models..."}
            className="w-full bg-transparent text-[var(--text)] placeholder-[var(--text-3)] text-[14px] focus:outline-none"
            autoFocus
          />
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-[var(--radius-control)] text-[var(--text-3)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
            aria-label={isFa ? "بستن پالت دستورات" : "Close command palette"}
          >
            <X className="w-4 h-4" strokeWidth={1.6} />
          </button>
        </div>

        {/* Results */}
        <div className="flex-1 overflow-y-auto py-2 px-2 custom-scrollbar">
          {/* Quick Actions */}
          <div className="pb-2 mb-2 border-b border-[var(--border-subtle-token)] space-y-0.5">
            <button
              type="button"
              onClick={() => {
                onNewConversation();
                onClose();
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[var(--radius-control)] text-[13.5px] text-[var(--text)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer text-start"
            >
              <Plus
                className="w-4 h-4 text-[var(--text-2)] shrink-0"
                strokeWidth={1.6}
              />
              <span className="font-medium">{isFa ? "چت جدید" : "Start new chat"}</span>
            </button>

            {onOpenContextExplorer && (
              <button
                type="button"
                onClick={() => {
                  onOpenContextExplorer();
                  onClose();
                }}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[var(--radius-control)] text-[13.5px] text-[var(--text)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer text-start"
              >
                <Brain
                  className="w-4 h-4 text-[var(--text-2)] shrink-0"
                  strokeWidth={1.6}
                />
                <span className="font-medium">
                  {isFa ? "کاوشگر کانتکست و مدیریت حافظه" : "Context Explorer & Memory Manager"}
                </span>
              </button>
            )}
          </div>

          {/* Conversations */}
          {filteredChats.length > 0 && (
            <div className="mb-3">
              <div className="px-2.5 py-1 text-[11px] font-medium text-[var(--text-3)]">
                {isFa ? `گفتگوها (${filteredChats.length})` : `Chats (${filteredChats.length})`}
              </div>
              <div className="space-y-0.5">
                {filteredChats.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      onSelectConversation(c.id);
                      onClose();
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[var(--radius-control)] text-[13.5px] text-[var(--text-2)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)] transition-colors text-start cursor-pointer"
                  >
                    <MessageSquare
                      className="w-4 h-4 text-[var(--text-3)] shrink-0"
                      strokeWidth={1.6}
                    />
                    <span dir="auto" className="truncate flex-1">
                      {c.title}
                    </span>
                    <span
                      dir="ltr"
                      className="text-[11px] text-[var(--text-3)] font-mono shrink-0"
                    >
                      {c.modelId}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Models */}
          {filteredModels.length > 0 && (
            <div className="mb-1">
              <div className="px-2.5 py-1 text-[11px] font-medium text-[var(--text-3)]">
                {isFa ? `مدل‌های Ollama (${filteredModels.length})` : `Ollama models (${filteredModels.length})`}
              </div>
              <div className="space-y-0.5">
                {filteredModels.map((m) => (
                  <button
                    key={m.name}
                    type="button"
                    onClick={() => {
                      onSelectModel(m.name);
                      onClose();
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[var(--radius-control)] text-[13.5px] text-[var(--text-2)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)] transition-colors text-start cursor-pointer"
                  >
                    <Cpu
                      className="w-4 h-4 text-[var(--text-3)] shrink-0"
                      strokeWidth={1.6}
                    />
                    <span
                      dir="ltr"
                      className="font-mono text-[13px] text-[var(--text)] truncate"
                    >
                      {m.name}
                    </span>
                    {m.details?.parameter_size && (
                      <span
                        dir="ltr"
                        className="text-[11px] text-[var(--text-3)] font-mono ms-auto shrink-0"
                      >
                        {m.details.parameter_size}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          {q && !hasResults && (
            <div className="py-10 text-center text-[13px] text-[var(--text-3)]">
              {isFa
                ? `هیچ چت یا مدلی برای «${query}» پیدا نشد`
                : `No chats or models match "${query}"`}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2 border-t border-[var(--border)] flex items-center justify-between text-[11px] text-[var(--text-3)]">
          <span>
            {isFa
              ? "برای فیلتر کردن چت‌ها و مدل‌های نصب‌شده تایپ کنید"
              : "Type to filter chats and installed models"}
          </span>
          <span className="font-mono">Esc</span>
        </div>
      </div>
    </div>
  );
};
