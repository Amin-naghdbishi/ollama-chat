import React, { useState, useRef, useEffect } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import {
  Copy,
  Check,
  RotateCw,
  Edit2,
  Trash2,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  FileText,
  Download,
  Image as ImageIcon,
} from "lucide-react";
import { ChatMessage, AIActivityState, FileAttachment } from "../types";
import { CodeBlock } from "./CodeBlock";
import { AIStatusIndicator } from "./AIStatusIndicator";
import { DropletsIndicator, formatElapsedSeconds } from "./DropletsIndicator";
import { ImageViewerModal } from "./ImageViewerModal";
import { Language, getTranslation, isRtlText } from "../lib/i18n";

interface MessageBubbleProps {
  message: ChatMessage;
  onRetry?: (messageId: string) => void;
  onEdit?: (messageId: string, newContent: string) => void;
  onDelete?: (messageId: string) => void;
  onContinue?: (messageId: string) => void;
  onFinish?: (messageId: string) => void;
  onRetryImage?: (messageId: string) => void;
  onStopImage?: (messageId: string) => void;
  isLastAssistantMessage?: boolean;
  isStreaming?: boolean;
  activeActivityState?: AIActivityState;
  language?: Language;
  selectedModel?: string | null;
  onApplyImageEdit?: (params: {
    sourceMessageId?: string;
    sourceImageUrl: string;
    sourceVersionId?: string;
    sourceTitle?: string;
    editInstruction: string;
    referenceImages?: FileAttachment[];
  }) => Promise<string | null>;
}

