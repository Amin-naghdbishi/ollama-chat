import React, { useState, useRef, useEffect, useLayoutEffect } from "react";
import {
  ArrowUp,
  Plus,
  FileText,
  X,
  Brain,
  AlertCircle,
  Paperclip,
  MessageSquare,
  BookOpen,
  Image as ImageIcon,
  Eye,
  RefreshCw,
  ChevronDown,
} from "lucide-react";
import { FileAttachment } from "../types";
import { isVisionModel } from "../services/ollamaApi";
import { compressImageFile } from "../lib/contextUtils";
import { Language, getTranslation, isRtlText } from "../lib/i18n";

interface ChatComposerProps {
  onSendMessage: (content: string, attachments: FileAttachment[]) => void;
  onDirectImageGeneration?: (prompt: string, options?: { width?: number; height?: number }) => void;
  defaultImageWidth?: number;
  defaultImageHeight?: number;
  onStopGeneration: () => void;
  isGenerating: boolean;
  selectedModel: string | null;
  onOpenModelPicker?: () => void;
  enableThinking: boolean;
  thinkingMode?: "auto" | "on" | "off";
  onSetThinkingMode?: (mode: "auto" | "on" | "off") => void;
  onToggleThinking: () => void;
  enterToSend?: boolean;
  supportsThinking?: "supported" | "unsupported" | "unknown";
  language?: Language;
  draft?: string;
  onDraftChange?: (draft: string) => void;
  onOpenContextTool?: (tool: "search_memories" | "search_conversations" | "search_context") => void;
  contextMeter?: {
    usedTokens: number;
    inputBudget: number;
    numCtx: number;
    utilizationPercent: number;
    shouldCompact: boolean;
    isBlockedOverflow: boolean;
    tokenSource: "estimated" | "measured";
    hasSummary: boolean;
    warningCount: number;
  } | null;
  onOpenContextInspector?: () => void;
  placeholder?: string;
  className?: string;
}

