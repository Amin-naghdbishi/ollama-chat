import React, { useState, useRef, useEffect } from "react";
import { ChatMessage } from "../types";
import { Language } from "../lib/i18n";

interface QuestionNavigatorProps {
  messages: ChatMessage[];
  activeMessageId: string | null;
  onSelectQuestion: (messageId: string) => void;
  language?: Language;
}

interface QuestionItem {
  id: string;
  index: number;
  firstLine: string;
}

const MAX_VISIBLE_MARKERS = 14;

export const QuestionNavigator: React.FC<QuestionNavigatorProps> = ({
  messages,
  activeMessageId,
  onSelectQuestion,
  language = "en",
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const userQuestions: QuestionItem[] = React.useMemo(() => {
    return messages
      .filter((m) => m.role === "user")
      .map((m, idx) => {
        const raw = m.content.trim().replace(/\s+/g, " ");
        let firstLine = m.content.trim().split("\n")[0]?.trim() || raw;
        if (!firstLine && m.attachments && m.attachments.length > 0) {
          firstLine = language === "fa" ? "پیوست فایل یا تصویر" : "Attached file";
        }
        if (!firstLine) {
          firstLine = language === "fa" ? `سؤال ${idx + 1}` : `Question ${idx + 1}`;
        }
        return {
          id: m.id,
          index: idx + 1,
          firstLine,
        };
      });
  }, [messages, language]);

  const currentActiveIndex = userQuestions.findIndex(
    (q) => q.id === activeMessageId
  );
  const effectiveActiveIndex =
    currentActiveIndex >= 0
      ? currentActiveIndex
      : Math.max(0, userQuestions.length - 1);
  const activeQuestion = userQuestions[effectiveActiveIndex] || userQuestions[0];

  const visibleMarkers = React.useMemo(() => {
    if (userQuestions.length <= MAX_VISIBLE_MARKERS) return userQuestions;
    let start = Math.max(
      0,
      effectiveActiveIndex - Math.floor(MAX_VISIBLE_MARKERS / 2)
    );
    let end = start + MAX_VISIBLE_MARKERS;
    if (end > userQuestions.length) {
      end = userQuestions.length;
      start = Math.max(0, end - MAX_VISIBLE_MARKERS);
    }
    return userQuestions.slice(start, end);
  }, [userQuestions, effectiveActiveIndex]);

  useEffect(() => {
    if (isOpen && listRef.current && activeQuestion) {
      const el = listRef.current.querySelector(
        `[data-q-id="${activeQuestion.id}"]`
      );
      if (el) {
        el.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }
    }
  }, [isOpen, activeQuestion?.id]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

  if (userQuestions.length === 0) return null;

  const openMenu = () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setIsOpen(true);
  };

  const scheduleClose = () => {
    closeTimerRef.current = setTimeout(() => setIsOpen(false), 180);
  };

  const handleSelect = (id: string) => {
    onSelectQuestion(id);
    setIsOpen(false);
  };

  const isRtl = language === "fa";

  return (
    <nav
      className={`fixed ${
        isRtl ? "left-2.5 sm:left-3.5" : "right-2.5 sm:right-3.5"
      } top-1/2 -translate-y-1/2 z-30 hidden sm:flex items-center select-none`}
      onMouseEnter={openMenu}
      onMouseLeave={scheduleClose}
      onFocus={openMenu}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          scheduleClose();
        }
      }}
      aria-label={isRtl ? "پیمایش بین سؤال‌ها" : "Question navigator"}
    >
      {/* Minimal subtle ticks rail */}
      <div className="flex flex-col items-end gap-2 py-2 px-1 cursor-pointer">
        {visibleMarkers.map((q) => {
          const isActive = q.id === activeQuestion?.id;
          return (
            <button
              key={q.id}
              type="button"
              onClick={() => handleSelect(q.id)}
              aria-label={
                isRtl ? `رفتن به سؤال ${q.index}` : `Jump to question ${q.index}`
              }
              aria-current={isActive ? "true" : undefined}
              className="py-0.5 flex items-center justify-end cursor-pointer focus-visible:outline-none group"
            >
              <span
                className={`block h-[2px] rounded-full transition-all duration-150 ${
                  isActive
                    ? "w-4 bg-[var(--text)] opacity-90"
                    : "w-2 bg-[var(--text-3)] opacity-30 group-hover:opacity-65 group-hover:w-3"
                }`}
              />
            </button>
          );
        })}
      </div>

      {/* Minimal single-line scrollable popover (clamped inside viewport) */}
      {isOpen && (
        <div
          className={`glass-surface fixed ${
            isRtl ? "left-9 sm:left-10" : "right-9 sm:right-10"
          } top-1/2 -translate-y-1/2 w-[min(272px,calc(100vw-56px))] max-h-[min(60vh,360px)] flex flex-col rounded-[var(--radius-card)] bg-[var(--surface-raised)] border border-[var(--border)] overflow-hidden animate-fadeIn z-40`}
          style={{
            boxShadow:
              "0 10px 30px rgba(0, 0, 0, 0.22), 0 2px 6px rgba(0, 0, 0, 0.10)",
          }}
        >
          <div className="flex items-center justify-between px-3 py-2 border-b border-[var(--border-subtle-token)] shrink-0">
            <span className="text-[12px] font-medium text-[var(--text-2)]">
              {isRtl ? "سؤال‌ها" : "Questions"}
            </span>
            <span className="text-[11px] font-mono tabular-nums text-[var(--text-3)]">
              {userQuestions.length}
            </span>
          </div>

          <div
            ref={listRef}
            className="flex-1 overflow-y-auto custom-scrollbar p-1.5 space-y-0.5 scroll-smooth"
          >
            {userQuestions.map((q) => {
              const isActive = q.id === activeQuestion?.id;
              return (
                <button
                  key={q.id}
                  type="button"
                  data-q-id={q.id}
                  onClick={() => handleSelect(q.id)}
                  className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-[var(--radius-control)] text-start transition-colors cursor-pointer ${
                    isActive
                      ? "bg-[var(--surface-active)] text-[var(--text)] font-medium"
                      : "text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)]"
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      isActive ? "bg-[var(--text)]" : "bg-[var(--text-3)]/35"
                    }`}
                    aria-hidden="true"
                  />
                  <span dir="auto" className="text-[12.5px] truncate flex-1">
                    {q.firstLine}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </nav>
  );
};
