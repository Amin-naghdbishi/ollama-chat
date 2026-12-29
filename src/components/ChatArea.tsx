import React, { useRef, useEffect, useState, useCallback } from "react";
import { ArrowDown, AlertCircle } from "lucide-react";
import { ChatMessage, OllamaModel, AIActivityState, FileAttachment } from "../types";
import { CompactionMarker } from "../lib/context/types";
import { MessageBubble } from "./MessageBubble";
import { EmptyState } from "./EmptyState";
import { QuestionNavigator } from "./QuestionNavigator";
import { Language, getTranslation } from "../lib/i18n";

interface ChatAreaProps {
  messages: ChatMessage[];
  selectedModel: string | null;
  models: OllamaModel[];
  onSelectPrompt: (prompt: string) => void;
  onOpenModelPicker: () => void;
  onRetryMessage: (messageId: string) => void;
  onContinueMessage?: (messageId: string) => void;
  onFinishMessage?: (messageId: string) => void;
  onRetryImage?: (messageId: string) => void;
  onStopImage?: (messageId: string) => void;
  onEditMessage: (messageId: string, newContent: string) => void;
  onDeleteMessage: (messageId: string) => void;
  isGenerating: boolean;
  activeActivityState?: AIActivityState;
  error?: string | null;
  onDismissError?: () => void;
  language?: Language;
  onApplyImageEdit?: (params: {
    sourceMessageId?: string;
    sourceImageUrl: string;
    sourceVersionId?: string;
    sourceTitle?: string;
    editInstruction: string;
    referenceImages?: FileAttachment[];
  }) => Promise<string | null>;
  compactionMarkers?: CompactionMarker[];
  onOpenContextPanel?: () => void;
}