export const MessageBubble: React.FC<MessageBubbleProps> = ({
  message,
  onRetry,
  onEdit,
  onDelete,
  onRetryImage,
  isLastAssistantMessage,
  isStreaming,
  activeActivityState,
  language = "en",
  selectedModel,
  onApplyImageEdit,
}) => {
  const [copiedText, setCopiedText] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editContent, setEditContent] = useState(message.content);
  // Reasoning output (<think>) collapsed by default
  const [isThinkingExpanded, setIsThinkingExpanded] = useState(message.isThinkingOpen ?? false);
  const [isUserExpanded, setIsUserExpanded] = useState(false);
  const [isLongUserMsg, setIsLongUserMsg] = useState(false);
  const [viewerImageUrl, setViewerImageUrl] = useState<string | null>(null);
  const [loadedBaseImg, setLoadedBaseImg] = useState<boolean>(() => {
    const createdAt = message.imageGeneration?.createdAt || 0;
    return Date.now() - createdAt < 10 * 60 * 1000;
  });
  const [loadedFinalImg, setLoadedFinalImg] = useState<boolean>(() => {
    const createdAt = message.imageGeneration?.createdAt || 0;
    return Date.now() - createdAt < 10 * 60 * 1000;
  });

  const userContentRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const t = (key: Parameters<typeof getTranslation>[1]) => getTranslation(language, key);
  const isUser = message.role === "user";
  const isRtl = isRtlText(message.content);

  useEffect(() => {
    if (isUser) {
      const lineCount = (message.content || "").split("\n").length;
      if (lineCount > 10) {
        setIsLongUserMsg(true);
      } else if (userContentRef.current) {
        setIsLongUserMsg(userContentRef.current.scrollHeight > 280);
      } else {
        setIsLongUserMsg(false);
      }
    }
  }, [message.content, isUser]);

  const handleCopyMessage = () => {
    navigator.clipboard.writeText(message.content);
    setCopiedText(true);
    setTimeout(() => setCopiedText(false), 1800);
  };

  const handleDownloadImage = (url: string, filename?: string) => {
    const a = document.createElement("a");
    a.href = url;
    a.download = filename || `comfyui-${Date.now()}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  useEffect(() => {
    if (isEditing && textareaRef.current) {
      const el = textareaRef.current;
      el.focus();
      el.selectionStart = el.value.length;
      el.selectionEnd = el.value.length;
      el.style.height = "auto";
      el.style.height = `${Math.min(el.scrollHeight, 460)}px`;
    }
  }, [isEditing]);

  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setEditContent(e.target.value);
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 460)}px`;
    }
  };

  const handleSaveEdit = () => {
    if (editContent.trim() && onEdit) {
      onEdit(message.id, editContent.trim());
      setIsEditing(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      handleSaveEdit();
    } else if (e.key === "Escape") {
      setIsEditing(false);
      setEditContent(message.content);
    }
  };

  const hasDefensibleProgress =
    typeof message.imageGeneration?.progress === "number" &&
    message.imageGeneration.progress >= 0;

  return (
    <div
      id={`message-${message.id}`}
      className={`group flex w-full ${isUser ? "justify-end" : "justify-start"}`}
    >
      <div
        className={`flex flex-col ${
          isUser
            ? "items-end max-w-[85%] sm:max-w-[78%]"
            : "items-start w-full max-w-full"
        }`}
      >
        {/* User Attachments */}
        {message.attachments && message.attachments.length > 0 && (
          <div className="flex flex-wrap gap-2 mb-2">
            {message.attachments.map((file) => (
              <div
                key={file.id}
                className="flex items-center gap-2 p-1.5 pe-2.5 rounded-[var(--radius-control)] bg-[var(--surface-raised)] border border-[var(--border)] text-[12px] text-[var(--text-2)]"
              >
                {file.isImage && file.dataUrl ? (
                  <img
                    src={file.dataUrl}
                    alt={file.name}
                    onClick={() => setViewerImageUrl(file.dataUrl!)}
                    className="w-10 h-10 object-cover rounded-[6px] cursor-pointer hover:opacity-85 transition-opacity"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-[6px] bg-[var(--sidebar-hover)] flex items-center justify-center text-[var(--text-2)]">
                    <FileText className="w-4 h-4" strokeWidth={1.6} />
                  </div>
                )}
                <div className="flex flex-col text-start">
                  <span dir="auto" className="font-medium text-[var(--text)] truncate max-w-[140px]">
                    {file.name}
                  </span>
                  <span className="text-[11px] text-[var(--text-3)] font-mono tabular-nums">
                    {(file.size / 1024).toFixed(1)} KB
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Reasoning ("Thinking") Section: live «قطره‌ها» droplets while reasoning, fades to «n ثانیه فکر کرد» when done */}
        {!isUser && message.thinkingContent && (
          <div className="w-full mb-3">
            {(() => {
              const isActivelyReasoning = Boolean(isStreaming && !message.content);
              const durationLabel = message.thinkingTimeMs
                ? formatElapsedSeconds(message.thinkingTimeMs, language)
                : null;
              const finishedLabel = durationLabel
                ? language === "fa"
                  ? `${durationLabel} فکر کرد`
                  : `Thought for ${durationLabel}`
                : language === "fa"
                  ? "فکر کرد"
                  : "Thought";

              return (
                <button
                  type="button"
                  onClick={() => setIsThinkingExpanded((prev) => !prev)}
                  aria-expanded={isThinkingExpanded}
                  className="inline-flex items-center gap-1.5 py-1 text-[13px] text-[var(--text-3)] hover:text-[var(--text)] transition-all duration-300 cursor-pointer"
                >
                  {isActivelyReasoning ? (
                    <DropletsIndicator
                      mode="thinking"
                      startedAt={message.timestamp}
                      language={language}
                      compact
                    />
                  ) : (
                    <span className="inline-flex items-center gap-1.5 animate-fadeIn">
                      {isThinkingExpanded ? (
                        <ChevronDown className="w-3.5 h-3.5 shrink-0" strokeWidth={1.6} />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 shrink-0 rtl:rotate-180" strokeWidth={1.6} />
                      )}
                      <span className="tabular-nums">{finishedLabel}</span>
                    </span>
                  )}
                </button>
              );
            })()}

            {isThinkingExpanded && (
              <div
                dir="auto"
                className="mt-1.5 ps-4 border-s border-[var(--border)] text-[14px] text-[var(--text-2)] leading-[1.6] whitespace-pre-wrap break-words animate-fadeIn"
              >
                {message.thinkingContent}
              </div>
            )}
          </div>
        )}

        {/* Inline Edit Mode */}
        {isEditing ? (
          <div className="w-full flex flex-col gap-2.5 p-3 bg-[var(--surface-raised)] rounded-[var(--radius-card)] border border-[var(--border-strong-token)] animate-fadeIn">
            <textarea
              ref={textareaRef}
              value={editContent}
              onChange={handleTextareaChange}
              onKeyDown={handleKeyDown}
              dir="auto"
              placeholder={language === "fa" ? "ویرایش پیام..." : "Edit your message..."}
              className={`w-full bg-[var(--canvas)] text-[var(--text)] p-3 rounded-[var(--radius-control)] border border-[var(--border)] focus:border-[var(--focus-border)] text-[15px] leading-[1.6] resize-none overflow-y-auto max-h-[460px] ${
                isRtl ? "font-vazir" : "font-sans-ui"
              }`}
            />
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] text-[var(--text-3)] hidden sm:inline">
                {language === "fa" ? "Ctrl + Enter ذخیره · Esc لغو" : "Ctrl + Enter to save · Esc to cancel"}
              </span>
              <div className="flex items-center gap-2 ms-auto">
                <button
                  type="button"
                  onClick={() => {
                    setIsEditing(false);
                    setEditContent(message.content);
                  }}
                  className="px-3 py-1.5 rounded-[var(--radius-control)] text-[13px] text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--sidebar-hover)] transition-colors cursor-pointer"
                >
                  {t("cancel")}
                </button>
                <button
                  type="button"
                  onClick={handleSaveEdit}
                  className="px-3.5 py-1.5 rounded-[var(--radius-control)] text-[13px] font-medium bg-[var(--accent)] text-[var(--accent-ink)] hover:bg-[var(--accent-hover-token)] transition-colors cursor-pointer"
                >
                  {t("saveAndResend")}
                </button>
              </div>
            </div>
          </div>
        ) : isUser ? (
          /* User Message: Soft Rounded Bubble */
          <div className="bg-[var(--bg-user-msg)] border border-[var(--border-subtle-token)] px-4 py-2.5 rounded-[var(--radius-card)] text-[var(--user-msg-text)] text-[16px] sm:text-[15px] leading-[1.65]">
            {message.imageEditReference && (
              <div className="flex items-center gap-2.5 mb-2.5 p-2 rounded-[var(--radius-control)] bg-[var(--canvas)] border border-[var(--border)] text-[12px]">
                <img
                  src={message.imageEditReference.sourceImageUrl}
                  alt="Source"
                  className="w-10 h-10 object-cover rounded-[6px] cursor-pointer hover:opacity-85 transition-opacity shrink-0"
                  onClick={() => setViewerImageUrl(message.imageEditReference!.sourceImageUrl)}
                  title="View source image"
                />
                <div className="flex flex-col min-w-0">
                  <div className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--text)]">
                    <ImageIcon className="w-3.5 h-3.5 text-[var(--text-3)] shrink-0" strokeWidth={1.6} />
                    <span>{language === "fa" ? "ویرایش بر روی تصویر" : "Editing image"}</span>
                  </div>
                  <span className="text-[11px] text-[var(--text-3)] truncate font-mono">
                    {message.imageEditReference.sourceTitle || "Source visual"}
                  </span>
                </div>
              </div>
            )}

            <div
              ref={userContentRef}
              dir="auto"
              className={`whitespace-pre-wrap break-words relative ${
                isRtl ? "font-vazir" : "font-sans-ui"
              } ${
                isLongUserMsg && !isUserExpanded ? "max-h-[260px] overflow-hidden" : "max-h-none"
              }`}
            >
              {message.content}
              {isLongUserMsg && !isUserExpanded && (
                <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[var(--bg-user-msg)] to-transparent pointer-events-none" />
              )}
            </div>
            {isLongUserMsg && (
              <button
                type="button"
                onClick={() => setIsUserExpanded((prev) => !prev)}
                className="mt-2 pt-1.5 w-full flex items-center justify-center gap-1 text-[12px] text-[var(--text-2)] hover:text-[var(--text)] border-t border-[var(--border-subtle-token)] transition-colors cursor-pointer"
              >
                <span>{isUserExpanded ? t("showLess") : t("showMore")}</span>
                {isUserExpanded ? (
                  <ChevronUp className="w-3.5 h-3.5" strokeWidth={1.6} />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" strokeWidth={1.6} />
                )}
              </button>
            )}
          </div>
        ) : !isUser && message.imageGeneration ? (
          /* Image Generation Block */
          (() => {
            const genWidth = message.imageGeneration.width || 512;
            const genHeight = message.imageGeneration.height || 512;
            const aspect = genWidth / genHeight;
            const containerWidthClass =
              aspect > 1.15
                ? "w-80 sm:w-[420px] max-w-full"
                : aspect < 0.85
                  ? "w-60 sm:w-72 max-w-full"
                  : "w-72 sm:w-80 max-w-full";

            return (
              <div className="flex flex-col items-start space-y-2 animate-fadeIn">
                <div className={`flex items-center justify-between ${containerWidthClass} text-[13px] text-[var(--text-2)]`}>
                  <span>
                    {message.imageGeneration.status === "completed"
                      ? language === "fa"
                        ? "تصویر تولید شده"
                        : "Generated image"
                      : message.imageGeneration.status === "failed"
                        ? language === "fa"
                          ? "خطا در تولید تصویر"
                          : "Generation failed"
                        : language === "fa"
                          ? "در حال تولید تصویر"
                          : "Generating image"}
                  </span>
                  {hasDefensibleProgress && (
                    <span className="text-[12px] text-[var(--text-3)] tabular-nums">
                      {message.imageGeneration.progress}%
                    </span>
                  )}
                </div>

                <div
                  className={`${
                    message.imageGeneration.baseImageUrl && message.imageGeneration.status === "completed"
                      ? "grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full max-w-[720px]"
                      : containerWidthClass
                  }`}
                >
                  {/* Stage 1 Base Image (shown immediately once Node 10 finishes, or click-to-load for older saved messages) */}
                  {message.imageGeneration.baseImageUrl && (
                    <div className="space-y-1">
                      <div
                        className="w-full rounded-[var(--radius-card)] overflow-hidden relative bg-[var(--surface-raised)] border border-[var(--border)] flex items-center justify-center"
                        style={{ aspectRatio: `${genWidth} / ${genHeight}` }}
                      >
                        {loadedBaseImg ? (
                          <img
                            src={message.imageGeneration.baseImageUrl}
                            alt="Base generated visual"
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-contain cursor-pointer hover:opacity-95 transition-opacity"
                            onClick={() => setViewerImageUrl(message.imageGeneration!.baseImageUrl!)}
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={() => setLoadedBaseImg(true)}
                            className="w-full h-full flex flex-col items-center justify-center gap-2 text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                          >
                            <ImageIcon className="w-6 h-6 text-[var(--accent)]" strokeWidth={1.6} />
                            <span className="text-[12.5px] font-medium">
                              {language === "fa" ? "نمایش تصویر پایه" : "Load base image"}
                            </span>
                          </button>
                        )}
                        <span className="absolute top-2 start-2 px-1.5 py-0.5 rounded bg-black/60 text-white/90 text-[10.5px] font-mono pointer-events-none">
                          {language === "fa" ? "پایه (۱)" : "Base (1)"}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Main / Final Image Frame (or Stage 2 Progress while Base is already visible) */}
                  {(message.imageGeneration.status === "completed" || !message.imageGeneration.baseImageUrl || message.imageGeneration.status === "processing" || message.imageGeneration.status === "queued") && (
                    <div
                      className="w-full rounded-[var(--radius-card)] overflow-hidden relative bg-[var(--surface-raised)] border border-[var(--border)] flex items-center justify-center"
                      style={{ aspectRatio: `${genWidth} / ${genHeight}` }}
                    >
                      {message.imageGeneration.status === "completed" && message.imageGeneration.imageUrl ? (
                        <>
                          {loadedFinalImg ? (
                            <img
                              src={message.imageGeneration.imageUrl}
                              alt="Generated visual output"
                              loading="lazy"
                              decoding="async"
                              className="w-full h-full object-contain cursor-pointer hover:opacity-95 transition-opacity"
                              onClick={() => setViewerImageUrl(message.imageGeneration!.imageUrl!)}
                            />
                          ) : (
                            <button
                              type="button"
                              onClick={() => setLoadedFinalImg(true)}
                              className="w-full h-full flex flex-col items-center justify-center gap-2 text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                            >
                              <ImageIcon className="w-7 h-7 text-[var(--accent)]" strokeWidth={1.6} />
                              <span className="text-[13px] font-medium">
                                {language === "fa" ? "نمایش تصویر" : "Load image"}
                              </span>
                            </button>
                          )}
                          {message.imageGeneration.baseImageUrl && (
                            <span className="absolute top-2 start-2 px-1.5 py-0.5 rounded bg-black/60 text-white/90 text-[10.5px] font-mono pointer-events-none">
                              {language === "fa" ? "نهایی (۲)" : "Final (2)"}
                            </span>
                          )}
                        </>
                      ) : message.imageGeneration.status === "failed" || message.imageGeneration.status === "interrupted" ? (
                        <div className="w-full h-full flex items-center justify-center text-[13px] text-[var(--text-3)] px-4 text-center">
                          {message.imageGeneration.status === "failed"
                            ? language === "fa"
                              ? "تولید تصویر ناموفق بود"
                              : "Unable to render image"
                            : language === "fa"
                              ? "تولید تصویر متوقف شد"
                              : "Generation stopped"}
                        </div>
                      ) : (
                        <div
                          className="relative w-full h-full overflow-hidden flex flex-col items-center justify-center select-none"
                          style={{ backgroundColor: "var(--surface-raised)" }}
                        >
                          {/* Theme-adaptive flowing aurora mesh */}
                          <div
                            aria-hidden="true"
                            className="absolute -top-1/3 -left-1/3 w-4/5 h-4/5 rounded-full blur-3xl opacity-45 animate-flow-1"
                            style={{
                              background: "radial-gradient(circle, var(--accent) 0%, transparent 72%)",
                            }}
                          />
                          <div
                            aria-hidden="true"
                            className="absolute -bottom-1/3 -right-1/4 w-4/5 h-4/5 rounded-full blur-3xl opacity-35 animate-flow-2"
                            style={{
                              background:
                                "radial-gradient(circle, color-mix(in srgb, var(--accent) 55%, var(--text-2)) 0%, transparent 72%)",
                            }}
                          />
                          <div
                            aria-hidden="true"
                            className="absolute top-1/4 left-1/4 w-3/4 h-3/4 rounded-full blur-2xl opacity-30 animate-flow-3"
                            style={{
                              background:
                                "radial-gradient(circle, color-mix(in srgb, var(--accent-hover-token) 65%, var(--surface-active)) 0%, transparent 72%)",
                            }}
                          />

                          {/* Subtle theme-adaptive shimmer sweep */}
                          <div
                            aria-hidden="true"
                            className="absolute inset-0 animate-img-shimmer pointer-events-none"
                            style={{
                              background:
                                "linear-gradient(105deg, transparent 20%, color-mix(in srgb, var(--text) 10%, transparent) 50%, transparent 80%)",
                            }}
                          />

                          {/* Clean numeric percentage only */}
                          {hasDefensibleProgress && (
                            <div className="relative z-10 flex flex-col items-center gap-0.5 tabular-nums">
                              <span className="text-[24px] font-semibold font-mono text-[var(--text)] leading-none">
                                {message.imageGeneration.progress}%
                              </span>
                              {typeof message.imageGeneration.step === "number" &&
                                typeof message.imageGeneration.totalSteps === "number" &&
                                message.imageGeneration.totalSteps > 0 && (
                                  <span className="text-[11px] font-mono text-[var(--text-2)]">
                                    {message.imageGeneration.step} / {message.imageGeneration.totalSteps}
                                  </span>
                                )}
                            </div>
                          )}

                          {/* Bottom progress bar */}
                          <div
                            className="absolute inset-x-0 bottom-0 h-1.5 overflow-hidden"
                            style={{ backgroundColor: "color-mix(in srgb, var(--text) 12%, transparent)" }}
                          >
                            {hasDefensibleProgress ? (
                              <div
                                className="h-full transition-[width] duration-300 ease-out"
                                style={{
                                  width: `${Math.min(100, Math.max(2, message.imageGeneration.progress || 0))}%`,
                                  backgroundColor: "var(--accent)",
                                }}
                              />
                            ) : (
                              <div
                                className="h-full animate-img-indeterminate"
                                style={{ backgroundColor: "var(--accent)" }}
                              />
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className={`${containerWidthClass} space-y-1.5 text-[12px] text-[var(--text-3)]`}>
                  <div className="flex items-center justify-between tabular-nums">
                    <span className="truncate max-w-[220px]" title={message.imageGeneration.modelUsed}>
                      {message.imageGeneration.modelUsed || "ComfyUI checkpoint"}
                    </span>
                    <span className="shrink-0">{genWidth} × {genHeight}</span>
                  </div>

                  {message.imageGeneration.warning && (
                    <div className="p-2.5 rounded-[var(--radius-control)] bg-[var(--surface-raised)] border border-[var(--border)] text-[var(--text-2)] text-[12px] leading-relaxed">
                      {message.imageGeneration.warning}
                    </div>
                  )}

                  {message.imageGeneration.enhancedPrompt && (
                    <p dir="auto" className="text-[12px] text-[var(--text-3)] line-clamp-2 leading-relaxed">
                      {message.imageGeneration.enhancedPrompt}
                    </p>
                  )}

                  {message.imageGeneration.status === "completed" && message.imageGeneration.imageUrl && (
                    <div className="flex items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() =>
                          handleDownloadImage(
                            message.imageGeneration!.imageUrl!,
                            `comfyui-${message.imageGeneration?.modelUsed || "gen"}-${Date.now()}.png`
                          )
                        }
                        className="px-2.5 py-1 rounded-[var(--radius-control)] border border-[var(--border)] text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--sidebar-hover)] text-[12px] flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" strokeWidth={1.6} />
                        <span>{language === "fa" ? "دانلود" : "Download"}</span>
                      </button>
                      {onRetryImage && (
                        <button
                          type="button"
                          onClick={() => onRetryImage(message.id)}
                          className="px-2.5 py-1 rounded-[var(--radius-control)] border border-[var(--border)] text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--sidebar-hover)] text-[12px] flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <RotateCw className="w-3.5 h-3.5" strokeWidth={1.6} />
                          <span>{language === "fa" ? "تلاش مجدد" : "Retry"}</span>
                        </button>
                      )}
                    </div>
                  )}

                  {message.imageGeneration.status === "failed" && (
                    <div className="pt-0.5 text-[var(--danger)] space-y-1.5">
                      <p className="text-[13px] leading-relaxed">
                        {message.imageGeneration.error ||
                          (language === "fa"
                            ? "تولید تصویر ناموفق بود. اتصال ComfyUI و مدل انتخاب‌شده را بررسی کنید."
                            : "Generation failed. Verify ComfyUI connection and selected checkpoint.")}
                      </p>
                      {onRetryImage && (
                        <button
                          type="button"
                          onClick={() => onRetryImage(message.id)}
                          className="px-2.5 py-1 rounded-[var(--radius-control)] bg-[var(--danger-soft)] text-[var(--danger)] text-[12px] flex items-center gap-1.5 cursor-pointer transition-opacity hover:opacity-90"
                        >
                          <RotateCw className="w-3.5 h-3.5" strokeWidth={1.6} />
                          <span>{language === "fa" ? "تولید مجدد" : "Retry generation"}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })()
        ) : (
          /* Assistant Message: Plain text, NO bubble */
          <div className="w-full text-[var(--assistant-msg-text)] text-[16px] sm:text-[15px] leading-[1.65] space-y-3">
            {message.isError ? (
              <div className="p-3.5 rounded-[var(--radius-card)] bg-[var(--danger-soft)] border border-[var(--border)] flex flex-col gap-1">
                <span className="font-medium text-[13px] text-[var(--danger)]">
                  {t("errorGenerating")}
                </span>
                <span className="text-[14px] text-[var(--text-2)] leading-relaxed">
                  {message.errorMessage || message.content}
                </span>
              </div>
            ) : !message.content && isStreaming ? (
              !message.thinkingContent ? (
                <AIStatusIndicator
                  activityState={activeActivityState || "generating"}
                  language={language}
                  variant="inline"
                  startedAt={message.timestamp}
                />
              ) : null
            ) : (
              <div
                dir="auto"
                className={`markdown-body max-w-none break-words leading-[1.65] ${
                  isRtl ? "font-vazir" : "font-sans-ui"
                }`}
              >
                <ReactMarkdown
                  remarkPlugins={[remarkGfm, remarkMath]}
                  rehypePlugins={[rehypeKatex]}
                  components={{
                    p: ({ children }) => <p className="mb-3.5 last:mb-0 leading-[1.65]">{children}</p>,
                    h1: ({ children }) => (
                      <h1 className="font-serif-display text-[24px] font-medium mt-6 mb-2.5 text-[var(--text)] leading-snug">
                        {children}
                      </h1>
                    ),
                    h2: ({ children }) => (
                      <h2 className="font-serif-display text-[20px] font-medium mt-5 mb-2 text-[var(--text)] leading-snug">
                        {children}
                      </h2>
                    ),
                    h3: ({ children }) => (
                      <h3 className="text-[16px] font-semibold mt-4 mb-1.5 text-[var(--text)] leading-snug">
                        {children}
                      </h3>
                    ),
                    ul: ({ children }) => <ul className="list-disc ps-5 mb-3.5 space-y-1.5">{children}</ul>,
                    ol: ({ children }) => <ol className="list-decimal ps-5 mb-3.5 space-y-1.5">{children}</ol>,
                    li: ({ children }) => <li className="leading-[1.65]">{children}</li>,
                    blockquote: ({ children }) => (
                      <blockquote className="my-3.5 ps-4 border-s border-[var(--border-strong-token)] text-[var(--text-2)]">
                        {children}
                      </blockquote>
                    ),
                    hr: () => <hr className="my-5 border-0 border-t border-[var(--border-subtle-token)]" />,
                    a: ({ href, children }) => (
                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[var(--link-color)] underline underline-offset-2 hover:opacity-80 transition-opacity"
                      >
                        {children}
                      </a>
                    ),
                    table: ({ children }) => (
                      <div className="my-4 overflow-x-auto rounded-[var(--radius-control)] border border-[var(--border)]">
                        <table className="w-full text-[14px] border-collapse text-start tabular-nums">
                          {children}
                        </table>
                      </div>
                    ),
                    thead: ({ children }) => (
                      <thead className="bg-[var(--surface-raised)] border-b border-[var(--border)] text-[var(--text)]">
                        {children}
                      </thead>
                    ),
                    th: ({ children }) => (
                      <th className="px-3 py-2 font-medium text-start border-b border-[var(--border-subtle-token)]">
                        {children}
                      </th>
                    ),
                    td: ({ children }) => (
                      <td className="px-3 py-2 text-[var(--text-2)] border-b border-[var(--border-subtle-token)]">
                        {children}
                      </td>
                    ),
                    code({ className, children, ...props }) {
                      const match = /language-(\w+)/.exec(className || "");
                      const isInline = !match && !String(children).includes("\n");

                      if (isInline) {
                        return (
                          <code
                            className="bg-[var(--code-inline-bg)] text-[var(--code-inline-text)] font-mono text-[0.88em] px-1.5 py-0.5 rounded-[5px]"
                            {...props}
                          >
                            {children}
                          </code>
                        );
                      }

                      return (
                        <CodeBlock
                          language={match ? match[1] : "text"}
                          value={String(children).replace(/\n$/, "")}
                        />
                      );
                    },
                  }}
                >
                  {message.content}
                </ReactMarkdown>
              </div>
            )}
          </div>
        )}

        {/* Copy / Retry / Edit / Delete Icons (visible on hover, focus, and touch) */}
        {!isEditing && !isStreaming && (
          <div
            className={`flex items-center gap-0.5 mt-1.5 opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100 transition-opacity duration-[150ms] ${
              isUser ? "justify-end" : "justify-start"
            }`}
          >
            <button
              type="button"
              onClick={handleCopyMessage}
              className="p-1.5 rounded-[var(--radius-control)] hover:bg-[var(--sidebar-hover)] text-[var(--text-3)] hover:text-[var(--text)] transition-colors cursor-pointer"
              title={copiedText ? t("copied") : t("copyMessage")}
              aria-label={copiedText ? t("copied") : t("copyMessage")}
            >
              {copiedText ? (
                <Check className="w-3.5 h-3.5 text-[var(--text)]" strokeWidth={1.6} />
              ) : (
                <Copy className="w-3.5 h-3.5" strokeWidth={1.6} />
              )}
            </button>

            {isUser && onEdit && (
              <button
                type="button"
                onClick={() => setIsEditing(true)}
                className="p-1.5 rounded-[var(--radius-control)] hover:bg-[var(--sidebar-hover)] text-[var(--text-3)] hover:text-[var(--text)] transition-colors cursor-pointer"
                title={t("editMessage")}
                aria-label={t("editMessage")}
              >
                <Edit2 className="w-3.5 h-3.5" strokeWidth={1.6} />
              </button>
            )}

            {!isUser && onRetry && isLastAssistantMessage && (
              <button
                type="button"
                onClick={() => onRetry(message.id)}
                className="p-1.5 rounded-[var(--radius-control)] hover:bg-[var(--sidebar-hover)] text-[var(--text-3)] hover:text-[var(--text)] transition-colors cursor-pointer"
                title={t("regenerateResponse")}
                aria-label={t("regenerateResponse")}
              >
                <RotateCw className="w-3.5 h-3.5" strokeWidth={1.6} />
              </button>
            )}

            {onDelete && (
              <button
                type="button"
                onClick={() => onDelete(message.id)}
                className="p-1.5 rounded-[var(--radius-control)] hover:bg-[var(--danger-soft)] text-[var(--text-3)] hover:text-[var(--danger)] transition-colors cursor-pointer"
                title={t("deleteMessage")}
                aria-label={t("deleteMessage")}
              >
                <Trash2 className="w-3.5 h-3.5" strokeWidth={1.6} />
              </button>
            )}
          </div>
        )}
      </div>

      {viewerImageUrl && (
        <ImageViewerModal
          imageUrl={viewerImageUrl}
          rootImageId={message.id}
          sourceMessageId={message.id}
          title={message.imageGeneration?.modelUsed || message.attachments?.[0]?.name || "Image Workspace"}
          onClose={() => setViewerImageUrl(null)}
          onDownload={() =>
            handleDownloadImage(viewerImageUrl, `image-${Date.now()}.png`)
          }
          onApplyEdit={
            onApplyImageEdit
              ? (params) =>
                  onApplyImageEdit({
                    sourceMessageId: message.id,
                    sourceImageUrl: params.sourceImageUrl,
                    sourceVersionId: params.sourceVersionId,
                    sourceTitle: params.sourceTitle,
                    editInstruction: params.editInstruction,
                    referenceImages: params.referenceImages,
                  })
              : undefined
          }
          selectedModel={message.imageGeneration?.modelUsed || selectedModel}
          language={language}
        />
      )}
    </div>
  );
};
