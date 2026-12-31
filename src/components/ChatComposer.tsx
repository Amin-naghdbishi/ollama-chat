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
import { SlashCommandMenu, SlashMenuItem } from "./SlashCommandMenu";
import {
  filterCommandOptions,
  filterSlashCommands,
  parseSizeArg,
  parseSlashInput,
} from "../lib/slashCommands";

interface ChatComposerProps {
  onSendMessage: (content: string, attachments: FileAttachment[]) => void;
  onDirectImageGeneration?: (prompt: string, options?: { width?: number; height?: number }) => void;
  onAssistedImageGeneration?: (prompt: string, options?: { width?: number; height?: number }) => void;
  onNewConversation?: () => void;
  onClearConversation?: () => void;
  onCompactContext?: () => void;
  onOpenImageStudio?: () => void;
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
  onOpenContextTool?: (
    tool: "search_memories" | "search_conversations" | "search_context",
    initialQuery?: string
  ) => void;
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
  lastAssistantMessage?: string;
  placeholder?: string;
  className?: string;
}

export const ChatComposer: React.FC<ChatComposerProps> = ({
  onSendMessage,
  onDirectImageGeneration,
  onAssistedImageGeneration,
  onNewConversation,
  onClearConversation,
  onCompactContext,
  onOpenImageStudio,
  defaultImageWidth,
  defaultImageHeight,
  onStopGeneration,
  isGenerating,
  selectedModel,
  onOpenModelPicker,
  enableThinking,
  onSetThinkingMode,
  onToggleThinking,
  enterToSend = true,
  language = "en",
  draft = "",
  onDraftChange,
  onOpenContextTool,
  contextMeter,
  onOpenContextInspector,
  lastAssistantMessage,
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
  const [slashDismissedFor, setSlashDismissedFor] = useState<string | null>(null);
  const [slashActiveIndex, setSlashActiveIndex] = useState(0);
  const [commandFeedback, setCommandFeedback] = useState<{
    type: "info" | "error";
    text: string;
  } | null>(null);
  const [pendingClearConfirm, setPendingClearConfirm] = useState(false);
  const feedbackTimerRef = useRef<number | null>(null);
  const composerShellRef = useRef<HTMLDivElement>(null);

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
      if (composerShellRef.current && !composerShellRef.current.contains(e.target as Node)) {
        setSlashDismissedFor(input);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [input]);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  const showCommandFeedback = (text: string, type: "info" | "error" = "info") => {
    if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    setCommandFeedback({ text, type });
    feedbackTimerRef.current = window.setTimeout(() => {
      setCommandFeedback(null);
    }, 3600);
  };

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

  const parsedSlash = parseSlashInput(input);
  const slashMenuState = (() => {
    if (!parsedSlash.isSlash || slashDismissedFor === input) {
      return { isOpen: false, items: [] as SlashMenuItem[], headerCommand: null };
    }
    if (!parsedSlash.hasSpace) {
      const cmds = filterSlashCommands(parsedSlash.commandToken);
      return {
        isOpen: true,
        items: cmds.map((command): SlashMenuItem => ({ kind: "command", command })),
        headerCommand: null,
      };
    }
    const matched = parsedSlash.matchedCommand;
    if (matched?.options && matched.options.length > 0 && !parsedSlash.args.includes("\n")) {
      const opts = filterCommandOptions(matched, parsedSlash.args);
      const exactOption = matched.options.some(
        (o) => o.value.toLowerCase() === parsedSlash.args.trim().toLowerCase()
      );
      if (opts.length > 0 && !exactOption) {
        return {
          isOpen: true,
          items: opts.map((option): SlashMenuItem => ({ kind: "option", command: matched, option })),
          headerCommand: matched,
        };
      }
    }
    return { isOpen: false, items: [] as SlashMenuItem[], headerCommand: null };
  })();

  const isSlashMenuOpen = slashMenuState.isOpen;
  const slashItems = slashMenuState.items;
  const clampedActiveIndex =
    slashItems.length > 0 ? Math.min(slashActiveIndex, slashItems.length - 1) : 0;

  const activeImageSlashMode: "aimage" | "image" | null =
    parsedSlash.isSlash && parsedSlash.hasSpace && parsedSlash.matchedCommand
      ? parsedSlash.matchedCommand.id === "aimage"
        ? "aimage"
        : parsedSlash.matchedCommand.id === "image"
          ? "image"
          : null
      : null;

  const getCurrentSizeOptions = () => {
    const parsedW = parseInt(imageWidth, 10);
    const parsedH = parseInt(imageHeight, 10);
    return !isNaN(parsedW) && !isNaN(parsedH) && parsedW >= 256 && parsedH >= 256
      ? { width: parsedW, height: parsedH }
      : undefined;
  };

  const resetComposerInput = () => {
    setInput("");
    setAttachments([]);
    setSlashDismissedFor(null);
    setSlashActiveIndex(0);
    onDraftChange?.("");
    if (textareaRef.current) textareaRef.current.style.height = "44px";
  };

  const executeSlashCommand = (cmdName: string, rawArgs: string): boolean => {
    const isFa = language === "fa";
    const parsed = parseSlashInput(`/${cmdName} ${rawArgs}`);
    const cmd = parsed.matchedCommand;
    if (!cmd) return false;
    const args = rawArgs.trim();

    switch (cmd.id) {
      case "aimage": {
        if (!args) {
          showCommandFeedback(
            isFa
              ? "بعد از /aimage توضیح تصویر را بنویسید."
              : "Add an image description after /aimage.",
            "error"
          );
          return true;
        }
        if (onAssistedImageGeneration) {
          onAssistedImageGeneration(args, getCurrentSizeOptions());
          resetComposerInput();
          setIsDirectImageMode(false);
        } else {
          onSendMessage(args, attachments);
          resetComposerInput();
        }
        return true;
      }

      case "image": {
        if (!args) {
          showCommandFeedback(
            isFa
              ? "بعد از /image پرامپت مستقیم تصویر را بنویسید."
              : "Add your exact prompt after /image.",
            "error"
          );
          return true;
        }
        if (onDirectImageGeneration) {
          onDirectImageGeneration(args, getCurrentSizeOptions());
          resetComposerInput();
          setIsDirectImageMode(false);
        } else {
          showCommandFeedback(
            isFa ? "سرویس تصویرساز در دسترس نیست." : "Image generator is unavailable.",
            "error"
          );
        }
        return true;
      }

      case "size": {
        const parsedSize = parseSizeArg(args);
        if (!parsedSize) {
          showCommandFeedback(
            isFa
              ? "فرمت صحیح ابعاد: /size 1024x1024 (بین 256 تا 2048)"
              : "Use format /size 1024x1024 (between 256 and 2048).",
            "error"
          );
          return true;
        }
        setImageWidth(String(parsedSize.width));
        setImageHeight(String(parsedSize.height));
        resetComposerInput();
        showCommandFeedback(
          isFa
            ? `ابعاد تصویر روی ${parsedSize.width}×${parsedSize.height} تنظیم شد.`
            : `Image size set to ${parsedSize.width}×${parsedSize.height}.`,
          "info"
        );
        return true;
      }

      case "new":
        resetComposerInput();
        onNewConversation?.();
        return true;

      case "clear":
        resetComposerInput();
        setPendingClearConfirm(true);
        return true;

      case "compact":
        resetComposerInput();
        onCompactContext?.();
        showCommandFeedback(
          isFa ? "فشرده‌سازی کانتکست شروع شد." : "Context compaction started.",
          "info"
        );
        return true;

      case "studio":
        resetComposerInput();
        onOpenImageStudio?.();
        return true;

      case "context":
        resetComposerInput();
        onOpenContextInspector?.();
        return true;

      case "model":
        resetComposerInput();
        onOpenModelPicker?.();
        return true;

      case "think": {
        const mode = args.toLowerCase();
        if (mode !== "auto" && mode !== "on" && mode !== "off") {
          showCommandFeedback(
            isFa
              ? "مقدار معتبر: /think auto یا on یا off"
              : "Valid values: /think auto, on, or off.",
            "error"
          );
          return true;
        }
        if (onSetThinkingMode) {
          onSetThinkingMode(mode);
        } else if (mode === "on" && !enableThinking) {
          onToggleThinking();
        } else if (mode === "off" && enableThinking) {
          onToggleThinking();
        }
        resetComposerInput();
        const modeLabel =
          mode === "auto"
            ? isFa ? "خودکار" : "auto"
            : mode === "on"
              ? isFa ? "روشن" : "on"
              : isFa ? "خاموش" : "off";
        showCommandFeedback(
          isFa ? `حالت تفکر روی «${modeLabel}» تنظیم شد.` : `Thinking mode set to ${modeLabel}.`,
          "info"
        );
        return true;
      }

      case "fast":
        resetComposerInput();
        if (onSetThinkingMode) {
          onSetThinkingMode("off");
        } else if (enableThinking) {
          onToggleThinking();
        }
        showCommandFeedback(
          isFa ? "حالت سریع فعال شد (تفکر عمیق خاموش)." : "Fast mode enabled (thinking off).",
          "info"
        );
        return true;

      case "search":
        resetComposerInput();
        onOpenContextTool?.("search_conversations", args);
        return true;

      case "memories":
        resetComposerInput();
        onOpenContextTool?.("search_memories");
        return true;

      case "summarize": {
        const target = args || lastAssistantMessage?.trim() || "";
        if (!target) {
          showCommandFeedback(
            isFa
              ? "متنی برای خلاصه‌سازی وارد کنید یا پاسخی در چت داشته باشید."
              : "Provide text after /summarize or have a reply to summarize.",
            "error"
          );
          return true;
        }
        const prompt = isRtlText(target) || isFa
          ? `متن زیر را کوتاه، دقیق و به صورت نکات کلیدی خلاصه کن:\n\n${target}`
          : `Summarize the following text concisely into clear bullet points:\n\n${target}`;
        onSendMessage(prompt, attachments);
        resetComposerInput();
        return true;
      }

      case "translate": {
        if (!args) {
          showCommandFeedback(
            isFa
              ? "بعد از /translate متن مورد نظر را بنویسید."
              : "Add text after /translate to translate it.",
            "error"
          );
          return true;
        }
        const targetLang = isRtlText(args) ? "English" : "Persian (Farsi)";
        const prompt = `Translate the following text naturally and accurately into ${targetLang}. Output only the translation:\n\n${args}`;
        onSendMessage(prompt, attachments);
        resetComposerInput();
        return true;
      }

      case "explain": {
        if (!args) {
          showCommandFeedback(
            isFa
              ? "بعد از /explain موضوع را بنویسید."
              : "Add a topic after /explain.",
            "error"
          );
          return true;
        }
        const prompt = isFa || isRtlText(args)
          ? `موضوع زیر را به زبان ساده، شفاف و مرحله‌به‌مرحله توضیح بده:\n\n${args}`
          : `Explain the following topic clearly and step by step in plain language:\n\n${args}`;
        onSendMessage(prompt, attachments);
        resetComposerInput();
        return true;
      }

      default:
        return false;
    }
  };

  const applySlashSelection = (item: SlashMenuItem, trigger: "click" | "enter" | "tab") => {
    setSlashDismissedFor(null);
    setSlashActiveIndex(0);

    if (item.kind === "option") {
      const cmd = item.command;
      if (trigger === "tab") {
        const nextVal = `/${cmd.name} ${item.option.value} `;
        setInput(nextVal);
        onDraftChange?.(nextVal);
        textareaRef.current?.focus();
        return;
      }
      // Enter or click executes option commands directly (/think auto, /size 1024x1024)
      executeSlashCommand(cmd.name, item.option.value);
      textareaRef.current?.focus();
      return;
    }

    const cmd = item.command;
    if (cmd.instant && (trigger === "enter" || trigger === "click")) {
      executeSlashCommand(cmd.name, "");
      textareaRef.current?.focus();
      return;
    }

    const nextVal = `/${cmd.name} `;
    setInput(nextVal);
    onDraftChange?.(nextVal);
    textareaRef.current?.focus();
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const newVal = e.target.value;
    setInput(newVal);
    setSlashActiveIndex(0);
    if (slashDismissedFor !== null && newVal !== slashDismissedFor) {
      setSlashDismissedFor(null);
    }
    if (pendingClearConfirm && newVal.trim().length > 0) {
      setPendingClearConfirm(false);
    }
    onDraftChange?.(newVal);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (isSlashMenuOpen) {
      if (e.key === "ArrowDown" && slashItems.length > 0) {
        e.preventDefault();
        setSlashActiveIndex((prev) => (prev + 1) % slashItems.length);
        return;
      }
      if (e.key === "ArrowUp" && slashItems.length > 0) {
        e.preventDefault();
        setSlashActiveIndex((prev) => (prev - 1 + slashItems.length) % slashItems.length);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setSlashDismissedFor(input);
        return;
      }
      if (e.key === "Tab" && slashItems.length > 0) {
        e.preventDefault();
        applySlashSelection(slashItems[clampedActiveIndex], "tab");
        return;
      }
      if (e.key === "Enter" && !e.shiftKey && slashItems.length > 0) {
        e.preventDefault();
        applySlashSelection(slashItems[clampedActiveIndex], "enter");
        return;
      }
    }

    if (e.key === "Escape" && (activeImageSlashMode || isDirectImageMode || pendingClearConfirm)) {
      e.preventDefault();
      if (pendingClearConfirm) {
        setPendingClearConfirm(false);
      } else if (activeImageSlashMode) {
        resetComposerInput();
      } else {
        setIsDirectImageMode(false);
      }
      return;
    }

    if (e.key === "Enter" && !e.shiftKey && enterToSend) {
      e.preventDefault();
      if (!isGenerating) {
        handleSend();
      }
    }
  };

  const handleSend = () => {
    if ((!input.trim() && attachments.length === 0) || isGenerating || isCompressing) return;

    // Route slash commands cleanly when submitted
    if (parsedSlash.isSlash && parsedSlash.matchedCommand) {
      const handled = executeSlashCommand(parsedSlash.matchedCommand.name, parsedSlash.args);
      if (handled) return;
    }

    if (isDirectImageMode) {
      if (input.trim() && onDirectImageGeneration) {
        onDirectImageGeneration(input.trim(), getCurrentSizeOptions());
      }
      setIsDirectImageMode(false);
      resetComposerInput();
      return;
    }

    onSendMessage(input.trim(), attachments);
    resetComposerInput();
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

      {/* Inline /clear confirmation bar (no window.confirm) */}
      {pendingClearConfirm && (
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2 px-3 py-2 rounded-[var(--radius-control)] bg-[var(--surface-raised)] border border-[var(--border)] text-[var(--text)] text-[13px] animate-fadeIn">
          <span className="leading-snug">
            {language === "fa"
              ? "همه پیام‌های این گفتگو پاک شوند؟"
              : "Clear all messages in this chat?"}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setPendingClearConfirm(false)}
              className="px-2.5 py-1 rounded-[var(--radius-control)] border border-[var(--border)] text-[12px] text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--sidebar-hover)] cursor-pointer transition-colors"
            >
              {language === "fa" ? "انصراف" : "Cancel"}
            </button>
            <button
              type="button"
              onClick={() => {
                setPendingClearConfirm(false);
                onClearConversation?.();
                showCommandFeedback(
                  language === "fa" ? "پیام‌های گفتگو پاک شدند." : "Chat messages cleared.",
                  "info"
                );
              }}
              className="px-2.5 py-1 rounded-[var(--radius-control)] bg-[var(--danger)] text-white text-[12px] font-medium hover:opacity-90 cursor-pointer transition-opacity"
            >
              {language === "fa" ? "پاک کردن" : "Clear"}
            </button>
          </div>
        </div>
      )}

      {/* Quiet Slash Command Feedback Banner */}
      {commandFeedback && (
        <div
          className={`flex items-center justify-between gap-2 mb-2 px-3 py-1.5 rounded-[var(--radius-control)] border text-[12.5px] animate-fadeIn ${
            commandFeedback.type === "error"
              ? "bg-[var(--danger-soft)] border-[var(--border)] text-[var(--danger)]"
              : "bg-[var(--surface-raised)] border-[var(--border)] text-[var(--text)]"
          }`}
        >
          <span className="truncate">{commandFeedback.text}</span>
          <button
            type="button"
            onClick={() => setCommandFeedback(null)}
            className="p-0.5 hover:opacity-80 cursor-pointer shrink-0"
            aria-label="Dismiss message"
          >
            <X className="w-3.5 h-3.5" strokeWidth={1.6} />
          </button>
        </div>
      )}

      {/* Composer Card: 20px radius, 1px low-contrast border, subtle border focus (no bright blue ring) */}
      <div
        ref={composerShellRef}
        className="composer-shell relative bg-[var(--composer-bg)] border border-[var(--composer-border)] hover:border-[var(--composer-hover-border)] focus-within:border-[var(--focus-border)] rounded-[var(--radius-composer)] px-3 pt-3 pb-2.5 transition-colors duration-[150ms]"
      >
        {/* Slash Command Autocomplete Popup */}
        {isSlashMenuOpen && (
          <SlashCommandMenu
            items={slashItems}
            activeIndex={clampedActiveIndex}
            language={language}
            headerCommand={slashMenuState.headerCommand}
            onHoverIndex={setSlashActiveIndex}
            onSelect={applySlashSelection}
          />
        )}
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

        {/* Direct Image Mode or /aimage / /image Slash Mode Notice + Width/Height controls */}
        {(isDirectImageMode || activeImageSlashMode) && (
          <div className="flex flex-wrap items-center gap-2 mb-2 animate-fadeIn">
            <div className="flex items-center gap-2 px-2.5 py-1 rounded-[var(--radius-control)] bg-[var(--sidebar-hover)] border border-[var(--border)] text-[var(--text)] text-[12px]">
              <ImageIcon className="w-3.5 h-3.5 shrink-0 text-[var(--accent)]" strokeWidth={1.6} />
              <span>
                {activeImageSlashMode === "aimage"
                  ? language === "fa"
                    ? "تصویر هوشمند (LLM + پرامپت پیش‌فرض)"
                    : "AI-assisted image (LLM + default prompt)"
                  : activeImageSlashMode === "image"
                    ? language === "fa"
                      ? "تصویر مستقیم (پرامپت خام)"
                      : "Direct image (raw prompt)"
                    : t("generateImage")}
              </span>
              <button
                type="button"
                onClick={() => {
                  if (activeImageSlashMode) {
                    resetComposerInput();
                  } else {
                    setIsDirectImageMode(false);
                  }
                }}
                className="p-0.5 text-[var(--text-2)] hover:text-[var(--text)] cursor-pointer"
                aria-label="Cancel image mode"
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
                onPointerDown={(e) => e.preventDefault()}
                onMouseDown={(e) => e.preventDefault()}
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
              onPointerDown={(e) => e.preventDefault()}
              onMouseDown={(e) => e.preventDefault()}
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
                onPointerDown={(e) => e.preventDefault()}
                onMouseDown={(e) => e.preventDefault()}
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
                onPointerDown={(e) => e.preventDefault()}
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