export const ChatArea: React.FC<ChatAreaProps> = ({
  messages,
  selectedModel,
  onRetryMessage,
  onContinueMessage,
  onFinishMessage,
  onRetryImage,
  onStopImage,
  onEditMessage,
  onDeleteMessage,
  isGenerating,
  activeActivityState,
  error,
  onDismissError,
  language = "en",
  onApplyImageEdit,
  compactionMarkers = [],
  onOpenContextPanel,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [activeQuestionId, setActiveQuestionId] = useState<string | null>(null);
  const isAutoScrollAllowed = useRef(true);
  const scrollRafRef = useRef<number | null>(null);
  const activeQuestionRafRef = useRef<number | null>(null);
  const lastTouchYRef = useRef<number | null>(null);

  const t = (key: Parameters<typeof getTranslation>[1]) => getTranslation(language, key);

  const updateActiveQuestion = useCallback(() => {
    if (!scrollRef.current) return;
    const userMessages = messages.filter((m) => m.role === "user");
    if (userMessages.length === 0) return;

    const containerRect = scrollRef.current.getBoundingClientRect();
    let closestId = userMessages[userMessages.length - 1].id;
    let minDistance = Infinity;

    for (const uMsg of userMessages) {
      const el = document.getElementById(`message-${uMsg.id}`);
      if (el) {
        const rect = el.getBoundingClientRect();
        const distance = Math.abs(rect.top - containerRect.top - 60);
        if (distance < minDistance) {
          minDistance = distance;
          closestId = uMsg.id;
        }
      }
    }
    setActiveQuestionId(closestId);
  }, [messages]);

  const handleScroll = () => {
    if (!scrollRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = scrollRef.current;
    const distanceFromBottom = scrollHeight - scrollTop - clientHeight;

    if (distanceFromBottom > 100) {
      isAutoScrollAllowed.current = false;
      setShowScrollBottom(true);
    } else {
      isAutoScrollAllowed.current = true;
      setShowScrollBottom(false);
    }

    if (activeQuestionRafRef.current === null) {
      activeQuestionRafRef.current = window.requestAnimationFrame(() => {
        activeQuestionRafRef.current = null;
        updateActiveQuestion();
      });
    }
  };

  const scrollToBottom = useCallback((smooth = true) => {
    if (!scrollRef.current) return;
    if (smooth) {
      scrollRef.current.scrollTo({
        top: scrollRef.current.scrollHeight,
        behavior: "smooth",
      });
      return;
    }
    if (scrollRafRef.current === null) {
      scrollRafRef.current = window.requestAnimationFrame(() => {
        scrollRafRef.current = null;
        if (scrollRef.current && isAutoScrollAllowed.current) {
          scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
      });
    }
  }, []);

  useEffect(() => {
    return () => {
      if (scrollRafRef.current !== null) window.cancelAnimationFrame(scrollRafRef.current);
      if (activeQuestionRafRef.current !== null) window.cancelAnimationFrame(activeQuestionRafRef.current);
    };
  }, []);

  const handleSelectQuestion = (messageId: string) => {
    const el = document.getElementById(`message-${messageId}`);
    if (el && scrollRef.current) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
      setActiveQuestionId(messageId);
      isAutoScrollAllowed.current = false;
      setShowScrollBottom(true);
    }
  };

  useEffect(() => {
    if (isAutoScrollAllowed.current) {
      scrollToBottom(false);
    }
  }, [messages, isGenerating, scrollToBottom]);

  useEffect(() => {
    updateActiveQuestion();
  }, [messages.length, updateActiveQuestion]);

  useEffect(() => {
    const handleViewportResize = () => {
      if (isAutoScrollAllowed.current) {
        scrollToBottom(false);
      }
    };

    if (typeof window !== "undefined" && window.visualViewport) {
      window.visualViewport.addEventListener("resize", handleViewportResize);
      return () => {
        window.visualViewport?.removeEventListener("resize", handleViewportResize);
      };
    }
  }, []);

  if (messages.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center overflow-y-auto custom-scrollbar min-h-0">
        <EmptyState language={language} />
      </div>
    );
  }

  const lastAssistantMsg = [...messages].reverse().find((m) => m.role === "assistant");

  return (
    <div className="relative flex-1 overflow-hidden flex flex-col min-h-0">
      <QuestionNavigator
        messages={messages}
        activeMessageId={activeQuestionId}
        onSelectQuestion={handleSelectQuestion}
        language={language}
      />

      {/* Single calm conversation column (~720px max width) */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        onWheel={(e) => {
          if (e.deltaY < 0) isAutoScrollAllowed.current = false;
        }}
        onTouchStart={(e) => {
          lastTouchYRef.current = e.touches[0]?.clientY ?? null;
        }}
        onTouchMove={(e) => {
          const y = e.touches[0]?.clientY;
          if (typeof y === "number" && lastTouchYRef.current !== null) {
            if (y - lastTouchYRef.current > 6) {
              isAutoScrollAllowed.current = false;
            }
            lastTouchYRef.current = y;
          }
        }}
        onTouchEnd={() => {
          lastTouchYRef.current = null;
        }}
        style={{
          WebkitOverflowScrolling: "touch",
          overscrollBehaviorY: "contain",
        }}
        className="flex-1 overflow-y-auto px-4 sm:px-6 pt-4 pb-10 custom-scrollbar"
      >
        <div className="w-full max-w-[var(--chat-max-width)] mx-auto space-y-6">
          {messages.map((msg) => {
            const markersHere = compactionMarkers.filter((mk) => mk.afterMessageId === msg.id);
            return (
              <React.Fragment key={msg.id}>
                <MessageBubble
                  message={msg}
                  onRetry={onRetryMessage}
                  onContinue={onContinueMessage}
                  onFinish={onFinishMessage}
                  onRetryImage={onRetryImage}
                  onStopImage={onStopImage}
                  onEdit={onEditMessage}
                  onDelete={onDeleteMessage}
                  isLastAssistantMessage={lastAssistantMsg?.id === msg.id}
                  isStreaming={msg.isStreaming}
                  activeActivityState={lastAssistantMsg?.id === msg.id ? activeActivityState : undefined}
                  language={language}
                  selectedModel={selectedModel}
                  onApplyImageEdit={onApplyImageEdit}
                />
                {markersHere.map((mk) => (
                  <div key={mk.id} className="flex items-center gap-3 py-1 select-none">
                    <div className="flex-1 h-px bg-[var(--border-subtle-token)]" />
                    <button
                      type="button"
                      onClick={onOpenContextPanel}
                      className="text-[12px] text-[var(--text-3)] hover:text-[var(--text)] transition-colors duration-[150ms] flex items-center gap-1.5 cursor-pointer tabular-nums"
                    >
                      <span>{t("ctxMarkerPrefix")}</span>
                      <span aria-hidden="true">·</span>
                      <span>v{mk.summaryVersion}</span>
                      <span aria-hidden="true">·</span>
                      <span>{mk.coveredCount} msgs</span>
                      {mk.savedTokensEstimate > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>~{mk.savedTokensEstimate.toLocaleString()} {t("ctxSavedEst")}</span>
                        </>
                      )}
                    </button>
                    <div className="flex-1 h-px bg-[var(--border-subtle-token)]" />
                  </div>
                ))}
              </React.Fragment>
            );
          })}

          {/* Calm Global Error Banner */}
          {error && (
            <div className="my-4 p-4 rounded-[var(--radius-card)] bg-[var(--danger-soft)] border border-[var(--border)] text-[var(--text)] text-[14px] flex items-start justify-between gap-3 animate-fadeIn">
              <div className="flex items-start gap-2.5 min-w-0">
                <AlertCircle className="w-4 h-4 text-[var(--danger)] shrink-0 mt-0.5" strokeWidth={1.6} />
                <div className="space-y-1 min-w-0">
                  <span className="font-medium block text-[var(--danger)] text-[14px]">
                    {t("communicationError")}
                  </span>
                  <span className="leading-relaxed text-[13px] text-[var(--text-2)] block break-words">
                    {error}
                  </span>
                </div>
              </div>
              {onDismissError && (
                <button
                  type="button"
                  onClick={onDismissError}
                  className="px-3 py-1.5 rounded-[var(--radius-control)] border border-[var(--border)] text-[13px] text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--surface-raised)] transition-colors shrink-0 cursor-pointer"
                >
                  {t("dismiss")}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Scroll to Bottom Button */}
      {showScrollBottom && (
        <button
          type="button"
          onClick={() => {
            isAutoScrollAllowed.current = true;
            scrollToBottom(true);
            setShowScrollBottom(false);
          }}
          className="absolute bottom-5 end-5 w-9 h-9 rounded-full bg-[var(--surface-raised)] hover:bg-[var(--surface-hover)] border border-[var(--border)] text-[var(--text-2)] hover:text-[var(--text)] transition-colors duration-[150ms] z-20 cursor-pointer flex items-center justify-center"
          title="Scroll to bottom"
          aria-label="Scroll to bottom"
        >
          <ArrowDown className="w-4 h-4" strokeWidth={1.6} />
        </button>
      )}
    </div>
  );
};
