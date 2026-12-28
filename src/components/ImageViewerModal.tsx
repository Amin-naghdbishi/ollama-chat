import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { RotateCw, Download, X } from "lucide-react";
import { FileAttachment } from "../types";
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

export async function downloadImageReliable(url: string, filename?: string): Promise<void> {
  const safeName = filename || `image-${Date.now()}.png`;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = objectUrl;
    a.download = safeName;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  } catch {
    const a = document.createElement("a");
    a.href = url;
    a.download = safeName;
    a.target = "_blank";
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
}

export const ImageViewerModal: React.FC<ImageViewerModalProps> = ({
  imageUrl,
  title,
  onClose,
  onDownload,
  language = "en",
}) => {
  const isFa = language === "fa";
  const [rotation, setRotation] = useState<number>(0);

  // Hide sidebar, support Escape key, and intercept mobile hardware/gesture Back button
  useEffect(() => {
    document.documentElement.setAttribute("data-image-viewer-open", "true");

    let closedByPopState = false;
    let pushedHistory = false;
    try {
      window.history.pushState({ ...(window.history.state || {}), imageViewerOpen: true }, "");
      pushedHistory = true;
    } catch {}

    const handlePopState = () => {
      closedByPopState = true;
      onClose();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("popstate", handlePopState);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.documentElement.removeAttribute("data-image-viewer-open");
      window.removeEventListener("popstate", handlePopState);
      window.removeEventListener("keydown", handleKeyDown);
      if (pushedHistory && !closedByPopState && window.history.state?.imageViewerOpen) {
        try {
          window.history.back();
        } catch {}
      }
    };
  }, [onClose]);

  const handleRotate = () => setRotation((prev) => (prev + 90) % 360);

  const handleDownloadClick = () => {
    if (onDownload) {
      onDownload();
      return;
    }
    void downloadImageReliable(imageUrl, `image-${Date.now()}.png`);
  };

  const modalContent = (
    <div
      className="fixed inset-0 z-[100] bg-black/90 flex flex-col select-none animate-fadeIn overflow-hidden"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title || (isFa ? "پیش‌نمایش تصویر" : "Image preview")}
    >
      {/* Minimal floating top-end action bar: Rotate, Download, Close */}
      <div
        className="w-full px-4 pt-3 pb-2 flex items-center justify-end gap-2 z-20 shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="glass-photo-control inline-flex items-center gap-1 p-1 rounded-full border border-white/15 bg-black/45">
          <button
            type="button"
            onClick={handleRotate}
            className="p-2 rounded-full text-white/85 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
            title={isFa ? "چرخش ۹۰ درجه" : "Rotate 90°"}
            aria-label={isFa ? "چرخش ۹۰ درجه" : "Rotate 90 degrees"}
          >
            <RotateCw className="w-[18px] h-[18px]" strokeWidth={1.7} />
          </button>

          <button
            type="button"
            onClick={handleDownloadClick}
            className="p-2 rounded-full text-white/85 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
            title={isFa ? "دانلود تصویر" : "Download image"}
            aria-label={isFa ? "دانلود تصویر" : "Download image"}
          >
            <Download className="w-[18px] h-[18px]" strokeWidth={1.7} />
          </button>

          <span className="h-4 w-px bg-white/15 mx-0.5" />

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full text-white/85 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
            title={isFa ? "بستن (Esc)" : "Close (Esc)"}
            aria-label={isFa ? "بستن نمایشگر تصویر" : "Close image viewer"}
          >
            <X className="w-[18px] h-[18px]" strokeWidth={1.7} />
          </button>
        </div>
      </div>

      {/* Large centered image stage */}
      <div className="flex-1 w-full flex items-center justify-center p-2 sm:p-5 overflow-hidden">
        <img
          src={imageUrl}
          alt={title || "Full size preview"}
          draggable={false}
          onClick={(e) => e.stopPropagation()}
          className="max-h-[88vh] max-w-[95vw] object-contain rounded-[var(--radius-card)] select-none transition-transform duration-200 ease-out"
          style={{ transform: `rotate(${rotation}deg)` }}
        />
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modalContent, document.body) : modalContent;
};