export const ChatComposer: React.FC<ChatComposerProps> = ({
  onSendMessage,
  onDirectImageGeneration,
  defaultImageWidth,
  defaultImageHeight,
  onStopGeneration,
  isGenerating,
  selectedModel,
  onOpenModelPicker,
  enableThinking,
  onToggleThinking,
  enterToSend = true,
  language = "en",
  draft = "",
  onDraftChange,
  onOpenContextTool,
  contextMeter,
  onOpenContextInspector,
  placeholder,
  className,
}) => {
  const [input, setInput] = useState(draft);
  const [attachments, setAttachments] = useState<FileAttachment[]>([]);
  const [isCompressing, setIsCompressing] = useState(false);
  const [isPlusMenuOpen, setIsPlusMenuOpen] = useState(false);
  const [isDirectImageMode, setIsDirectImageMode] = useState(false);
  const [imageWidth, setImageWidth] = useState<string>(String(defaultImageWidth || 832));
  const [imageHeight, setImageHeight] = useState<string>(String(defaultImageHeight || 1216));

  useEffect(() => {
    if (defaultImageWidth) setImageWidth(String(defaultImageWidth));
  }, [defaultImageWidth]);

  useEffect(() => {
    if (defaultImageHeight) setImageHeight(String(defaultImageHeight));
  }, [defaultImageHeight]);
  const [replacingAttachmentId, setReplacingAttachmentId] = useState<string | null>(null);
  const [previewAttachment, setPreviewAttachment] = useState<FileAttachment | null>(null);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const plusMenuRef = useRef<HTMLDivElement>(null);
  const prevIsGenerating = useRef(isGenerating);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (plusMenuRef.current && !plusMenuRef.current.contains(e.target as Node)) {
        setIsPlusMenuOpen(false);
      }
    };
    if (isPlusMenuOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isPlusMenuOpen]);

  // Keep textarea focused & mobile keyboard open when tapping non-input areas
  useEffect(() => {
    const keepFocusOnNonInputTap = (e: PointerEvent) => {
      const textarea = textareaRef.current;
      if (!textarea || document.activeElement !== textarea) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      // Allow switching focus to another real input/textarea/select/contenteditable
      if (
        target === textarea ||
        target.closest("input, textarea, select, [contenteditable='true']")
      ) {
        return;
      }
      // Prevent blur on buttons, menus, and blank background taps so keyboard never flickers
      e.preventDefault();
    };
    document.addEventListener("pointerdown", keepFocusOnNonInputTap, true);
    return () => {
      document.removeEventListener("pointerdown", keepFocusOnNonInputTap, true);
    };
  }, []);

  const t = (key: Parameters<typeof getTranslation>[1]) => getTranslation(language, key);
  const inputIsRtl = isRtlText(input) || (language === "fa" && !input.trim());

  // Sync draft when conversation switches
  useEffect(() => {
    if (draft !== undefined && draft !== input) {
      setInput(draft);
    }
  }, [draft]);

  // Auto-grow textarea smoothly
  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    const nextHeight = Math.min(Math.max(el.scrollHeight, 44), 200);
    el.style.height = `${nextHeight}px`;
  }, [input, attachments.length]);

  // Only auto-focus composer on desktop pointer devices so mobile keyboard stays hidden until user taps
  const shouldAutoFocusComposer = () => {
    if (typeof window === "undefined") return false;
    const isNarrow = window.innerWidth < 768;
    const isCoarsePointer = window.matchMedia?.("(pointer: coarse)")?.matches ?? false;
    return !isNarrow && !isCoarsePointer;
  };

  // Focus composer after generation completes (desktop only)
  useEffect(() => {
    if (prevIsGenerating.current && !isGenerating && shouldAutoFocusComposer()) {
      const activeEl = document.activeElement;
      const isOtherInput =
        activeEl &&
        activeEl !== textareaRef.current &&
        (activeEl.tagName === "INPUT" ||
          activeEl.tagName === "TEXTAREA" ||
          activeEl.tagName === "SELECT" ||
          activeEl.getAttribute("contenteditable") === "true");
      if (!isOtherInput && textareaRef.current) {
        setTimeout(() => textareaRef.current?.focus(), 40);
      }
    }
    prevIsGenerating.current = isGenerating;
  }, [isGenerating]);

  // Focus on model switch (desktop only)
  useEffect(() => {
    if (!isGenerating && textareaRef.current && shouldAutoFocusComposer()) {
      setTimeout(() => textareaRef.current?.focus(), 40);
    }
  }, [selectedModel]);

  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const newVal = e.target.value;
    setInput(newVal);
    onDraftChange?.(newVal);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && enterToSend) {
      e.preventDefault();
      if (!isGenerating) {
        handleSend();
      }
    }
  };

  const handleSend = () => {
    if ((!input.trim() && attachments.length === 0) || isGenerating || isCompressing) return;

    if (isDirectImageMode) {
      if (input.trim() && onDirectImageGeneration) {
        const parsedW = parseInt(imageWidth, 10);
        const parsedH = parseInt(imageHeight, 10);
        const opts =
          !isNaN(parsedW) && !isNaN(parsedH) && parsedW >= 256 && parsedH >= 256
            ? { width: parsedW, height: parsedH }
            : undefined;
        onDirectImageGeneration(input.trim(), opts);
      }
      setInput("");
      setAttachments([]);
      setIsDirectImageMode(false);
      onDraftChange?.("");
      if (textareaRef.current) textareaRef.current.style.height = "44px";
      return;
    }

    onSendMessage(input.trim(), attachments);
    setInput("");
    setAttachments([]);
    onDraftChange?.("");
    if (textareaRef.current) textareaRef.current.style.height = "44px";
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) {
      setReplacingAttachmentId(null);
      return;
    }

    const fileList = Array.from(files);
    setIsCompressing(true);
    setAttachmentError(null);

    try {
      const processedAttachments: FileAttachment[] = [];

      for (const file of fileList) {
        if (file.size > 50 * 1024 * 1024) {
          setAttachmentError(
            language === "fa"
              ? `فایل ${file.name} بیش از حد مجاز (۵۰ مگابایت) است.`
              : `File ${file.name} exceeds maximum size limit (50 MB).`
          );
          continue;
        }

        const isImage = file.type.startsWith("image/");
        const fileId = Math.random().toString(36).substring(2, 9);

        if (isImage) {
          try {
            const compressed = await compressImageFile(file, 1400, 0.85);
            processedAttachments.push({
              id: fileId,
              name: file.name,
              size: Math.round(compressed.base64Data.length * 0.75),
              type: "image/jpeg",
              dataUrl: compressed.dataUrl,
              base64Data: compressed.base64Data,
              isImage: true,
            });
          } catch {
            setAttachmentError(
              language === "fa"
                ? `خطا در پردازش تصویر ${file.name}`
                : `Error processing image ${file.name}`
            );
          }
        } else {
          try {
            const textContent = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = (event) => resolve((event.target?.result as string) || "");
              reader.onerror = () => reject(new Error("Failed to read file"));
              reader.readAsText(file);
            });

            processedAttachments.push({
              id: fileId,
              name: file.name,
              size: file.size,
              type: file.type || "text/plain",
              textContent,
              isImage: false,
            });
          } catch {
            setAttachmentError(
              language === "fa"
                ? `امکان خواندن محتوای متنی فایل ${file.name} وجود ندارد.`
                : `Could not read text content of file ${file.name}.`
            );
          }
        }
      }

      if (replacingAttachmentId && processedAttachments.length > 0) {
        setAttachments((prev) =>
          prev.map((a) => (a.id === replacingAttachmentId ? processedAttachments[0] : a))
        );
      } else if (processedAttachments.length > 0) {
        setAttachments((prev) => [...prev, ...processedAttachments]);
      }
    } finally {
      setIsCompressing(false);
      setReplacingAttachmentId(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleRemoveAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== id));
    if (previewAttachment?.id === id) setPreviewAttachment(null);
  };

  const handleStartReplaceAttachment = (id: string) => {
    setReplacingAttachmentId(id);
    fileInputRef.current?.click();
  };

  const hasImage = attachments.some((a) => a.isImage);
  const isSelectedVisionCapable = selectedModel ? isVisionModel(selectedModel) : false;
  const canSend = (input.trim().length > 0 || attachments.length > 0) && !isGenerating && !isCompressing;

  const displayModelName = (() => {
    if (!selectedModel) return t("selectModel");
    if (selectedModel.includes("::")) {
      return selectedModel.split("::").slice(1).join("::");
    }
    return selectedModel;
  })();

  return (
    <div
      className={
        className ||
        "w-full max-w-[var(--chat-max-width)] mx-auto px-3 sm:px-5 pb-3 shrink-0"
      }
      style={{
        paddingBottom: "max(env(safe-area-inset-bottom, 0px), 12px)",
      }}
    >
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileSelect}
        multiple
        className="hidden"
      />

      {/* Attachment Error Banner */}
      {attachmentError && (
        <div className="flex items-center justify-between gap-2 mb-2 px-3 py-2 rounded-[var(--radius-control)] bg-[var(--danger-soft)] border border-[var(--border)] text-[var(--danger)] text-[13px] animate-fadeIn">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.6} />
            <span className="leading-snug truncate">{attachmentError}</span>
          </div>
          <button
            type="button"
            onClick={() => setAttachmentError(null)}
            className="p-1 hover:opacity-80 cursor-pointer shrink-0"
            aria-label="Dismiss error"
          >
            <X className="w-3.5 h-3.5" strokeWidth={1.6} />
          </button>
        </div>
      )}

      {/* Vision Warning Banner */}
      {hasImage && !isSelectedVisionCapable && (
        <div className="flex items-center gap-2 mb-2 px-3 py-2 rounded-[var(--radius-control)] bg-[var(--surface-raised)] border border-[var(--border)] text-[var(--text-2)] text-[13px] animate-fadeIn">
          <AlertCircle className="w-4 h-4 shrink-0 text-[var(--text-3)]" strokeWidth={1.6} />
          <span className="leading-snug">
            {language === "fa" ? (
              <>
                مدل <strong className="font-mono text-[var(--text)]">{selectedModel}</strong> ممکن است از ورودی تصویری پشتیبانی نکند.
              </>
            ) : (
              <>
                Model <strong className="font-mono text-[var(--text)]">{selectedModel}</strong> may not support image input.
              </>
            )}
          </span>
        </div>
      )}

      {/* Composer Card: 20px radius, 1px low-contrast border, subtle border focus (no bright blue ring) */}
      <div className="composer-shell relative bg-[var(--composer-bg)] border border-[var(--composer-border)] hover:border-[var(--composer-hover-border)] focus-within:border-[var(--focus-border)] rounded-[var(--radius-composer)] px-3 pt-3 pb-2.5 transition-colors duration-[150ms]">
        {/* Attachments Preview Row */}
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-2 pb-2.5 mb-2 border-b border-[var(--border-subtle-token)]">
            {attachments.map((file) => (
              <div
                key={file.id}
                className="flex items-center gap-2 p-1.5 pe-2 rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] text-[13px] text-[var(--text)]"
              >
                {file.isImage && file.dataUrl ? (
                  <button
                    type="button"
                    onClick={() => setPreviewAttachment(file)}
                    className="relative cursor-pointer group/img shrink-0"
                    title={language === "fa" ? "مشاهده تصویر" : "Inspect image"}
                  >
                    <img
                      src={file.dataUrl}
                      alt={file.name}
                      className="w-9 h-9 object-cover rounded-[6px]"
                    />
                    <span className="absolute inset-0 bg-black/40 opacity-0 group-hover/img:opacity-100 rounded-[6px] flex items-center justify-center transition-opacity">
                      <Eye className="w-3.5 h-3.5 text-white" strokeWidth={1.6} />
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => file.textContent && setPreviewAttachment(file)}
                    className="w-9 h-9 rounded-[6px] bg-[var(--sidebar-hover)] flex items-center justify-center text-[var(--text-2)] cursor-pointer shrink-0"
                  >
                    <FileText className="w-4 h-4" strokeWidth={1.6} />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setPreviewAttachment(file)}
                  className="flex flex-col text-start max-w-[140px] cursor-pointer"
                >
                  <span dir="auto" className="font-medium truncate text-[12px] text-[var(--text)]">
                    {file.name}
                  </span>
                  <span className="text-[11px] text-[var(--text-3)] font-mono tabular-nums">
                    {(file.size / 1024).toFixed(1)} KB
                  </span>
                </button>

                <div className="flex items-center gap-0.5 ms-1">
                  <button
                    type="button"
                    onClick={() => handleStartReplaceAttachment(file.id)}
                    className="p-1 rounded-[6px] text-[var(--text-3)] hover:text-[var(--text)] hover:bg-[var(--sidebar-hover)] transition-colors cursor-pointer"
                    title={language === "fa" ? "جایگزینی فایل" : "Replace file"}
                    aria-label="Replace attachment"
                  >
                    <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.6} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveAttachment(file.id)}
                    className="p-1 rounded-[6px] text-[var(--text-3)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] transition-colors cursor-pointer"
                    title={language === "fa" ? "حذف پیوست" : "Remove attachment"}
                    aria-label="Remove attachment"
                  >
                    <X className="w-3.5 h-3.5" strokeWidth={1.6} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Direct Image Mode Active Notice + Width/Height controls */}
        {isDirectImageMode && (
          <div className="flex flex-wrap items-center gap-2 mb-2 animate-fadeIn">
            <div className="flex items-center gap-2 px-2.5 py-1 rounded-[var(--radius-control)] bg-[var(--sidebar-hover)] border border-[var(--border)] text-[var(--text-2)] text-[12px]">
              <ImageIcon className="w-3.5 h-3.5 shrink-0" strokeWidth={1.6} />
              <span>{t("generateImage")}</span>
              <button
                type="button"
                onClick={() => setIsDirectImageMode(false)}
                className="p-0.5 text-[var(--text-3)] hover:text-[var(--text)] cursor-pointer"
                aria-label="Cancel direct image mode"
              >
                <X className="w-3 h-3" strokeWidth={1.6} />
              </button>
            </div>

            <div
              dir="ltr"
              className="flex items-center gap-1.5 px-2 py-0.5 rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] text-[12px] text-[var(--text-2)]"
            >
              <input
                type="number"
                min={256}
                max={2048}
                step={8}
                value={imageWidth}
                onChange={(e) => setImageWidth(e.target.value)}
                aria-label="Image width"
                title={language === "fa" ? "عرض تصویر (px)" : "Width (px)"}
                className="w-14 bg-transparent text-center font-mono text-[12px] text-[var(--text)] outline-none tabular-nums"
              />
              <span className="text-[var(--text-3)]">×</span>
              <input
                type="number"
                min={256}
                max={2048}
                step={8}
                value={imageHeight}
                onChange={(e) => setImageHeight(e.target.value)}
                aria-label="Image height"
                title={language === "fa" ? "ارتفاع تصویر (px)" : "Height (px)"}
                className="w-14 bg-transparent text-center font-mono text-[12px] text-[var(--text)] outline-none tabular-nums"
              />
              <span className="text-[10.5px] text-[var(--text-3)] font-mono">px</span>
            </div>
          </div>
        )}

        {/* Auto-growing Multi-line Textarea */}
        <textarea
          key="chat-composer-persistent-input"
          ref={textareaRef}
          value={input}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          dir="auto"
          placeholder={
            placeholder !== undefined
              ? placeholder
              : isDirectImageMode
                ? t("directImagePlaceholder")
                : t("sendMessagePlaceholder")
          }
          rows={1}
          className={`w-full min-h-[44px] max-h-[200px] px-1.5 py-0.5 bg-transparent text-[var(--composer-text)] placeholder-[var(--composer-placeholder)] text-[16px] sm:text-[15px] leading-[1.6] focus:outline-none border-0 resize-none overflow-y-auto custom-scrollbar block ${
            inputIsRtl ? "font-vazir" : "font-sans-ui"
          }`}
        />

        {/* Bottom Toolbar: + on left; model selector, Think toggle, Send/Stop on right */}
        <div className="flex items-center justify-between gap-2 pt-2">
          {/* Start: + Add & Tools Menu */}
          <div className="flex items-center gap-1.5 min-w-0">
            <div className="relative shrink-0" ref={plusMenuRef}>
              <button
                type="button"
                onPointerDown={(e) => e.preventDefault()}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setIsPlusMenuOpen((prev) => !prev)}
                disabled={isCompressing}
                className={`w-8 h-8 rounded-[var(--radius-control)] flex items-center justify-center border border-[var(--border)] text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--sidebar-hover)] transition-colors duration-[150ms] cursor-pointer disabled:opacity-40 ${
                  isPlusMenuOpen ? "bg-[var(--sidebar-hover)] text-[var(--text)] border-[var(--border-strong-token)]" : ""
                }`}
                title={language === "fa" ? "افزودن و ابزارهای متنی" : "Add files and tools"}
                aria-label={language === "fa" ? "افزودن و ابزارهای متنی" : "Add files and tools"}
              >
                <Plus
                  className={`w-4 h-4 transition-transform duration-[150ms] ${isPlusMenuOpen ? "rotate-45" : ""}`}
                  strokeWidth={1.6}
                />
              </button>

              {isPlusMenuOpen && (
                <div
                  onPointerDown={(e) => e.preventDefault()}
                  onMouseDown={(e) => e.preventDefault()}
                  className="glass-menu absolute bottom-full start-0 mb-2 w-56 rounded-[var(--radius-card)] bg-[var(--surface-raised)] border border-[var(--border)] p-1.5 z-50 flex flex-col gap-0.5 animate-fadeIn"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setIsPlusMenuOpen(false);
                      fileInputRef.current?.click();
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[var(--radius-control)] text-[13px] text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--sidebar-hover)] transition-colors cursor-pointer text-start"
                  >
                    <Paperclip className="w-4 h-4 shrink-0 text-[var(--text-3)]" strokeWidth={1.6} />
                    <span className="truncate">{t("addFile")}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsPlusMenuOpen(false);
                      if (input.trim().length > 0 && onDirectImageGeneration) {
                        onDirectImageGeneration(input.trim());
                        setInput("");
                        setAttachments([]);
                        setIsDirectImageMode(false);
                        onDraftChange?.("");
                        if (textareaRef.current) textareaRef.current.style.height = "44px";
                      } else {
                        setIsDirectImageMode(true);
                        if (document.activeElement !== textareaRef.current) {
                          textareaRef.current?.focus();
                        }
                      }
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[var(--radius-control)] text-[13px] text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--sidebar-hover)] transition-colors cursor-pointer text-start"
                  >
                    <ImageIcon className="w-4 h-4 shrink-0 text-[var(--text-3)]" strokeWidth={1.6} />
                    <span className="truncate">{t("generateImage")}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsPlusMenuOpen(false);
                      onOpenContextTool?.("search_memories");
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[var(--radius-control)] text-[13px] text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--sidebar-hover)] transition-colors cursor-pointer text-start"
                  >
                    <Brain className="w-4 h-4 shrink-0 text-[var(--text-3)]" strokeWidth={1.6} />
                    <span className="truncate">{t("searchMemories")}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsPlusMenuOpen(false);
                      onOpenContextTool?.("search_conversations");
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[var(--radius-control)] text-[13px] text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--sidebar-hover)] transition-colors cursor-pointer text-start"
                  >
                    <MessageSquare className="w-4 h-4 shrink-0 text-[var(--text-3)]" strokeWidth={1.6} />
                    <span className="truncate">{t("searchConversations")}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsPlusMenuOpen(false);
                      onOpenContextTool?.("search_context");
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[var(--radius-control)] text-[13px] text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--sidebar-hover)] transition-colors cursor-pointer text-start"
                  >
                    <BookOpen className="w-4 h-4 shrink-0 text-[var(--text-3)]" strokeWidth={1.6} />
                    <span className="truncate">{t("searchContext")}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Quiet inline context meter button */}
            {contextMeter && onOpenContextInspector && (
              <button
                type="button"
                onClick={onOpenContextInspector}
                className="hidden sm:flex items-center gap-1.5 px-2 py-1 rounded-[var(--radius-control)] text-[12px] text-[var(--text-3)] hover:text-[var(--text-2)] hover:bg-[var(--sidebar-hover)] transition-colors cursor-pointer tabular-nums"
                title={`${contextMeter.usedTokens.toLocaleString()} / ${contextMeter.inputBudget.toLocaleString()} tok (${contextMeter.tokenSource === "measured" ? t("ctxMeasured") : t("ctxEstimated")})`}
              >
                <span className="w-10 h-1 rounded-full bg-[var(--border)] overflow-hidden shrink-0">
                  <span
                    className={`block h-full rounded-full transition-all duration-[180ms] ${
                      contextMeter.isBlockedOverflow || contextMeter.utilizationPercent >= 90
                        ? "bg-[var(--danger)]"
                        : contextMeter.shouldCompact || contextMeter.utilizationPercent >= 75
                          ? "bg-[var(--accent)]"
                          : "bg-[var(--text-2)]"
                    }`}
                    style={{ width: `${Math.min(100, Math.max(4, contextMeter.utilizationPercent))}%` }}
                  />
                </span>
                <span>{contextMeter.utilizationPercent}%</span>
              </button>
            )}
          </div>

          {/* End: Model Selector, Think Toggle, Send/Stop */}
          <div className="flex items-center gap-1.5 min-w-0">
            {onOpenModelPicker && (
              <button
                type="button"
                onClick={onOpenModelPicker}
                className="h-8 px-2.5 rounded-[var(--radius-control)] flex items-center gap-1 text-[13px] text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--sidebar-hover)] transition-colors duration-[150ms] cursor-pointer max-w-[140px] sm:max-w-[200px] min-w-0"
                title={`${t("selectModel")}: ${selectedModel || t("selectModel")}`}
                aria-label={`${t("selectModel")}: ${selectedModel || t("selectModel")}`}
              >
                <span className="truncate">{displayModelName}</span>
                <ChevronDown className="w-3.5 h-3.5 text-[var(--text-3)] shrink-0" strokeWidth={1.6} />
              </button>
            )}

            <button
              type="button"
              onClick={onToggleThinking}
              className={`h-8 px-2.5 rounded-[var(--radius-control)] flex items-center gap-1.5 border text-[13px] transition-colors duration-[150ms] cursor-pointer shrink-0 ${
                enableThinking
                  ? "bg-[var(--sidebar-active)] border-[var(--border-strong-token)] text-[var(--text)] font-medium"
                  : "bg-transparent border-transparent text-[var(--text-3)] hover:text-[var(--text)] hover:bg-[var(--sidebar-hover)]"
              }`}
              title={enableThinking ? t("thinkingOn") : t("thinkingOff")}
              aria-label={enableThinking ? t("thinkingOn") : t("thinkingOff")}
              aria-pressed={enableThinking}
            >
              <Brain className="w-3.5 h-3.5 shrink-0" strokeWidth={1.6} />
              <span className="hidden xs:inline">{t("think")}</span>
            </button>

            {isGenerating ? (
              <button
                type="button"
                onClick={onStopGeneration}
                className="glass-control w-8 h-8 rounded-full bg-[var(--surface-active)] border border-[var(--border-strong-token)] text-[var(--text)] hover:bg-[var(--surface-hover)] flex items-center justify-center transition-colors duration-[150ms] cursor-pointer shrink-0"
                title={t("stopGenerating")}
                aria-label={t("stopGenerating")}
              >
                <span className="w-2.5 h-2.5 rounded-[2px] bg-current block" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSend}
                onMouseDown={(e) => e.preventDefault()}
                disabled={!canSend}
                className={`w-8 h-8 rounded-[var(--radius-control)] flex items-center justify-center transition-colors duration-[150ms] shrink-0 ${
                  canSend
                    ? "bg-[var(--accent)] text-[var(--accent-ink)] hover:bg-[var(--accent-hover-token)] cursor-pointer"
                    : "bg-[var(--sidebar-hover)] text-[var(--text-3)] opacity-50 cursor-not-allowed"
                }`}
                title={t("send")}
                aria-label={t("send")}
              >
                <ArrowUp className="w-4 h-4" strokeWidth={2} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Attachment Inspection Modal */}
      {previewAttachment && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex flex-col items-center justify-between p-4 sm:p-6 animate-fadeIn select-none"
          onClick={() => setPreviewAttachment(null)}
        >
          <div
            className="w-full max-w-4xl flex items-center justify-between py-2.5 px-4 rounded-[var(--radius-card)] bg-[var(--surface-raised)] border border-[var(--border)] z-10"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span dir="auto" className="font-medium text-[14px] text-[var(--text)] truncate">
                {previewAttachment.name}
              </span>
              <span className="text-[12px] font-mono text-[var(--text-3)] tabular-nums shrink-0">
                {(previewAttachment.size / 1024).toFixed(1)} KB
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleStartReplaceAttachment(previewAttachment.id)}
                className="px-2.5 py-1.5 rounded-[var(--radius-control)] border border-[var(--border)] text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--sidebar-hover)] text-[13px] flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.6} />
                <span>{language === "fa" ? "جایگزینی" : "Replace"}</span>
              </button>
              <button
                type="button"
                onClick={() => handleRemoveAttachment(previewAttachment.id)}
                className="px-2.5 py-1.5 rounded-[var(--radius-control)] bg-[var(--danger-soft)] text-[var(--danger)] text-[13px] flex items-center gap-1.5 transition-opacity hover:opacity-90 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" strokeWidth={1.6} />
                <span>{language === "fa" ? "حذف" : "Remove"}</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewAttachment(null)}
                className="p-1.5 rounded-[var(--radius-control)] text-[var(--text-3)] hover:text-[var(--text)] hover:bg-[var(--sidebar-hover)] transition-colors cursor-pointer"
                aria-label="Close preview"
              >
                <X className="w-4 h-4" strokeWidth={1.6} />
              </button>
            </div>
          </div>

          <div
            className="flex-1 w-full max-w-4xl flex items-center justify-center p-4 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {previewAttachment.isImage && previewAttachment.dataUrl ? (
              <img
                src={previewAttachment.dataUrl}
                alt={previewAttachment.name}
                className="max-h-[75vh] max-w-full object-contain rounded-[var(--radius-card)] border border-[var(--border)]"
              />
            ) : (
              <div className="w-full max-h-[70vh] p-4 rounded-[var(--radius-card)] bg-[var(--code-bg)] border border-[var(--code-border)] text-[var(--code-text)] text-[13px] font-mono overflow-y-auto whitespace-pre-wrap force-ltr">
                {previewAttachment.textContent || "Binary document content"}
              </div>
            )}
          </div>

          <div className="text-[12px] text-[var(--text-3)] py-1">
            {language === "fa"
              ? "کلیک در خارج برای بستن"
              : "Click outside to close"}
          </div>
        </div>
      )}
    </div>
  );
};
