import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { createPortal } from "react-dom";
import {
  RotateCw,
  Download,
  X,
  Paintbrush,
  Eraser,
  Undo2,
  Trash2,
  SlidersHorizontal,
  Sparkles,
  Square,
  AlertCircle,
} from "lucide-react";
import { FileAttachment, ImageVersion } from "../types";
import { Language } from "../lib/i18n";
import { Storage } from "../lib/storage";
import { ComfyApi } from "../services/comfyApi";
import { mediaService } from "../services/mediaService";
import { LiquidMorphCanvas } from "./LiquidMorphCanvas";
import {
  AVAILABLE_UPSCALERS,
  WorkflowFamily,
  findCheckpointForFamily,
  getWorkflowFamilyForCheckpoint,
  getWorkflowsForFamily,
} from "../services/workflowRegistry";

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
  rootImageId,
  title,
  onClose,
  onDownload,
  selectedModel,
  language = "en",
}) => {
  const isFa = language === "fa";
  const effectiveRootId = rootImageId || imageUrl;

  // Version history (v1 original, v2 edited, v3...)
  const [versions, setVersions] = useState<ImageVersion[]>(() => {
    const hist = mediaService.initHistoryIfNeeded(effectiveRootId, imageUrl, title || "Original");
    return hist.versions;
  });
  const [activeVersionId, setActiveVersionId] = useState<string>(() => {
    const hist = mediaService.getVersionHistory(effectiveRootId);
    return hist?.currentVersionId || "";
  });

  const activeVersion = useMemo(() => {
    return versions.find((v) => v.id === activeVersionId) || versions[versions.length - 1];
  }, [versions, activeVersionId]);

  const currentDisplayUrl = activeVersion?.imageUrl || imageUrl;

  const [rotation, setRotation] = useState<number>(0);

  // Workflow selection (Pony vs BigLust — focusing on edit/repair/upscale workflows)
  const [family, setFamily] = useState<WorkflowFamily>(
    () => getWorkflowFamilyForCheckpoint(selectedModel) || "pony"
  );
  const editWorkflows = useMemo(() => {
    const all = getWorkflowsForFamily(family);
    const ordered = [
      ...all.filter((w) => w.mode === "inpaint"),
      ...all.filter((w) => w.mode === "upscale"),
    ];
    return ordered.length > 0 ? ordered : all;
  }, [family]);

  const [workflowId, setWorkflowId] = useState<string>(() => editWorkflows[0]?.id || "pony-10");
  const activeWorkflow = useMemo(
    () => editWorkflows.find((w) => w.id === workflowId) || editWorkflows[0],
    [editWorkflows, workflowId]
  );

  // Installed ComfyUI checkpoints (fetched lazily when preview opens)
  const [installedCheckpoints, setInstalledCheckpoints] = useState<string[]>([]);
  useEffect(() => {
    const endpoint = Storage.getSettings().comfyUiEndpoint || "http://127.0.0.1:8188";
    let mounted = true;
    void ComfyApi.fetchCheckpoints(endpoint)
      .then((list) => {
        if (mounted && Array.isArray(list)) setInstalledCheckpoints(list);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  // Prompts & Advanced Settings popover
  const [prompt, setPrompt] = useState("");
  const [negativePrompt, setNegativePrompt] = useState(activeWorkflow.defaults.negativePrompt);
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [denoise, setDenoise] = useState(activeWorkflow.defaults.denoise);
  const [steps, setSteps] = useState(activeWorkflow.defaults.steps);
  const [cfg, setCfg] = useState(activeWorkflow.defaults.cfg);
  const [upscaleBy, setUpscaleBy] = useState(activeWorkflow.defaults.upscaleBy);
  const [upscaleModel, setUpscaleModel] = useState(activeWorkflow.defaults.upscaleModel);

  // Sync defaults when workflow changes
  useEffect(() => {
    setNegativePrompt(activeWorkflow.defaults.negativePrompt);
    setDenoise(activeWorkflow.defaults.denoise);
    setSteps(activeWorkflow.defaults.steps);
    setCfg(activeWorkflow.defaults.cfg);
    setUpscaleBy(activeWorkflow.defaults.upscaleBy);
    setUpscaleModel(activeWorkflow.defaults.upscaleModel);
  }, [activeWorkflow]);

  // Mask Brush state
  const [isMaskMode, setIsMaskMode] = useState(false);
  const [isEraser, setIsEraser] = useState(false);
  const [brushSize, setBrushSize] = useState(32);
  const [hasMaskStrokes, setHasMaskStrokes] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  const maskCanvasRef = useRef<HTMLCanvasElement>(null);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const maskHistoryRef = useRef<ImageData[]>([]);
  const promptInputRef = useRef<HTMLInputElement>(null);

  // Generation state (runs right inside preview modal — never closes on Enter!)
  const [isGenerating, setIsGenerating] = useState(false);
  const [isMorphRevealing, setIsMorphRevealing] = useState(false);
  const [morphRevealUrl, setMorphRevealUrl] = useState<string | null>(null);
  const [progressPercent, setProgressPercent] = useState(0);
  const [progressText, setProgressText] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const activeSocketRef = useRef<{ close: () => void; setPromptId: (id: string) => void } | null>(null);
  const morphSourceUrlRef = useRef<string | null>(null);
  const onCloseRef = useRef(onClose);
  const isMoreOpenRef = useRef(isMoreOpen);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    isMoreOpenRef.current = isMoreOpen;
  }, [isMoreOpen]);

  // Keep mask canvas aligned to loaded image's natural pixel dimensions
  const syncCanvasDimensions = useCallback(() => {
    const img = imgRef.current;
    const canvas = maskCanvasRef.current;
    if (!img || !canvas) return;
    const natW = img.naturalWidth || 1024;
    const natH = img.naturalHeight || 1024;
    if (canvas.width !== natW || canvas.height !== natH) {
      canvas.width = natW;
      canvas.height = natH;
      const ctx = canvas.getContext("2d");
      ctx?.clearRect(0, 0, natW, natH);
      maskHistoryRef.current = [];
      setHasMaskStrokes(false);
    }
  }, []);

  // Reset mask whenever displayed version changes
  useEffect(() => {
    const canvas = maskCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext("2d");
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
    maskHistoryRef.current = [];
    setHasMaskStrokes(false);
  }, [currentDisplayUrl]);

  // Hide sidebar, support Escape key, and intercept mobile Back button (mount ONCE — fixes B2 & B6!)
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
      onCloseRef.current();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (isMoreOpenRef.current) {
          setIsMoreOpen(false);
          return;
        }
        onCloseRef.current();
      }
    };

    window.addEventListener("popstate", handlePopState);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      activeSocketRef.current?.close();
      abortControllerRef.current?.abort();
      document.documentElement.removeAttribute("data-image-viewer-open");
      window.removeEventListener("popstate", handlePopState);
      window.removeEventListener("keydown", handleKeyDown);
      if (pushedHistory && !closedByPopState && window.history.state?.imageViewerOpen) {
        try {
          window.history.back();
        } catch {}
      }
    };
  }, []);

  const handleSelectFamily = (nextFamily: WorkflowFamily) => {
    setFamily(nextFamily);
    const all = getWorkflowsForFamily(nextFamily);
    const firstEdit = all.find((w) => w.mode === "inpaint") || all[0];
    if (firstEdit) setWorkflowId(firstEdit.id);
    setErrorMsg(null);
  };

  // Mask canvas pointer drawing with exact inverse rotation mapping (fixes B3!)
  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = maskCanvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / Math.max(1, rect.width);
    const ny = (e.clientY - rect.top) / Math.max(1, rect.height);
    const norm = ((rotation % 360) + 360) % 360;
    let ux = nx;
    let uy = ny;
    if (norm === 90) {
      ux = ny;
      uy = 1 - nx;
    } else if (norm === 180) {
      ux = 1 - nx;
      uy = 1 - ny;
    } else if (norm === 270) {
      ux = 1 - ny;
      uy = nx;
    }
    return {
      x: ux * canvas.width,
      y: uy * canvas.height,
    };
  };

  const handleMaskPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isMaskMode || isGenerating || activeWorkflow.mode !== "inpaint") return;
    const canvas = maskCanvasRef.current;
    const ctx = canvas?.getContext("2d");
    const pt = getCanvasPoint(e);
    if (!canvas || !ctx || !pt) return;

    e.preventDefault();
    e.stopPropagation();
    canvas.setPointerCapture(e.pointerId);

    try {
      const snap = ctx.getImageData(0, 0, canvas.width, canvas.height);
      maskHistoryRef.current.push(snap);
      if (maskHistoryRef.current.length > 20) maskHistoryRef.current.shift();
    } catch {}

    isDrawingRef.current = true;
    lastPointRef.current = pt;

    const scaledBrush = Math.max(
      4,
      (brushSize / Math.max(1, canvas.getBoundingClientRect().width)) * canvas.width
    );

    ctx.save();
    ctx.globalCompositeOperation = isEraser ? "destination-out" : "source-over";
    ctx.fillStyle = "rgba(255, 68, 102, 1)";
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, scaledBrush / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    if (!isEraser) setHasMaskStrokes(true);
  };

  const handleMaskPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !isMaskMode) return;
    const canvas = maskCanvasRef.current;
    const ctx = canvas?.getContext("2d");
    const pt = getCanvasPoint(e);
    const prev = lastPointRef.current;
    if (!canvas || !ctx || !pt || !prev) return;

    e.preventDefault();
    e.stopPropagation();
    const scaledBrush = Math.max(
      4,
      (brushSize / Math.max(1, canvas.getBoundingClientRect().width)) * canvas.width
    );

    ctx.save();
    ctx.globalCompositeOperation = isEraser ? "destination-out" : "source-over";
    ctx.strokeStyle = "rgba(255, 68, 102, 1)";
    ctx.lineWidth = scaledBrush;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    ctx.restore();

    lastPointRef.current = pt;
    if (!isEraser) setHasMaskStrokes(true);
  };

  const handleMaskPointerUp = () => {
    isDrawingRef.current = false;
    lastPointRef.current = null;
  };

  const handleUndoMask = () => {
    const canvas = maskCanvasRef.current;
    const ctx = canvas?.getContext("2d");
    const snap = maskHistoryRef.current.pop();
    if (!canvas || !ctx || !snap) return;
    ctx.putImageData(snap, 0, 0);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let any = false;
    for (let i = 3; i < data.length; i += 16) {
      if (data[i] > 10) {
        any = true;
        break;
      }
    }
    setHasMaskStrokes(any);
  };

  const handleClearMask = () => {
    const canvas = maskCanvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    maskHistoryRef.current.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasMaskStrokes(false);
  };

  /**
   * Exports a pure opaque RGB red-channel mask PNG so ComfyUI never suffers premultiplied-alpha black halos.
   */
  const exportOpaqueRedMaskDataUrl = (): string | null => {
    const srcCanvas = maskCanvasRef.current;
    if (!srcCanvas) return null;
    const out = document.createElement("canvas");
    out.width = srcCanvas.width;
    out.height = srcCanvas.height;
    const outCtx = out.getContext("2d");
    const srcCtx = srcCanvas.getContext("2d");
    if (!outCtx || !srcCtx) return null;

    const srcData = srcCtx.getImageData(0, 0, srcCanvas.width, srcCanvas.height);
    const outData = outCtx.createImageData(out.width, out.height);
    const s = srcData.data;
    const o = outData.data;
    let painted = false;
    for (let i = 0; i < s.length; i += 4) {
      if (s[i + 3] > 20) {
        painted = true;
        o[i] = 255;
        o[i + 1] = 0;
        o[i + 2] = 0;
        o[i + 3] = 255;
      } else {
        o[i] = 0;
        o[i + 1] = 0;
        o[i + 2] = 0;
        o[i + 3] = 255;
      }
    }
    if (!painted) return null;
    outCtx.putImageData(outData, 0, 0);
    return out.toDataURL("image/png");
  };

  const handleStopGeneration = () => {
    abortControllerRef.current?.abort();
    const endpoint = Storage.getSettings().comfyUiEndpoint || "http://127.0.0.1:8188";
    void ComfyApi.interrupt(endpoint);
  };

  const handleExecuteEdit = async () => {
    if (isGenerating) return;
    setErrorMsg(null);
    setIsMoreOpen(false);

    if (activeWorkflow.mode === "inpaint") {
      const testMask = exportOpaqueRedMaskDataUrl();
      if (!testMask) {
        setIsMaskMode(true);
        setErrorMsg(
          isFa
            ? "ابتدا روی قسمتی که می‌خواهید اصلاح شود ماسک بکشید."
            : "Please paint a mask on the image first."
        );
        return;
      }
      if (!prompt.trim()) {
        setErrorMsg(
          isFa
            ? "بنویسید داخل ناحیه ماسک‌شده چه چیزی ساخته شود."
            : "Enter a prompt describing what should appear inside the mask."
        );
        promptInputRef.current?.focus();
        return;
      }
    }

    const settings = Storage.getSettings();
    const comfyEndpoint = settings.comfyUiEndpoint || "http://127.0.0.1:8188";
    const checkpoint = findCheckpointForFamily(family, installedCheckpoints, selectedModel) || "";

    setIsGenerating(true);
    setIsMorphRevealing(false);
    setMorphRevealUrl(null);
    morphSourceUrlRef.current = currentDisplayUrl;
    setIsMaskMode(false);
    setProgressPercent(3);
    setProgressText(isFa ? "در حال آماده‌سازی..." : "Preparing...");

    const abortController = new AbortController();
    abortControllerRef.current = abortController;
    const clientId = ComfyApi.generateClientId();

    const progressSocket = ComfyApi.openProgressSocket({
      clientId,
      endpoint: comfyEndpoint,
      totalSteps: steps,
      onProgress: (p) => {
        const pct =
          typeof p.percent === "number"
            ? p.percent
            : Math.round((p.step / Math.max(1, p.totalSteps)) * 100);
        setProgressPercent(Math.max(3, Math.min(99, pct)));
        setProgressText(`${p.step} / ${p.totalSteps}`);
      },
    });
    activeSocketRef.current = progressSocket;

    try {
      setProgressText(isFa ? "در حال آپلود تصویر..." : "Uploading image...");
      const uploadedSource = await ComfyApi.uploadImage({
        imageDataUrl: currentDisplayUrl,
        endpoint: comfyEndpoint,
      });

      let maskFilename: string | undefined;
      if (activeWorkflow.mode === "inpaint") {
        const maskDataUrl = exportOpaqueRedMaskDataUrl();
        if (!maskDataUrl) {
          throw new Error(isFa ? "ماسکی کشیده نشده است." : "No mask painted.");
        }
        setProgressText(isFa ? "در حال آپلود ماسک..." : "Uploading mask...");
        const uploadedMask = await ComfyApi.uploadImage({
          imageDataUrl: maskDataUrl,
          endpoint: comfyEndpoint,
        });
        maskFilename = uploadedMask.name;
      }

      const graph = activeWorkflow.buildGraph({
        checkpoint,
        positivePrompt: prompt.trim(),
        negativePrompt: negativePrompt.trim(),
        width: activeWorkflow.defaults.width,
        height: activeWorkflow.defaults.height,
        steps: Math.max(1, Math.round(steps)),
        cfg: Number(cfg) || activeWorkflow.defaults.cfg,
        sampler: activeWorkflow.defaults.sampler,
        scheduler: activeWorkflow.defaults.scheduler,
        seed: 0,
        denoise: Math.max(0.05, Math.min(1.0, Number(denoise) || activeWorkflow.defaults.denoise)),
        upscaleBy: Math.max(1.0, Math.min(4.0, Number(upscaleBy) || activeWorkflow.defaults.upscaleBy)),
        upscaleModel,
        sourceImageFilename: uploadedSource.name,
        maskImageFilename: maskFilename,
      });

      setProgressText(isFa ? "در حال پردازش..." : "Generating...");
      const { promptId } = await ComfyApi.queueWorkflowGraph({
        promptGraph: graph,
        clientId,
        endpoint: comfyEndpoint,
      });

      const result = await ComfyApi.trackPrompt({
        promptId,
        clientId,
        totalSteps: steps,
        outputNodeId: activeWorkflow.outputNodeId,
        endpoint: comfyEndpoint,
        signal: abortController.signal,
        existingSocket: progressSocket,
        onProgress: (p) => {
          const pct =
            typeof p.percent === "number"
              ? p.percent
              : Math.round((p.step / Math.max(1, p.totalSteps)) * 100);
          setProgressPercent(Math.max(3, Math.min(99, pct)));
          setProgressText(`${p.step} / ${p.totalSteps}`);
        },
      });

      const newVer = mediaService.addVersion(effectiveRootId, {
        imageUrl: result.imageUrl,
        editInstruction: prompt.trim() || activeWorkflow.titleEn,
        toolUsed: activeWorkflow.mode === "inpaint" ? "erase" : "edit-prompt",
        parentVersionId: activeVersion?.id,
        hasMask: activeWorkflow.mode === "inpaint",
      });

      const updatedHist = mediaService.getVersionHistory(effectiveRootId);
      setVersions(updatedHist?.versions || [...versions, newVer]);
      setActiveVersionId(newVer.id);
      setRotation(0);
      setProgressPercent(100);
      setProgressText(isFa ? "نسخه جدید آماده شد" : "New version ready");
      setMorphRevealUrl(result.imageUrl);
      setIsMorphRevealing(true);
    } catch (err: any) {
      if (err?.name !== "AbortError") {
        setErrorMsg(err?.message || (isFa ? "خطا در انجام ادیت." : "Edit failed."));
      }
      progressSocket.close();
      setIsGenerating(false);
    } finally {
      activeSocketRef.current = null;
      abortControllerRef.current = null;
    }
  };

  const handleSelectVersion = (ver: ImageVersion) => {
    setActiveVersionId(ver.id);
    mediaService.setActiveVersion(effectiveRootId, ver.id);
    setRotation(0);
    setErrorMsg(null);
  };

  const handleRotate = () => setRotation((prev) => (prev + 90) % 360);

  const handleDownloadClick = () => {
    if (onDownload && activeVersion?.versionNumber === 1) {
      onDownload();
      return;
    }
    void downloadImageReliable(
      currentDisplayUrl,
      `image-v${activeVersion?.versionNumber || 1}-${Date.now()}.png`
    );
  };

  const handlePromptKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      void handleExecuteEdit();
    }
  };

  const modalContent = (
    <div
      className="fixed inset-0 z-[100] bg-black/92 flex flex-col select-none animate-fadeIn overflow-hidden"
      onClick={() => {
        if (!isMaskMode && !isGenerating) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={title || (isFa ? "پیش‌نمایش تصویر" : "Image preview")}
    >
      {/* Top Bar: Version Strip (start) + Minimal Actions (end) — safe-area padded */}
      <div
        className="w-full px-[max(0.75rem,env(safe-area-inset-left))] sm:px-5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2 flex items-center justify-between gap-2 z-30 shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Version Switcher (v1, v2, v3...) */}
        <div className="flex items-center gap-1.5 overflow-x-auto max-w-[60vw]">
          {versions.length > 1 && (
            <div className="glass-photo-control inline-flex items-center gap-1 p-1 rounded-full border border-white/15 bg-black/45">
              {versions.map((ver) => {
                const isActive = ver.id === activeVersion?.id;
                return (
                  <button
                    key={ver.id}
                    type="button"
                    onClick={() => handleSelectVersion(ver)}
                    className={`px-2.5 py-1 rounded-full text-[12px] font-mono transition-colors cursor-pointer whitespace-nowrap ${
                      isActive
                        ? "bg-white text-black font-semibold"
                        : "text-white/80 hover:text-white hover:bg-white/15"
                    }`}
                    title={ver.editInstruction || `Version ${ver.versionNumber}`}
                  >
                    v{ver.versionNumber}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Rotate, Download, Close */}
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

      {/* Main Image Stage with Mask Canvas & Gemini-Style Generation Aurora */}
      <div className="flex-1 w-full flex items-center justify-center p-2 sm:p-4 overflow-hidden relative">
        <div
          onClick={(e) => e.stopPropagation()}
          className={`relative inline-flex items-center justify-center rounded-[var(--radius-card)] overflow-hidden transition-shadow duration-300 ${
            isGenerating ? "gemini-edit-ring" : ""
          }`}
          style={{ transform: `rotate(${rotation}deg)` }}
        >
          <img
            ref={imgRef}
            src={currentDisplayUrl}
            alt={title || "Full size preview"}
            draggable={false}
            onLoad={syncCanvasDimensions}
            className="max-h-[68vh] sm:max-h-[72vh] max-w-[94vw] object-contain block select-none"
          />

          {/* Mask Drawing Canvas Overlay */}
          {activeWorkflow.mode === "inpaint" && !isGenerating && (
            <canvas
              ref={maskCanvasRef}
              onPointerDown={handleMaskPointerDown}
              onPointerMove={handleMaskPointerMove}
              onPointerUp={handleMaskPointerUp}
              onPointerCancel={handleMaskPointerUp}
              className={`absolute inset-0 w-full h-full transition-opacity ${
                isMaskMode
                  ? "opacity-55 cursor-crosshair pointer-events-auto"
                  : hasMaskStrokes
                    ? "opacity-40 pointer-events-none"
                    : "opacity-0 pointer-events-none"
              }`}
              style={{ touchAction: isMaskMode ? "none" : "auto" }}
            />
          )}

          {/* Liquid Morph Shader Overlay (morphs smoothly from current image -> v2!) */}
          {(isGenerating || isMorphRevealing) && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center overflow-hidden">
              <LiquidMorphCanvas
                startColor="#24262b"
                sourceUrl={morphSourceUrlRef.current}
                revealUrl={morphRevealUrl}
                glass={1.0}
                onRevealComplete={() => {
                  setIsMorphRevealing(false);
                  setIsGenerating(false);
                  setMorphRevealUrl(null);
                  morphSourceUrlRef.current = null;
                }}
                className="absolute inset-0 w-full h-full"
              />

              {!isMorphRevealing && (
                <div className="relative z-10 px-5 py-3 rounded-full bg-black/55 border border-white/20 backdrop-blur-md flex items-center gap-3 shadow-2xl text-white">
                  <span className="font-mono text-[16px] font-semibold tabular-nums leading-none">
                    {progressPercent}%
                  </span>
                  <span className="h-3.5 w-px bg-white/20" />
                  <span className="font-mono text-[11.5px] text-white/80">{progressText}</span>
                  <button
                    type="button"
                    onClick={handleStopGeneration}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/10 hover:bg-red-500/40 text-white text-[11px] transition-colors cursor-pointer"
                  >
                    <Square className="w-2.5 h-2.5 fill-current" />
                    <span>{isFa ? "توقف" : "Stop"}</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Floating Edit Controls — safe-area padded & mobile-thumb ergonomic */}
      <div
        dir={isFa ? "rtl" : "ltr"}
        className="w-full px-[max(0.75rem,env(safe-area-inset-left))] sm:px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-1 flex flex-col items-center gap-2 z-30 shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mask Brush Mini Toolbar (when Mask Mode active) */}
        {isMaskMode && activeWorkflow.mode === "inpaint" && !isGenerating && (
          <div className="glass-photo-control inline-flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-full border border-white/15 bg-black/60 text-white">
            <button
              type="button"
              onClick={() => setIsEraser(false)}
              className={`p-1.5 rounded-full cursor-pointer transition-colors ${
                !isEraser ? "bg-white text-black" : "text-white/80 hover:bg-white/15"
              }`}
              title={isFa ? "قلم ماسک" : "Brush"}
            >
              <Paintbrush className="w-3.5 h-3.5" strokeWidth={1.7} />
            </button>
            <button
              type="button"
              onClick={() => setIsEraser(true)}
              className={`p-1.5 rounded-full cursor-pointer transition-colors ${
                isEraser ? "bg-white text-black" : "text-white/80 hover:bg-white/15"
              }`}
              title={isFa ? "پاک‌کن" : "Eraser"}
            >
              <Eraser className="w-3.5 h-3.5" strokeWidth={1.7} />
            </button>
            <button
              type="button"
              onClick={handleUndoMask}
              className="p-1.5 rounded-full text-white/80 hover:bg-white/15 cursor-pointer"
              title={isFa ? "بازگشت" : "Undo"}
            >
              <Undo2 className="w-3.5 h-3.5" strokeWidth={1.7} />
            </button>
            <button
              type="button"
              onClick={handleClearMask}
              className="p-1.5 rounded-full text-white/80 hover:bg-white/15 cursor-pointer"
              title={isFa ? "پاک کردن کل ماسک" : "Clear mask"}
            >
              <Trash2 className="w-3.5 h-3.5" strokeWidth={1.7} />
            </button>
            <span className="h-4 w-px bg-white/15" />
            <div className="flex items-center gap-1.5 text-[11px] font-mono text-white/80">
              <input
                type="range"
                min={10}
                max={96}
                value={brushSize}
                onChange={(e) => setBrushSize(Number(e.target.value))}
                className="w-20 accent-sky-400"
              />
              <span>{brushSize}</span>
            </div>
          </div>
        )}

        {/* Popover for "پیشرفته / بیشتر" (scrollable on short phones + no iOS zoom — fixes B10!) */}
        {isMoreOpen && (
          <div className="w-full max-w-[760px] max-h-[40dvh] overflow-y-auto custom-scrollbar rounded-2xl border border-white/15 bg-black/82 backdrop-blur-xl p-3.5 text-white space-y-3 shadow-2xl animate-fadeIn">
            <div className="space-y-1">
              <label className="block text-[12px] text-white/70">
                {isFa ? "پرامپت منفی (اختیاری)" : "Negative Prompt (optional)"}
              </label>
              <textarea
                dir="ltr"
                rows={2}
                value={negativePrompt}
                onChange={(e) => setNegativePrompt(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg bg-white/10 border border-white/15 focus:border-[var(--accent)] outline-none font-mono text-[16px] sm:text-[11.5px] text-white resize-y"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11.5px]">
              <label className="space-y-1">
                <span className="text-white/65">Denoise</span>
                <input
                  type="number"
                  step={0.05}
                  min={0.05}
                  max={1.0}
                  value={denoise}
                  onChange={(e) => setDenoise(Number(e.target.value))}
                  className="w-full px-2 py-1 rounded-lg bg-white/10 border border-white/15 text-white font-mono outline-none"
                />
              </label>
              <label className="space-y-1">
                <span className="text-white/65">Steps</span>
                <input
                  type="number"
                  min={1}
                  max={80}
                  value={steps}
                  onChange={(e) => setSteps(Number(e.target.value))}
                  className="w-full px-2 py-1 rounded-lg bg-white/10 border border-white/15 text-white font-mono outline-none"
                />
              </label>
              <label className="space-y-1">
                <span className="text-white/65">CFG</span>
                <input
                  type="number"
                  step={0.5}
                  min={1}
                  max={15}
                  value={cfg}
                  onChange={(e) => setCfg(Number(e.target.value))}
                  className="w-full px-2 py-1 rounded-lg bg-white/10 border border-white/15 text-white font-mono outline-none"
                />
              </label>
              {activeWorkflow.mode === "upscale" && (
                <label className="space-y-1">
                  <span className="text-white/65">{isFa ? "مقیاس (×)" : "Scale (×)"}</span>
                  <input
                    type="number"
                    step={0.25}
                    min={1}
                    max={4}
                    value={upscaleBy}
                    onChange={(e) => setUpscaleBy(Number(e.target.value))}
                    className="w-full px-2 py-1 rounded-lg bg-white/10 border border-white/15 text-white font-mono outline-none"
                  />
                </label>
              )}
            </div>

            {activeWorkflow.mode === "upscale" && (
              <div className="space-y-1">
                <label className="block text-[11.5px] text-white/70">Upscaler</label>
                <select
                  value={upscaleModel}
                  onChange={(e) => setUpscaleModel(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-white/10 border border-white/15 text-white font-mono text-[11.5px] outline-none"
                >
                  {AVAILABLE_UPSCALERS.map((u) => (
                    <option key={u} value={u} className="bg-neutral-900 text-white">
                      {u}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}

        {/* Inline Error */}
        {errorMsg && (
          <div className="w-full max-w-[680px] px-3 py-1.5 rounded-xl bg-red-500/20 border border-red-400/40 text-red-200 text-[12px] flex items-center gap-2">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{errorMsg}</span>
          </div>
        )}

        {/* Main Compact Action Dock (larger max-width on desktop, horizontal scroll on narrow mobile) */}
        <div className="w-full max-w-[760px] glass-photo-control rounded-2xl border border-white/15 bg-black/60 backdrop-blur-xl p-2 flex flex-col gap-2">
          {/* Top Row: Model Toggle + Workflow + Mask + More */}
          <div className="flex items-center justify-between gap-1.5 overflow-x-auto no-scrollbar">
            <div className="flex items-center gap-1.5 shrink-0">
              <div className="inline-flex rounded-full bg-white/10 p-0.5">
                <button
                  type="button"
                  onClick={() => handleSelectFamily("pony")}
                  className={`px-2.5 py-1 rounded-full text-[11.5px] font-medium transition-colors cursor-pointer ${
                    family === "pony" ? "bg-white text-black" : "text-white/75 hover:text-white"
                  }`}
                >
                  Pony
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectFamily("biglust")}
                  className={`px-2.5 py-1 rounded-full text-[11.5px] font-medium transition-colors cursor-pointer ${
                    family === "biglust" ? "bg-white text-black" : "text-white/75 hover:text-white"
                  }`}
                >
                  BigLust
                </button>
              </div>

              {editWorkflows.map((wf) => {
                const selected = wf.id === activeWorkflow.id;
                return (
                  <button
                    key={wf.id}
                    type="button"
                    onClick={() => {
                      setWorkflowId(wf.id);
                      if (wf.mode !== "inpaint") setIsMaskMode(false);
                      setErrorMsg(null);
                    }}
                    className={`px-2.5 py-1 rounded-full text-[11.5px] border transition-colors cursor-pointer ${
                      selected
                        ? "border-sky-400 bg-sky-500/25 text-white"
                        : "border-white/15 bg-white/5 text-white/70 hover:text-white"
                    }`}
                  >
                    {wf.mode === "inpaint"
                      ? isFa
                        ? `ماسک (${wf.numberLabel})`
                        : `Mask (${wf.numberLabel})`
                      : isFa
                        ? `کیفیت ۲× (${wf.numberLabel})`
                        : `Upscale (${wf.numberLabel})`}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1">
              {activeWorkflow.mode === "inpaint" && (
                <button
                  type="button"
                  onClick={() => setIsMaskMode((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11.5px] border transition-colors cursor-pointer ${
                    isMaskMode
                      ? "border-pink-400 bg-pink-500/30 text-white"
                      : "border-white/15 bg-white/10 text-white/80 hover:text-white"
                  }`}
                >
                  <Paintbrush className="w-3.5 h-3.5" strokeWidth={1.6} />
                  <span>{isFa ? "کشیدن ماسک" : "Mask"}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsMoreOpen((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11.5px] border transition-colors cursor-pointer ${
                  isMoreOpen
                    ? "border-sky-400 bg-sky-500/25 text-white"
                    : "border-white/15 bg-white/10 text-white/80 hover:text-white"
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" strokeWidth={1.6} />
                <span>{isFa ? "پیشرفته" : "More"}</span>
              </button>
            </div>
          </div>

          {/* Prompt Row: Enter submits IN PLACE without closing preview */}
          <div className="flex items-center gap-2">
            <input
              ref={promptInputRef}
              type="text"
              dir="auto"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={handlePromptKeyDown}
              disabled={isGenerating}
              placeholder={
                activeWorkflow.mode === "inpaint"
                  ? isFa
                    ? "توضیح اصلاح داخل ماسک... (Enter = انجام ادیت)"
                    : "Describe edit inside mask... (Enter to apply)"
                  : isFa
                    ? "اختیاری: توضیح سبک/جزئیات... (Enter = اجرا)"
                    : "Optional style/detail hints... (Enter to run)"
              }
              className="flex-1 min-w-0 min-h-[42px] sm:min-h-[38px] px-3 py-2 rounded-xl bg-white/10 border border-white/15 focus:border-sky-400 outline-none text-[16px] sm:text-[13px] text-white placeholder:text-white/45 disabled:opacity-50"
            />

            <button
              type="button"
              onClick={isGenerating ? handleStopGeneration : handleExecuteEdit}
              className={`min-h-[42px] sm:min-h-[38px] px-3.5 py-2 rounded-xl text-[13px] sm:text-[12.5px] font-medium inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer ${
                isGenerating
                  ? "bg-red-500/30 border border-red-400/50 text-red-100 hover:bg-red-500/40"
                  : "bg-white text-black hover:bg-white/90"
              }`}
            >
              {isGenerating ? (
                <>
                  <Square className="w-3 h-3 fill-current" />
                  <span>{isFa ? "توقف" : "Stop"}</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" strokeWidth={1.8} />
                  <span>{isFa ? "انجام ادیت" : "Apply"}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modalContent, document.body) : modalContent;
};
