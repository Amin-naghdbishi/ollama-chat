import React, { useState, useEffect } from "react";
import {
  X,
  Copy,
  Check,
  Terminal,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { RetrievedMemoryCitation, RecallIntentInfo } from "../types";
import { ContextBuildReport } from "../lib/context/types";
import { sanitizePayloadForPreview } from "../lib/context/preview";
import { Language } from "../lib/i18n";

export interface DebugInfoState {
  url?: string;
  model?: string;
  enableThinking?: boolean;
  numCtx?: number;
  numPredict?: number;
  strictContextFlags?: boolean;
  estimatedTokens?: number;
  totalOriginalMessages?: number;
  includedMessagesCount?: number;
  isPruned?: boolean;
  supportsThinking?: "supported" | "unsupported" | "unknown";
  supportsVision?: boolean;
  attachmentsCount?: { images: number; files: number };
  payload?: any;
  timestamp?: number;
  retrievedMemoriesCount?: number;
  tokensSavedByCompression?: number;
  wasCompressed?: boolean;
  citations?: RetrievedMemoryCitation[];
  intentInfo?: RecallIntentInfo;
  contextReport?: ContextBuildReport;
}

interface DebugInspectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  debugInfo: DebugInfoState | null;
  language?: Language;
}

export const DebugInspectorModal: React.FC<DebugInspectorModalProps> = ({
  isOpen,
  onClose,
  debugInfo,
  language = "en",
}) => {
  const isFa = language === "fa";
  const [copiedType, setCopiedType] = useState<"json" | "curl" | null>(null);
  const [showMemoriesDetails, setShowMemoriesDetails] = useState(true);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const sanitizedPayload = debugInfo?.payload
    ? sanitizePayloadForPreview(debugInfo.payload)
    : null;

  const copyText = (text: string, type: "json" | "curl") => {
    navigator.clipboard.writeText(text);
    setCopiedType(type);
    setTimeout(() => setCopiedType(null), 2000);
  };

  const handleCopyPayload = () => {
    if (!sanitizedPayload) return;
    copyText(JSON.stringify(sanitizedPayload, null, 2), "json");
  };

  const handleCopyCurl = () => {
    if (!sanitizedPayload) return;
    const host = debugInfo?.url || "http://127.0.0.1:11434";
    const curl = `curl ${host}/api/chat -H "Content-Type: application/json" -d '${JSON.stringify(sanitizedPayload)}'`;
    copyText(curl, "curl");
  };

  const citations = debugInfo?.citations || [];
  const intentInfo = debugInfo?.intentInfo;

  const intentLabel = intentInfo?.isExplicitRecall
    ? "Explicit historical recall"
    : intentInfo?.intentType === "correction"
    ? "User decision correction"
    : intentInfo?.isRecallIntent
    ? "Implicit historical query"
    : "General query";

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 animate-fadeIn"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={isFa ? "بازرس درخواست" : "Request Inspector"}
    >
      <div
        className="glass-surface relative w-full max-w-2xl bg-[var(--surface-raised)] border border-[var(--border)] rounded-[var(--radius-card)] overflow-hidden flex flex-col max-h-[88vh] animate-scaleIn"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-[var(--border)] shrink-0">
          <div>
            <h2 className="font-serif-display text-[20px] font-medium leading-tight text-[var(--text)]">
              {isFa ? "بازرس درخواست" : "Request Inspector"}
            </h2>
            <p className="text-[12.5px] text-[var(--text-3)] mt-0.5">
              {isFa
                ? "محتوای درخواست، ارجاع‌های حافظه و پارامترهای ارسالی به اولاما"
                : "Payload, memory citations, and parameters sent to Ollama"}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-[var(--radius-control)] text-[var(--text-3)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
            aria-label={isFa ? "بستن" : "Close"}
          >
            <X className="w-4 h-4" strokeWidth={1.6} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5 custom-scrollbar">
          {debugInfo ? (
            <>
              {/* Key Stats Row */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-y-3 gap-x-4 pb-4 border-b border-[var(--border-subtle-token)]">
                <div>
                  <div className="text-[11px] text-[var(--text-3)] mb-0.5">
                    {isFa ? "مدل" : "Model"}
                  </div>
                  <div
                    dir="ltr"
                    className="font-mono text-[12.5px] text-[var(--text)] truncate"
                    title={debugInfo.model || "None"}
                  >
                    {debugInfo.model || (isFa ? "ندارد" : "None")}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[var(--text-3)] mb-0.5">
                    {isFa ? "استدلال" : "Thinking"}
                  </div>
                  <div
                    dir="ltr"
                    className="font-mono text-[12.5px] text-[var(--text)]"
                  >
                    {debugInfo.enableThinking ? "on" : "off"}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[var(--text-3)] mb-0.5">
                    {isFa ? "دیداری" : "Vision"}
                  </div>
                  <div
                    dir="ltr"
                    className="font-mono text-[12.5px] text-[var(--text)]"
                  >
                    {debugInfo.supportsVision ? "supported" : "text only"}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[var(--text-3)] mb-0.5">
                    num_ctx
                  </div>
                  <div
                    dir="ltr"
                    className="font-mono text-[12.5px] text-[var(--text)]"
                  >
                    {(debugInfo.numCtx || 4096).toLocaleString()} tok
                  </div>
                </div>
              </div>

              {/* Context & Payload Summary */}
              <div className="pb-4 border-b border-[var(--border-subtle-token)] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[13px] font-medium text-[var(--text)]">
                    Context & payload
                  </h3>
                  {debugInfo.isPruned && (
                    <span className="text-[11.5px] font-mono text-[var(--warning-token)]">
                      auto-pruned
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[12.5px] text-[var(--text-2)]">
                  <div>
                    Prompt:{" "}
                    <span dir="ltr" className="font-mono text-[var(--text)]">
                      ~{debugInfo.estimatedTokens || 0}
                    </span>{" "}
                    tok
                  </div>
                  <div>
                    Messages:{" "}
                    <span dir="ltr" className="font-mono text-[var(--text)]">
                      {debugInfo.includedMessagesCount ?? 0} /{" "}
                      {debugInfo.totalOriginalMessages ?? 0}
                    </span>
                  </div>
                  <div>
                    Attachments:{" "}
                    <span dir="ltr" className="font-mono text-[var(--text)]">
                      {debugInfo.attachmentsCount?.images || 0} img ·{" "}
                      {debugInfo.attachmentsCount?.files || 0} files
                    </span>
                  </div>
                </div>

                {debugInfo.contextReport && (
                  <div
                    dir="ltr"
                    className="flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] font-mono text-[var(--text-3)]"
                  >
                    <span>
                      num_predict:{" "}
                      <span className="text-[var(--text-2)]">
                        {debugInfo.numPredict ??
                          debugInfo.contextReport.budget.outputReserve}
                      </span>
                    </span>
                    <span>
                      inputBudget:{" "}
                      <span className="text-[var(--text-2)]">
                        {debugInfo.contextReport.budget.inputBudget}
                      </span>
                    </span>
                    <span>
                      source:{" "}
                      <span className="text-[var(--text-2)]">
                        {debugInfo.contextReport.tokenSource}
                      </span>
                    </span>
                    <span>
                      strictFlags:{" "}
                      <span className="text-[var(--text-2)]">
                        {debugInfo.strictContextFlags ? "on" : "off"}
                      </span>
                    </span>
                  </div>
                )}

                {debugInfo.contextReport &&
                  debugInfo.contextReport.warnings.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      {debugInfo.contextReport.warnings.map((w, idx) => (
                        <div
                          key={`${w.code}-${idx}`}
                          className={`text-[12px] px-3 py-1.5 rounded-[var(--radius-control)] border ${
                            w.severity === "error"
                              ? "border-[var(--danger)]/40 bg-[var(--danger-soft)] text-[var(--danger)]"
                              : "border-[var(--border)] bg-[var(--surface)] text-[var(--warning-token)]"
                          }`}
                        >
                          {w.message}
                        </div>
                      ))}
                    </div>
                  )}

                {(debugInfo.retrievedMemoriesCount !== undefined ||
                  (debugInfo.tokensSavedByCompression ?? 0) > 0) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--text-2)]">
                    <span>
                      Injected memories:{" "}
                      <span className="font-mono text-[var(--text)]">
                        {debugInfo.retrievedMemoriesCount || 0}
                      </span>
                    </span>
                    {debugInfo.tokensSavedByCompression &&
                      debugInfo.tokensSavedByCompression > 0 && (
                        <span className="font-mono text-[11.5px] text-[var(--success-token)]">
                          Saved ~{debugInfo.tokensSavedByCompression} tok
                        </span>
                      )}
                  </div>
                )}
              </div>

              {/* Memory Retrieval & Intent */}
              <div className="pb-4 border-b border-[var(--border-subtle-token)] space-y-2.5">
                <button
                  type="button"
                  onClick={() => setShowMemoriesDetails(!showMemoriesDetails)}
                  className="w-full flex items-center justify-between text-start cursor-pointer group"
                >
                  <span className="text-[13px] font-medium text-[var(--text)]">
                    Memory retrieval ({citations.length})
                  </span>
                  {showMemoriesDetails ? (
                    <ChevronUp
                      className="w-4 h-4 text-[var(--text-3)] group-hover:text-[var(--text)]"
                      strokeWidth={1.6}
                    />
                  ) : (
                    <ChevronDown
                      className="w-4 h-4 text-[var(--text-3)] group-hover:text-[var(--text)]"
                      strokeWidth={1.6}
                    />
                  )}
                </button>

                {showMemoriesDetails && (
                  <div className="space-y-2.5 text-[12.5px]">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[var(--text-3)]">
                      <span>
                        Intent:{" "}
                        <span className="text-[var(--text)]">{intentLabel}</span>
                      </span>
                      {intentInfo?.targetEntities &&
                        intentInfo.targetEntities.length > 0 && (
                          <span dir="auto" className="font-mono text-[11.5px]">
                            Entities: {intentInfo.targetEntities.join(", ")}
                          </span>
                        )}
                    </div>

                    {citations.length > 0 ? (
                      <div className="divide-y divide-[var(--border-subtle-token)] border-t border-[var(--border-subtle-token)]">
                        {citations.map((c, i) => (
                          <div
                            key={c.memoryId || i}
                            className="py-2.5 flex items-start justify-between gap-3"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div
                                dir="auto"
                                className="text-[13px] font-medium text-[var(--text)] truncate"
                              >
                                {c.title}
                              </div>
                              <div className="text-[11.5px] text-[var(--text-3)] flex flex-wrap items-center gap-x-2">
                                {c.conversationTitle && (
                                  <span dir="auto">
                                    From "{c.conversationTitle}"
                                  </span>
                                )}
                                {c.sourceRange && (
                                  <span dir="ltr" className="font-mono">
                                    turns {c.sourceRange.startIndex + 1}–
                                    {c.sourceRange.endIndex + 1}
                                  </span>
                                )}
                                {c.hasSourceExcerpt && (
                                  <span className="font-mono">excerpt</span>
                                )}
                              </div>
                              {c.supersededNotice && (
                                <div
                                  dir="auto"
                                  className="text-[11.5px] text-[var(--warning-token)] italic"
                                >
                                  {c.supersededNotice}
                                </div>
                              )}
                            </div>

                            <div className="shrink-0 text-end font-mono text-[11.5px] text-[var(--text-2)]">
                              <div>{(c.relevanceScore * 100).toFixed(0)}%</div>
                              {c.isPinned && (
                                <div className="text-[10.5px] text-[var(--text-3)]">
                                  pinned
                                </div>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[12.5px] text-[var(--text-3)]">
                        No memories reached the relevance threshold for this
                        request.
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Raw JSON Payload */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[13px] font-medium text-[var(--text)]">
                    JSON payload
                  </h3>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleCopyCurl}
                      className="flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--radius-control)] border border-[var(--border)] hover:bg-[var(--surface-hover)] text-[var(--text-2)] hover:text-[var(--text)] text-[11.5px] font-mono transition-colors cursor-pointer"
                      title="Copy curl command"
                    >
                      {copiedType === "curl" ? (
                        <Check className="w-3 h-3" strokeWidth={1.6} />
                      ) : (
                        <Terminal className="w-3 h-3" strokeWidth={1.6} />
                      )}
                      <span>
                        {copiedType === "curl" ? "Copied" : "Copy cURL"}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={handleCopyPayload}
                      className="flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--radius-control)] border border-[var(--border)] hover:bg-[var(--surface-hover)] text-[var(--text-2)] hover:text-[var(--text)] text-[11.5px] font-mono transition-colors cursor-pointer"
                    >
                      {copiedType === "json" ? (
                        <Check className="w-3 h-3" strokeWidth={1.6} />
                      ) : (
                        <Copy className="w-3 h-3" strokeWidth={1.6} />
                      )}
                      <span>
                        {copiedType === "json" ? "Copied" : "Copy JSON"}
                      </span>
                    </button>
                  </div>
                </div>

                <div
                  dir="ltr"
                  className="bg-[var(--code-bg)] border border-[var(--border)] rounded-[var(--radius-control)] p-3 max-h-64 overflow-y-auto font-mono text-[11.5px] text-[var(--code-text)] leading-relaxed custom-scrollbar"
                >
                  <pre className="whitespace-pre-wrap break-all">
                    {JSON.stringify(sanitizedPayload, null, 2)}
                  </pre>
                </div>
              </div>
            </>
          ) : (
            <div className="py-12 text-center text-[13px] text-[var(--text-3)]">
              {isFa
                ? "هنوز درخواستی ثبت نشده است. برای بررسی جزئیات درخواست اولاما، یک پیام ارسال کنید."
                : "No request payload captured yet. Send a message to inspect the Ollama request details."}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
