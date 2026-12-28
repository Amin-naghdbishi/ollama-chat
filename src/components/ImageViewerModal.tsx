import React, { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  ZoomIn,
  ZoomOut,
  RotateCcw,
  RotateCw,
  Download,
  X,
  History,
  AlertCircle,
} from "lucide-react";
import { ChatComposer } from "./ChatComposer";
import { FileAttachment, ImageVersion, ImageVersionHistory } from "../types";
import { mediaService } from "../services/mediaService";
import { Language } from "../lib/i18n";

interface ImageViewerModalProps {
  imageUrl: string;
  rootImageId?: string;
  sourceMessageId?: string;
  title?: string;
  onClose: () => void;
  onDownload?: () => void;
  onApplyEdit?: (params: {
    sourceImageUrl: string;
    sourceVersionId?: string;
    sourceMessageId?: string;
    sourceTitle?: string;
    editInstruction: string;
    referenceImages?: FileAttachment[];
  }) => Promise<string | null>;
  isEditingGenerating?: boolean;
  editingProgress?: { step: number; totalSteps: number; percent?: number };
  onStopEditingGeneration?: () => void;
  selectedModel?: string | null;
  language?: Language;
}

export const ImageViewerModal: React.FC<ImageViewerModalProps> = ({
  imageUrl: initialImageUrl,
  rootImageId = `img-${Date.now()}`,
  sourceMessageId,
  title,
  onClose,
  onDownload,
  onApplyEdit,
  isEditingGenerating = false,
  editingProgress,
  onStopEditingGeneration,
  selectedModel,
  language = "en",
}) => {
  const isFa = language === "fa";
  // Version History State
  const [versionHistory, setVersionHistory] = useState<ImageVersionHistory>(
    () =>
      mediaService.initHistoryIfNeeded(
        rootImageId,
        initialImageUrl,
        title || (language === "fa" ? "تصویر اصلی" : "Original visual")
      )
  );

  const currentVersion: ImageVersion =
    versionHistory.versions.find(
      (v) => v.id === versionHistory.currentVersionId
    ) ||
    versionHistory.versions[versionHistory.versions.length - 1] || {
      id: "v1",
      versionNumber: 1,
      imageUrl: initialImageUrl,
      timestamp: Date.now(),
    };

  const activeImageUrl = currentVersion.imageUrl || initialImageUrl;

  // Pan & Zoom State
  const [zoom, setZoom] = useState<number>(1);
  const [rotation, setRotation] = useState<number>(0);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const dragStart = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const pinchStartDist = useRef<number | null>(null);
  const pinchStartZoom = useRef<number>(1);
  const lastTapTime = useRef<number>(0);

  // Error state
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Hide sidebar and close on Escape key while viewer is open
  useEffect(() => {
    document.documentElement.setAttribute("data-image-viewer-open", "true");
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.documentElement.removeAttribute("data-image-viewer-open");
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  // Pan & Zoom controls
  const handleZoomIn = () =>
    setZoom((prev) => Math.min(5, +(prev * 1.25).toFixed(2)));
  const handleZoomOut = () =>
    setZoom((prev) => Math.max(0.25, +(prev / 1.25).toFixed(2)));
  const handleResetZoom = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setRotation(0);
  };
  const handleRotate = () => {
    setRotation((prev) => (prev + 90) % 360);
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    if (e.deltaY < 0) {
      handleZoomIn();
    } else {
      handleZoomOut();
    }
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsDragging(true);
    dragStart.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging) return;
    setPan({
      x: e.clientX - dragStart.current.x,
      y: e.clientY - dragStart.current.y,
    });
  };

  const handleMouseUp = () => setIsDragging(false);

  const getTouchDistance = (t1: React.Touch, t2: React.Touch) => {
    const dx = t1.clientX - t2.clientX;
    const dy = t1.clientY - t2.clientY;
    return Math.hypot(dx, dy);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      pinchStartDist.current = getTouchDistance(e.touches[0], e.touches[1]);
      pinchStartZoom.current = zoom;
      setIsDragging(false);
    } else if (e.touches.length === 1) {
      const now = Date.now();
      if (now - lastTapTime.current < 280) {
        if (zoom > 1.2) {
          setZoom(1);
          setPan({ x: 0, y: 0 });
        } else {
          setZoom(2.5);
        }
        lastTapTime.current = 0;
        return;
      }
      lastTapTime.current = now;
      setIsDragging(true);
      dragStart.current = {
        x: e.touches[0].clientX - pan.x,
        y: e.touches[0].clientY - pan.y,
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchStartDist.current) {
      const dist = getTouchDistance(e.touches[0], e.touches[1]);
      const ratio = dist / pinchStartDist.current;
      const nextZoom = Math.min(5, Math.max(0.5, +(pinchStartZoom.current * ratio).toFixed(2)));
      setZoom(nextZoom);
    } else if (e.touches.length === 1 && isDragging) {
      setPan({
        x: e.touches[0].clientX - dragStart.current.x,
        y: e.touches[0].clientY - dragStart.current.y,
      });
    }
  };

  const handleTouchEnd = () => {
    pinchStartDist.current = null;
    setIsDragging(false);
  };

  const handleDownloadImage = () => {
    if (onDownload) {
      onDownload();
      return;
    }
    const a = document.createElement("a");
    a.href = activeImageUrl;
    a.download = `image-v${currentVersion.versionNumber}-${Date.now()}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleComposerSendEdit = async (
    text: string,
    attachments?: FileAttachment[]
  ) => {
    if (!text.trim() || !onApplyEdit) return;

    setErrorMessage(null);
    try {
      const newUrl = await onApplyEdit({
        sourceImageUrl: activeImageUrl,
        sourceVersionId: currentVersion.id,
        sourceMessageId,
        sourceTitle: title || `Version ${currentVersion.versionNumber}`,
        editInstruction: text.trim(),
        referenceImages: attachments,
      });

      if (newUrl) {
        mediaService.addVersion(rootImageId, {
          imageUrl: newUrl,
          editInstruction: text.trim(),
          parentVersionId: currentVersion.id,
          toolUsed: "edit-prompt",
        });
        const updated = mediaService.getVersionHistory(rootImageId);
        if (updated) {
          setVersionHistory(updated);
        }
      }
    } catch (err: any) {
      setErrorMessage(err.message || String(err));
    }
  };

  const progressPercent =
    editingProgress?.percent ??
    (editingProgress && editingProgress.totalSteps > 0
      ? Math.round((editingProgress.step / editingProgress.totalSteps) * 100)
      : 45);

  const modalContent = (
    <div
      className="fixed inset-0 z-[100] bg-black/92 flex flex-col justify-between select-none animate-fadeIn overflow-hidden"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title || "Image Viewer"}
    >
      {/* Top Toolbar */}
      <div
        className="w-full px-4 py-2.5 flex items-center justify-between bg-black/60 border-b border-white/10 z-20 shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 text-[13px] text-white/90 truncate max-w-sm sm:max-w-md">
          <span dir="auto" className="font-medium truncate">
            {title || (isFa ? "نمایشگر تصویر" : "Image Viewer")}
          </span>
          <span className="text-[11px] font-mono text-white/60 shrink-0">
            v{currentVersion.versionNumber}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="flex items-center gap-0.5 bg-white/6 border border-white/12 rounded-[var(--radius-control)] p-0.5">
            <button
              type="button"
              onClick={handleZoomOut}
              className="p-1.5 rounded-[var(--radius-control)] text-white/75 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              title={isFa ? "کوچک‌نمایی (-)" : "Zoom out (-)"}
              aria-label={isFa ? "کوچک‌نمایی" : "Zoom out"}
            >
              <ZoomOut className="w-4 h-4" strokeWidth={1.6} />
            </button>

            <span className="font-mono text-[11.5px] px-2 text-white/85 min-w-[48px] text-center tabular-nums">
              {Math.round(zoom * 100)}%
            </span>

            <button
              type="button"
              onClick={handleZoomIn}
              className="p-1.5 rounded-[var(--radius-control)] text-white/75 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              title={isFa ? "بزرگ‌نمایی (+)" : "Zoom in (+)"}
              aria-label={isFa ? "بزرگ‌نمایی" : "Zoom in"}
            >
              <ZoomIn className="w-4 h-4" strokeWidth={1.6} />
            </button>

            <div className="h-4 w-px bg-white/15 mx-0.5" />

            <button
              type="button"
              onClick={handleRotate}
              className="p-1.5 rounded-[var(--radius-control)] text-white/75 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              title={isFa ? "چرخش ۹۰ درجه" : "Rotate 90°"}
              aria-label={isFa ? "چرخش ۹۰ درجه" : "Rotate 90 degrees"}
            >
              <RotateCw className="w-4 h-4" strokeWidth={1.6} />
            </button>

            <button
              type="button"
              onClick={handleResetZoom}
              className="p-1.5 rounded-[var(--radius-control)] text-white/75 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              title={isFa ? "بازنشانی بزرگ‌نمایی" : "Reset zoom & pan"}
              aria-label={isFa ? "بازنشانی بزرگ‌نمایی" : "Reset zoom and pan"}
            >
              <RotateCcw className="w-4 h-4" strokeWidth={1.6} />
            </button>

            <button
              type="button"
              onClick={handleDownloadImage}
              className="p-1.5 rounded-[var(--radius-control)] text-white/75 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              title={isFa ? "دانلود تصویر" : "Download image"}
              aria-label={isFa ? "دانلود تصویر" : "Download image"}
            >
              <Download className="w-4 h-4" strokeWidth={1.6} />
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-[var(--radius-control)] bg-white/6 hover:bg-white/12 text-white/80 hover:text-white border border-white/12 transition-colors cursor-pointer"
            title={isFa ? "بستن (Esc)" : "Close (Esc)"}
            aria-label={isFa ? "بستن نمایشگر تصویر" : "Close image viewer"}
          >
            <X className="w-4 h-4" strokeWidth={1.6} />
          </button>
        </div>
      </div>

      {/* Upper-Left Vertical Version Strip */}
      <div
        className="absolute top-16 left-4 z-30 flex flex-col gap-1.5 max-h-[calc(100vh-220px)] overflow-y-auto p-1.5 rounded-[var(--radius-card)] bg-black/70 border border-white/12 select-none custom-scrollbar"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-1.5 px-1 py-1 text-[10.5px] font-mono text-white/60 border-b border-white/10">
          <History className="w-3 h-3" strokeWidth={1.6} />
          <span>v({versionHistory.versions.length})</span>
        </div>

        <div className="flex flex-col gap-1.5">
          {versionHistory.versions.map((ver) => {
            const isActive = ver.id === currentVersion.id;
            return (
              <button
                key={ver.id}
                type="button"
                onClick={() => {
                  mediaService.setActiveVersion(rootImageId, ver.id);
                  const updated = mediaService.getVersionHistory(rootImageId);
                  if (updated) setVersionHistory(updated);
                }}
                className={`relative rounded-[var(--radius-control)] overflow-hidden cursor-pointer transition-all duration-150 flex items-center justify-center shrink-0 ${
                  isActive
                    ? "ring-2 ring-[var(--accent)] border border-[var(--accent)]"
                    : "border border-white/20 hover:border-white/50 opacity-75 hover:opacity-100"
                }`}
                title={ver.editInstruction || `Version ${ver.versionNumber}`}
              >
                <img
                  src={ver.imageUrl}
                  alt={`Version ${ver.versionNumber}`}
                  className="w-12 h-12 object-cover"
                />
                <span
                  className={`absolute bottom-0.5 right-0.5 px-1 rounded text-[9px] font-mono font-medium ${
                    isActive
                      ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                      : "bg-black/75 text-white/90"
                  }`}
                >
                  v{ver.versionNumber}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Image Stage */}
      <div
        className="flex-1 w-full flex items-center justify-center overflow-hidden relative"
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        style={{ cursor: isDragging ? "grabbing" : "grab", touchAction: "none" }}
      >
        <div
          className="transition-transform duration-75 ease-out select-none relative flex items-center justify-center"
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom}) rotate(${rotation}deg)`,
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <img
            src={activeImageUrl}
            alt="Full size preview"
            draggable={false}
            className="max-h-[75vh] max-w-[85vw] object-contain rounded-[var(--radius-card)] pointer-events-none select-none border border-white/10"
          />
        </div>
      </div>

      {/* Error Banner */}
      {errorMessage && (
        <div
          className="mx-auto mb-2 px-4 py-2 rounded-[var(--radius-control)] bg-[var(--danger-soft)] border border-[var(--danger)]/40 text-[var(--danger)] text-[12.5px] flex items-center gap-2 max-w-lg z-20 animate-fadeIn"
          onClick={(e) => e.stopPropagation()}
        >
          <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.6} />
          <span dir="auto" className="truncate">
            {errorMessage}
          </span>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="p-0.5 hover:opacity-80 ms-auto cursor-pointer"
            aria-label="Dismiss error"
          >
            <X className="w-3.5 h-3.5" strokeWidth={1.6} />
          </button>
        </div>
      )}

      {/* Progress Indicator */}
      {isEditingGenerating && (
        <div
          className="mx-auto mb-2 w-full max-w-xl px-4 py-2.5 rounded-[var(--radius-control)] bg-[var(--surface-raised)] border border-[var(--border)] text-[12px] text-[var(--text-2)] flex flex-col gap-1.5 z-20 animate-fadeIn"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between font-mono text-[11.5px]">
            <span>{isFa ? "در حال اعمال ویرایش روی تصویر..." : "Applying image edits..."}</span>
            {editingProgress && (
              <span>
                {isFa ? "گام" : "Step"} {editingProgress.step} / {editingProgress.totalSteps}
                {editingProgress.percent ? ` (${editingProgress.percent}%)` : ""}
              </span>
            )}
          </div>
          <div className="w-full h-1 bg-[var(--surface-active)] rounded-full overflow-hidden">
            <div
              className="h-full bg-[var(--accent)] transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>
      )}

      {/* Reused Chat Composer */}
      <div
        className="w-full shrink-0 z-20 pt-1 pb-3"
        onClick={(e) => e.stopPropagation()}
      >
        <ChatComposer
          placeholder={isFa ? "ویرایش مورد نظر را توضیح دهید..." : "Describe edits..."}
          onSendMessage={handleComposerSendEdit}
          onStopGeneration={onStopEditingGeneration || (() => {})}
          isGenerating={isEditingGenerating}
          selectedModel={selectedModel || null}
          enableThinking={false}
          onToggleThinking={() => {}}
          language={language}
          className="w-full max-w-3xl xl:max-w-4xl mx-auto px-3 sm:px-6"
        />
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modalContent, document.body) : modalContent;
};
