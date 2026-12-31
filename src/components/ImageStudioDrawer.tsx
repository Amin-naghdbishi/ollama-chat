import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  X,
  Sparkles,
  Loader2,
  SlidersHorizontal,
  Upload,
  Eraser,
  Paintbrush,
  Undo2,
  Trash2,
  Download,
  Maximize2,
  Minimize2,
  Square,
  AlertCircle,
  ChevronDown,
  ArrowUpRight,
} from "lucide-react";
import { AppSettings, ChatMessage } from "../types";
import { Storage } from "../lib/storage";
import { ComfyApi } from "../services/comfyApi";
import { synthesizeImagePrompt } from "../services/imagePromptService";
import { LiquidMorphCanvas } from "./LiquidMorphCanvas";
import { ImageViewerModal, downloadImageReliable } from "./ImageViewerModal";
import {
  AVAILABLE_UPSCALERS,
  WorkflowFamily,
  findCheckpointForFamily,
  getWorkflowsForFamily,
  getWorkflowFamilyForCheckpoint,
} from "../services/workflowRegistry";

export type StudioMode = "closed" | "half" | "full";

interface ImageStudioDrawerProps {
  mode: StudioMode;
  onSetMode: (mode: StudioMode) => void;
  onClose: () => void;
  settings: AppSettings;
  imageModels: string[];
  selectedImageModel: string | null;
  chatModel: string | null;
  conversationHistory: ChatMessage[];
  lastGeneratedImageUrl?: string | null;
}

const SAMPLERS = ["euler_ancestral", "dpmpp_2m_sde", "dpmpp_2m", "euler", "deis"];
const SCHEDULERS = ["normal", "karras", "sgm_uniform", "simple"];

export const ImageStudioDrawer: React.FC<ImageStudioDrawerProps> = ({
  mode,
  onSetMode,
  onClose,
  settings,
  imageModels,
  selectedImageModel,
  chatModel,
  conversationHistory,
  lastGeneratedImageUrl,
}) => {
  const isOpen = mode !== "closed";
  const isFull = mode === "full";
  const isFa = settings.language === "fa";

  const [family, setFamily] = useState<WorkflowFamily>(
    () => getWorkflowFamilyForCheckpoint(selectedImageModel) || "pony"
  );
  const workflows = useMemo(() => getWorkflowsForFamily(family), [family]);
  const [workflowId, setWorkflowId] = useState<string>(() => workflows[0].id);

  const activeWorkflow = useMemo(
    () => workflows.find((w) => w.id === workflowId) || workflows[0],
    [workflows, workflowId]
  );

  const activeCheckpoint = useMemo(
    () => findCheckpointForFamily(family, imageModels, selectedImageModel) || "",
    [family, imageModels, selectedImageModel]
  );

  // Prompts
  const [positivePrompt, setPositivePrompt] = useState("");
  const [negativePrompt, setNegativePrompt] = useState(activeWorkflow.defaults.negativePrompt);

  // Advanced settings popover
  const [isAdvancedOpen, setIsAdvancedOpen] = useState(false);
  const [width, setWidth] = useState(activeWorkflow.defaults.width);
  const [height, setHeight] = useState(activeWorkflow.defaults.height);
  const [steps, setSteps] = useState(activeWorkflow.defaults.steps);
  const [cfg, setCfg] = useState(activeWorkflow.defaults.cfg);
  const [sampler, setSampler] = useState(activeWorkflow.defaults.sampler);
  const [scheduler, setScheduler] = useState(activeWorkflow.defaults.scheduler);
  const [seed, setSeed] = useState(0);
  const [denoise, setDenoise] = useState(activeWorkflow.defaults.denoise);
  const [upscaleBy, setUpscaleBy] = useState(activeWorkflow.defaults.upscaleBy);
  const [upscaleModel, setUpscaleModel] = useState(activeWorkflow.defaults.upscaleModel);

  // Source image & stage view state (fixes B1: source canvas is never hidden behind old result)
  const [sourceImageDataUrl, setSourceImageDataUrl] = useState<string | null>(null);
  const [stageView, setStageView] = useState<"source" | "result">("result");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const sourceImgRef = useRef<HTMLImageElement>(null);

  // Mask brush canvas state
  const maskCanvasRef = useRef<HTMLCanvasElement>(null);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const maskHistoryRef = useRef<ImageData[]>([]);
  const [brushSize, setBrushSize] = useState(28);
  const [isEraser, setIsEraser] = useState(false);
  const [hasMaskStrokes, setHasMaskStrokes] = useState(false);

  // Runtime & Liquid Morph state
  const [isEnhancing, setIsEnhancing] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isMorphRevealing, setIsMorphRevealing] = useState(false);
  const [morphRevealUrl, setMorphRevealUrl] = useState<string | null>(null);
  const [progressPercent, setProgressPercent] = useState(0);
  const [progressText, setProgressText] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resultImageUrl, setResultImageUrl] = useState<string | null>(null);
  const [isViewerOpen, setIsViewerOpen] = useState(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const activeSocketRef = useRef<{ close: () => void; setPromptId: (id: string) => void } | null>(null);

  // Keep refs fresh for Escape & popstate handlers (fixes B7)
  const onCloseRef = useRef(onClose);
  const isViewerOpenRef = useRef(isViewerOpen);
  const isAdvancedOpenRef = useRef(isAdvancedOpen);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    isViewerOpenRef.current = isViewerOpen;
  }, [isViewerOpen]);
  useEffect(() => {
    isAdvancedOpenRef.current = isAdvancedOpen;
  }, [isAdvancedOpen]);

  // Mobile Back button & Escape handling (runs once per open transition)
  useEffect(() => {
    if (!isOpen) return;
    let closedByPop = false;
    let pushed = false;
    try {
      window.history.pushState({ ...(window.history.state || {}), studioOpen: true }, "");
      pushed = true;
    } catch {}

    const onPopState = () => {
      if (isViewerOpenRef.current) return;
      closedByPop = true;
      onCloseRef.current();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (isViewerOpenRef.current) return;
        if (isAdvancedOpenRef.current) {
          setIsAdvancedOpen(false);
          return;
        }
        onCloseRef.current();
      }
    };

    window.addEventListener("popstate", onPopState);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("keydown", onKeyDown);
      if (pushed && !closedByPop && window.history.state?.studioOpen) {
        try {
          window.history.back();
        } catch {}
      }
    };
  }, [isOpen]);

  // Clean up live socket on unmount
  useEffect(() => {
    return () => {
      activeSocketRef.current?.close();
      abortControllerRef.current?.abort();
    };
  }, []);

  // Load workflow defaults ONLY when activeWorkflow.id changes (fixes B5!)
  useEffect(() => {
    const wf = activeWorkflow;
    const savedProfile = activeCheckpoint ? Storage.getImageModelProfile(activeCheckpoint) : null;
    setWidth(wf.defaults.width);
    setHeight(wf.defaults.height);
    setSteps(wf.defaults.steps);
    setCfg(wf.defaults.cfg);
    setSampler(wf.defaults.sampler);
    setScheduler(wf.defaults.scheduler);
    setDenoise(wf.defaults.denoise);
    setUpscaleBy(wf.defaults.upscaleBy);
    setUpscaleModel(wf.defaults.upscaleModel);
    setNegativePrompt(
      wf.defaults.negativePrompt ||
        (wf.mode === "txt2img" ? savedProfile?.negativePrompt || "" : "")
    );
    if (wf.mode === "inpaint" || wf.mode === "upscale") {
      setStageView("source");
    } else if (resultImageUrl) {
      setStageView("result");
    }
    setErrorMsg(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeWorkflow.id]);

  // Sync mask canvas resolution to loaded image dimensions (fixes B4!)
  const syncCanvasDimensions = useCallback(() => {
    const img = sourceImgRef.current;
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

  const handleSelectFamily = (nextFamily: WorkflowFamily) => {
    setFamily(nextFamily);
    const list = getWorkflowsForFamily(nextFamily);
    setWorkflowId(list[0].id);
    setErrorMsg(null);
  };

  const loadSourceDataUrl = useCallback(
    (url: string) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        setSourceImageDataUrl(url);
        setStageView("source");
        setHasMaskStrokes(false);
        maskHistoryRef.current = [];
        setErrorMsg(null);
      };
      img.onerror = () => {
        setErrorMsg(isFa ? "خطا در بارگذاری تصویر." : "Failed to load image.");
      };
      img.src = url;
    },
    [isFa]
  );

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        loadSourceDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  // Mask Canvas Drawing
  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = maskCanvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handleMaskPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = maskCanvasRef.current;
    const ctx = canvas?.getContext("2d");
    const pt = getCanvasPoint(e);
    if (!canvas || !ctx || !pt || isGenerating || isMorphRevealing) return;

    e.preventDefault();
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
    ctx.fillStyle = "rgba(59, 130, 246, 1)";
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, scaledBrush / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    if (!isEraser) setHasMaskStrokes(true);
  };

  const handleMaskPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const canvas = maskCanvasRef.current;
    const ctx = canvas?.getContext("2d");
    const pt = getCanvasPoint(e);
    const prev = lastPointRef.current;
    if (!canvas || !ctx || !pt || !prev) return;

    e.preventDefault();
    const scaledBrush = Math.max(
      4,
      (brushSize / Math.max(1, canvas.getBoundingClientRect().width)) * canvas.width
    );

    ctx.save();
    ctx.globalCompositeOperation = isEraser ? "destination-out" : "source-over";
    ctx.strokeStyle = "rgba(59, 130, 246, 1)";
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
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let any = false;
    for (let i = 3; i < pixels.length; i += 16) {
      if (pixels[i] > 10) {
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

  const handleBuildWithLlm = async () => {
    if (isEnhancing || isGenerating) return;
    if (!chatModel) {
      setErrorMsg(isFa ? "ابتدا یک مدل چت در برنامه انتخاب کنید." : "Select a chat model first.");
      return;
    }

    const hasChat = conversationHistory.some((m) => m.content && !m.imageGeneration);
    if (!hasChat && !positivePrompt.trim()) {
      setErrorMsg(
        isFa
          ? "یا در پرامپت مثبت چیزی بنویسید یا در چت گفتگو داشته باشید."
          : "Enter a description in Positive Prompt or have a chat conversation first."
      );
      return;
    }

    setIsEnhancing(true);
    setErrorMsg(null);
    try {
      const enhanced = await synthesizeImagePrompt({
        userPrompt: positivePrompt.trim(),
        conversationHistory,
        chatModel,
        settings,
        imageModelName: activeCheckpoint,
      });
      setPositivePrompt(enhanced);
    } catch (err: any) {
      setErrorMsg(err?.message || (isFa ? "ساخت پرامپت با LLM ناموفق بود." : "Failed to build prompt."));
    } finally {
      setIsEnhancing(false);
    }
  };

  const handleStop = () => {
    abortControllerRef.current?.abort();
    activeSocketRef.current?.close();
    activeSocketRef.current = null;
    void ComfyApi.interrupt(settings.comfyUiEndpoint);
  };

  const handleGenerate = async () => {
    // Guard against Enter while LLM enhancement is running (fixes B8)
    if (isGenerating || isEnhancing || isMorphRevealing) return;
    setErrorMsg(null);
    setIsAdvancedOpen(false);

    if (activeWorkflow.mode === "txt2img" && !positivePrompt.trim()) {
      setErrorMsg(isFa ? "پرامپت مثبت را وارد کنید." : "Please enter a positive prompt.");
      return;
    }
    if ((activeWorkflow.mode === "upscale" || activeWorkflow.mode === "inpaint") && !sourceImageDataUrl) {
      setErrorMsg(isFa ? "ابتدا یک عکس آپلود یا انتخاب کنید." : "Please upload or select an image first.");
      return;
    }

    let maskDataUrl: string | null = null;
    if (activeWorkflow.mode === "inpaint") {
      if (stageView !== "source") {
        setStageView("source");
        setErrorMsg(
          isFa ? "لطفاً روی عکس منبع ماسک بکشید." : "Please paint a mask on the source image first."
        );
        return;
      }
      maskDataUrl = exportOpaqueRedMaskDataUrl();
      if (!maskDataUrl) {
        setErrorMsg(isFa ? "ابتدا ناحیهٔ موردنظر را با قلم ماسک بکشید." : "Please paint a mask area first.");
        return;
      }
    }

    setIsGenerating(true);
    setMorphRevealUrl(null);
    setIsMorphRevealing(false);
    setProgressPercent(2);
    setProgressText(isFa ? "در حال آماده‌سازی..." : "Preparing...");

    const abortController = new AbortController();
    abortControllerRef.current = abortController;

    const comfyEndpoint = settings.comfyUiEndpoint || "http://127.0.0.1:8188";
    const clientId = ComfyApi.generateClientId();
    const progressSocket = ComfyApi.openProgressSocket({
      clientId,
      endpoint: comfyEndpoint,
      totalSteps: steps,
      onProgress: (p) => {
        const pct = typeof p.percent === "number" ? p.percent : Math.round((p.step / Math.max(1, p.totalSteps)) * 100);
        setProgressPercent(Math.max(2, Math.min(99, pct)));
        setProgressText(`${p.step} / ${p.totalSteps}`);
      },
    });
    activeSocketRef.current = progressSocket;

    try {
      let sourceImageFilename: string | undefined;
      let maskImageFilename: string | undefined;

      if (sourceImageDataUrl && (activeWorkflow.mode === "upscale" || activeWorkflow.mode === "inpaint")) {
        setProgressText(isFa ? "آپلود عکس..." : "Uploading image...");
        const uploaded = await ComfyApi.uploadImage({
          imageDataUrl: sourceImageDataUrl,
          endpoint: comfyEndpoint,
        });
        sourceImageFilename = uploaded.name;
      }

      if (maskDataUrl) {
        setProgressText(isFa ? "آپلود ماسک..." : "Uploading mask...");
        const uploadedMask = await ComfyApi.uploadImage({
          imageDataUrl: maskDataUrl,
          endpoint: comfyEndpoint,
        });
        maskImageFilename = uploadedMask.name;
      }

      const graph = activeWorkflow.buildGraph({
        checkpoint: activeCheckpoint,
        positivePrompt: positivePrompt.trim(),
        negativePrompt: negativePrompt.trim(),
        width: Math.max(256, Math.round(width / 64) * 64),
        height: Math.max(256, Math.round(height / 64) * 64),
        steps: Math.max(1, Math.round(steps)),
        cfg: Number(cfg) || activeWorkflow.defaults.cfg,
        sampler,
        scheduler,
        seed,
        denoise: Math.max(0.05, Math.min(1.0, Number(denoise) || activeWorkflow.defaults.denoise)),
        upscaleBy: Math.max(1.0, Math.min(4.0, Number(upscaleBy) || activeWorkflow.defaults.upscaleBy)),
        upscaleModel,
        sourceImageFilename,
        maskImageFilename,
      });

      setProgressText(isFa ? "در حال تولید..." : "Generating...");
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
          const pct = typeof p.percent === "number" ? p.percent : Math.round((p.step / Math.max(1, p.totalSteps)) * 100);
          setProgressPercent(Math.max(2, Math.min(99, pct)));
          setProgressText(`${p.step} / ${p.totalSteps}`);
        },
      });

      setResultImageUrl(result.imageUrl);
      setStageView("result");
      setProgressPercent(100);
      setProgressText("100%");
      // Trigger smooth Liquid Morph reveal from dark gray / source -> generated image
      setMorphRevealUrl(result.imageUrl);
      setIsMorphRevealing(true);
    } catch (err: any) {
      if (err?.name !== "AbortError") {
        setErrorMsg(err?.message || (isFa ? "خطا در اجرای ورکفلو." : "Workflow execution failed."));
      }
      progressSocket.close();
      setIsGenerating(false);
    } finally {
      activeSocketRef.current = null;
      abortControllerRef.current = null;
    }
  };

  const handleMorphRevealComplete = useCallback(() => {
    setIsMorphRevealing(false);
    setIsGenerating(false);
    setMorphRevealUrl(null);
  }, []);

  const handlePromptKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleGenerate();
    }
  };

  if (!isOpen) return null;

  const isBusy = isGenerating || isMorphRevealing;
  const stageAspect = width / Math.max(1, height);
  const showSourceCanvas =
    (activeWorkflow.mode === "inpaint" || activeWorkflow.mode === "upscale") &&
    stageView === "source" &&
    Boolean(sourceImageDataUrl);

  return (
    <>
      {/* Backdrop on mobile/tablet OR half overlay */}
      <div
        className={`fixed inset-0 z-40 bg-black/45 animate-fadeIn ${
          isFull ? "hidden" : "lg:hidden"
        }`}
        onClick={onClose}
      />

      <aside
        dir="ltr"
        aria-label={isFa ? "استودیو تصویر" : "Image Studio"}
        className={
          isFull
            ? "fixed inset-0 z-50 w-full h-[100dvh] bg-[var(--canvas)] text-[var(--text)] flex flex-col overflow-hidden animate-fadeIn"
            : "fixed lg:relative inset-y-0 right-0 z-50 lg:z-20 w-[min(100vw,480px)] lg:w-[50vw] lg:max-w-[780px] h-[100dvh] lg:h-full bg-[var(--canvas)] border-s border-[var(--border)] text-[var(--text)] shadow-2xl lg:shadow-none flex flex-col overflow-hidden animate-fadeIn"
        }
      >
        {/* Ultra-minimal Window Bar: Expand/Half + Close */}
        <div className="min-h-[44px] pt-[env(safe-area-inset-top)] px-4 flex items-center justify-between gap-2 border-b border-[var(--border-subtle-token)] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2 h-2 rounded-full bg-[var(--accent)] shrink-0" />
            <span className="text-[13px] font-medium text-[var(--text-2)] truncate">
              {isFa ? "استودیو تصویر" : "Image Studio"}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onSetMode(isFull ? "half" : "full")}
              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[var(--text-3)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
              title={isFull ? (isFa ? "نصف صفحه" : "Half screen") : (isFa ? "تمام صفحه" : "Full screen")}
              aria-label={isFull ? "Half screen" : "Full screen"}
            >
              {isFull ? <Minimize2 className="w-4 h-4" strokeWidth={1.7} /> : <Maximize2 className="w-4 h-4" strokeWidth={1.7} />}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[var(--text-3)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
              title={isFa ? "بستن" : "Close"}
              aria-label="Close"
            >
              <X className="w-4 h-4" strokeWidth={1.8} />
            </button>
          </div>
        </div>

        {/* Main Studio Body: Matches Reference Mockups (2-col on full/lg, centered stack on mobile/half) */}
        <div
          className={`flex-1 min-h-0 overflow-y-auto custom-scrollbar px-4 sm:px-6 py-4 sm:py-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] ${
            isFull ? "flex items-center justify-center" : ""
          }`}
        >
          <div
            className={`w-full mx-auto flex flex-col gap-5 ${
              isFull
                ? "max-w-[1260px] h-full lg:grid lg:grid-cols-[minmax(320px,440px)_minmax(0,1fr)] lg:gap-8 lg:items-center"
                : "max-w-[540px]"
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileSelected}
              className="hidden"
            />

            {/* IMAGE / LIQUID MORPH / MASK STAGE */}
            <div className={`flex flex-col items-center justify-center min-w-0 ${isFull ? "h-full" : ""}`}>
              <div
                className={`relative w-full overflow-hidden rounded-2xl border border-[var(--border)] bg-[#24262b] flex items-center justify-center shadow-lg ${
                  isFull ? "max-h-[82vh] h-full lg:min-h-[480px]" : "max-h-[48vh] min-h-[260px]"
                }`}
                style={{
                  aspectRatio:
                    !showSourceCanvas && !resultImageUrl && !isFull
                      ? `${Math.min(1.5, Math.max(0.65, stageAspect))}`
                      : undefined,
                }}
              >
                {/* Live WebGL2 Liquid Morph (starts dark gray #24262b -> morphs into crisp result!) */}
                {isBusy ? (
                  <>
                    <LiquidMorphCanvas
                      startColor="#24262b"
                      sourceUrl={
                        activeWorkflow.mode === "inpaint" || activeWorkflow.mode === "upscale"
                          ? sourceImageDataUrl
                          : null
                      }
                      revealUrl={morphRevealUrl}
                      aspectRatio={stageAspect}
                      glass={1.0}
                      onRevealComplete={handleMorphRevealComplete}
                      className="absolute inset-0 w-full h-full"
                    />
                    {!isMorphRevealing && (
                      <div className="relative z-10 px-4 py-2 rounded-full bg-black/50 border border-white/15 backdrop-blur-md flex items-center gap-2.5 text-white shadow-xl">
                        <span className="font-mono text-[14px] font-semibold tabular-nums">
                          {progressPercent}%
                        </span>
                        <span className="h-3.5 w-px bg-white/20" />
                        <span className="font-mono text-[12px] text-white/80">{progressText}</span>
                      </div>
                    )}
                  </>
                ) : showSourceCanvas && sourceImageDataUrl ? (
                  <div className="relative inline-flex max-w-full max-h-full select-none">
                    <img
                      ref={sourceImgRef}
                      src={sourceImageDataUrl}
                      alt="Source"
                      onLoad={syncCanvasDimensions}
                      className={`${
                        isFull ? "max-h-[78vh]" : "max-h-[46vh]"
                      } w-auto max-w-full object-contain block pointer-events-none`}
                    />
                    {activeWorkflow.mode === "inpaint" && (
                      <canvas
                        ref={maskCanvasRef}
                        onPointerDown={handleMaskPointerDown}
                        onPointerMove={handleMaskPointerMove}
                        onPointerUp={handleMaskPointerUp}
                        onPointerCancel={handleMaskPointerUp}
                        className="absolute inset-0 w-full h-full opacity-55 cursor-crosshair"
                        style={{ touchAction: "none" }}
                      />
                    )}
                  </div>
                ) : resultImageUrl ? (
                  <img
                    src={resultImageUrl}
                    alt="Generated output"
                    onClick={() => setIsViewerOpen(true)}
                    className={`${
                      isFull ? "max-h-[80vh]" : "max-h-[46vh]"
                    } max-w-full object-contain block cursor-pointer hover:opacity-95 transition-opacity`}
                  />
                ) : (activeWorkflow.mode === "inpaint" || activeWorkflow.mode === "upscale") ? (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full h-full min-h-[260px] flex flex-col items-center justify-center gap-2.5 text-[var(--text-3)] hover:text-[var(--text)] transition-colors cursor-pointer px-6 text-center"
                  >
                    <Upload className="w-6 h-6 opacity-70" strokeWidth={1.5} />
                    <span className="text-[13px]">
                      {isFa
                        ? "برای انتخاب عکس کلیک کنید"
                        : "Click to upload an image"}
                    </span>
                  </button>
                ) : (
                  <div className="flex flex-col items-center justify-center gap-2 text-white/40 px-6 text-center">
                    <Sparkles className="w-6 h-6 opacity-60" strokeWidth={1.4} />
                    <span className="text-[12.5px]">
                      {isFa ? "آماده ساخت تصویر" : "Ready to generate"}
                    </span>
                  </div>
                )}

                {/* Floating Source/Result switch & actions when image exists */}
                {!isBusy && (resultImageUrl || sourceImageDataUrl) && (
                  <div className="absolute top-2.5 inset-x-2.5 flex items-center justify-between gap-2 pointer-events-none">
                    <div className="flex items-center gap-1 pointer-events-auto">
                      {sourceImageDataUrl && resultImageUrl && (
                        <div className="inline-flex p-0.5 rounded-full bg-black/55 border border-white/15 backdrop-blur-md text-[11px]">
                          <button
                            type="button"
                            onClick={() => setStageView("source")}
                            className={`px-2.5 py-1 rounded-full cursor-pointer transition-colors ${
                              stageView === "source" ? "bg-[var(--accent)] text-[var(--accent-ink)]" : "text-white/75"
                            }`}
                          >
                            {isFa ? "منبع" : "Source"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setStageView("result")}
                            className={`px-2.5 py-1 rounded-full cursor-pointer transition-colors ${
                              stageView === "result" ? "bg-[var(--accent)] text-[var(--accent-ink)]" : "text-white/75"
                            }`}
                          >
                            {isFa ? "خروجی" : "Result"}
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1 pointer-events-auto">
                      {(activeWorkflow.mode === "inpaint" || activeWorkflow.mode === "upscale") && (
                        <>
                          {lastGeneratedImageUrl && (
                            <button
                              type="button"
                              onClick={() => loadSourceDataUrl(lastGeneratedImageUrl)}
                              className="px-2.5 py-1 rounded-full bg-black/55 border border-white/15 backdrop-blur-md text-[11px] text-white/85 hover:text-white cursor-pointer"
                            >
                              {isFa ? "آخرین عکس" : "Latest"}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="p-1.5 rounded-full bg-black/55 border border-white/15 backdrop-blur-md text-white/85 hover:text-white cursor-pointer"
                            title={isFa ? "آپلود عکس جدید" : "Upload new image"}
                          >
                            <Upload className="w-3.5 h-3.5" strokeWidth={1.6} />
                          </button>
                        </>
                      )}

                      {resultImageUrl && stageView === "result" && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              loadSourceDataUrl(resultImageUrl);
                              const up = workflows.find((w) => w.mode === "upscale");
                              if (up) setWorkflowId(up.id);
                            }}
                            className="p-1.5 rounded-full bg-black/55 border border-white/15 backdrop-blur-md text-white/85 hover:text-white cursor-pointer"
                            title={isFa ? "ارسال به Upscale" : "Send to Upscale"}
                          >
                            <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={1.7} />
                          </button>
                          <button
                            type="button"
                            onClick={() => void downloadImageReliable(resultImageUrl, `${activeWorkflow.id}-${Date.now()}.png`)}
                            className="p-1.5 rounded-full bg-black/55 border border-white/15 backdrop-blur-md text-white/85 hover:text-white cursor-pointer"
                            title={isFa ? "دانلود" : "Download"}
                          >
                            <Download className="w-3.5 h-3.5" strokeWidth={1.7} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* CONTROLS COLUMN (Exact layout of both reference designs, gray + blue theme tokens!) */}
            <div className="flex flex-col gap-4 min-w-0">
              {/* Row 1: Mask Tools + Blue Slider + Model Dropdown Pill */}
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleUndoMask}
                    disabled={activeWorkflow.mode !== "inpaint"}
                    className="w-9 h-9 rounded-lg border border-[var(--border)] bg-[var(--surface)]/70 flex items-center justify-center text-[var(--text-2)] hover:text-[var(--text)] disabled:opacity-35 transition-colors cursor-pointer"
                    title={isFa ? "بازگشت" : "Undo"}
                  >
                    <Undo2 className="w-4 h-4" strokeWidth={1.6} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsEraser(false)}
                    disabled={activeWorkflow.mode !== "inpaint"}
                    className={`w-9 h-9 rounded-lg border flex items-center justify-center transition-colors cursor-pointer disabled:opacity-35 ${
                      activeWorkflow.mode === "inpaint" && !isEraser
                        ? "border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]"
                        : "border-[var(--border)] bg-[var(--surface)]/70 text-[var(--text-2)] hover:text-[var(--text)]"
                    }`}
                    title={isFa ? "قلم ماسک" : "Brush"}
                  >
                    <Paintbrush className="w-4 h-4" strokeWidth={1.6} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsEraser(true)}
                    disabled={activeWorkflow.mode !== "inpaint"}
                    className={`w-9 h-9 rounded-lg border flex items-center justify-center transition-colors cursor-pointer disabled:opacity-35 ${
                      activeWorkflow.mode === "inpaint" && isEraser
                        ? "border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]"
                        : "border-[var(--border)] bg-[var(--surface)]/70 text-[var(--text-2)] hover:text-[var(--text)]"
                    }`}
                    title={isFa ? "پاک‌کن" : "Eraser"}
                  >
                    <Eraser className="w-4 h-4" strokeWidth={1.6} />
                  </button>
                  <button
                    type="button"
                    onClick={handleClearMask}
                    disabled={activeWorkflow.mode !== "inpaint" || !hasMaskStrokes}
                    className="w-9 h-9 rounded-lg border border-[var(--border)] bg-[var(--surface)]/70 flex items-center justify-center text-[var(--text-2)] hover:text-[var(--text)] disabled:opacity-35 transition-colors cursor-pointer"
                    title={isFa ? "پاک کردن ماسک" : "Clear mask"}
                  >
                    <Trash2 className="w-4 h-4" strokeWidth={1.6} />
                  </button>
                </div>

                {/* Blue Brush Slider */}
                <input
                  type="range"
                  min={8}
                  max={96}
                  value={brushSize}
                  onChange={(e) => setBrushSize(Number(e.target.value))}
                  aria-label="Brush size"
                  className="flex-1 min-w-[60px] max-w-[160px] h-1.5 accent-[var(--accent)] cursor-pointer"
                />

                {/* Model Dropdown Pill */}
                <div className="relative shrink-0">
                  <select
                    value={family}
                    onChange={(e) => handleSelectFamily(e.target.value as WorkflowFamily)}
                    aria-label="Model family"
                    className="appearance-none h-9 pl-3.5 pr-8 rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] text-[12.5px] font-medium outline-none focus:border-[var(--accent)] cursor-pointer"
                  >
                    <option value="pony">Pony V6 XL</option>
                    <option value="biglust">BigLust v1.6</option>
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-[var(--text-3)] pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                </div>
              </div>

              {/* Row 2: Positive Prompt Rounded Card with Theme-Blue Side Bar */}
              <div className="relative rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 focus-within:border-[var(--accent)] transition-colors">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-[12px] font-medium text-[var(--text-3)]">
                    Positive Prompt
                  </span>
                  <button
                    type="button"
                    disabled={isEnhancing || isBusy}
                    onClick={handleBuildWithLlm}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium text-[var(--accent)] hover:bg-[var(--accent)]/12 disabled:opacity-45 transition-colors cursor-pointer"
                    title={isFa ? "ساخت پرامپت انگلیسی با مدل چت" : "Build prompt with local LLM"}
                  >
                    {isEnhancing ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Sparkles className="w-3 h-3" strokeWidth={1.8} />
                    )}
                    <span>{isFa ? "LLM" : "LLM"}</span>
                  </button>
                </div>
                <div className="flex items-stretch gap-3">
                  <textarea
                    dir="auto"
                    rows={3}
                    enterKeyHint="send"
                    value={positivePrompt}
                    onChange={(e) => setPositivePrompt(e.target.value)}
                    onKeyDown={handlePromptKeyDown}
                    placeholder={
                      isFa
                        ? "توضیح عکس (فارسی یا انگلیسی)... Enter = ساخت"
                        : "Describe your image... Press Enter to generate"
                    }
                    className="flex-1 min-w-0 bg-transparent outline-none text-[16px] sm:text-[13.5px] text-[var(--text)] placeholder:text-[var(--text-3)]/70 resize-none leading-relaxed"
                  />
                  <span className="w-[2px] rounded-full bg-[var(--accent)] opacity-85 shrink-0" />
                </div>
              </div>

              {/* Row 3: Negative Prompt Rounded Card with Theme-Blue Side Bar */}
              <div className="relative rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 focus-within:border-[var(--accent)] transition-colors">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-[12px] font-medium text-[var(--text-3)]">
                    Negative Prompt
                  </span>
                </div>
                <div className="flex items-stretch gap-3">
                  <textarea
                    dir="ltr"
                    rows={2}
                    value={negativePrompt}
                    onChange={(e) => setNegativePrompt(e.target.value)}
                    placeholder="Optional negative prompt..."
                    className="flex-1 min-w-0 bg-transparent outline-none text-[16px] sm:text-[12.5px] text-[var(--text-2)] placeholder:text-[var(--text-3)]/60 resize-none leading-relaxed"
                  />
                  <span className="w-[2px] rounded-full bg-[var(--accent)] opacity-60 shrink-0" />
                </div>
              </div>

              {/* Row 4: Sleek Workflow Pills Strip + Advanced Toggle */}
              <div className="flex items-center gap-2">
                <div className="flex-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
                  {workflows.map((wf) => {
                    const selected = wf.id === activeWorkflow.id;
                    const shortLabel =
                      wf.mode === "inpaint"
                        ? isFa ? "ماسک" : "Mask"
                        : wf.mode === "upscale"
                          ? isFa ? "آپ‌اسکیل" : "Upscale"
                          : wf.numberLabel === "01"
                            ? isFa ? "ساده" : "Simple"
                            : wf.numberLabel === "02"
                              ? family === "pony" ? (isFa ? "کیفیت" : "Hires") : (isFa ? "حرفه‌ای" : "Pro")
                              : isFa ? "حرفه‌ای" : "Pro";
                    return (
                      <button
                        key={wf.id}
                        type="button"
                        onClick={() => setWorkflowId(wf.id)}
                        title={isFa ? wf.titleFa : wf.titleEn}
                        className={`px-3.5 py-1.5 rounded-full text-[12px] font-medium border whitespace-nowrap transition-all cursor-pointer shrink-0 ${
                          selected
                            ? "border-[var(--accent)] bg-[var(--accent)]/18 text-[var(--text)] shadow-[0_0_0_1px_var(--accent)]"
                            : "border-[var(--border)] bg-[var(--surface)]/60 text-[var(--text-2)] hover:text-[var(--text)]"
                        }`}
                      >
                        {shortLabel}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => setIsAdvancedOpen((v) => !v)}
                  className={`p-2 rounded-full border transition-colors cursor-pointer shrink-0 ${
                    isAdvancedOpen
                      ? "border-[var(--accent)] bg-[var(--accent)]/18 text-[var(--accent)]"
                      : "border-[var(--border)] bg-[var(--surface)]/70 text-[var(--text-2)] hover:text-[var(--text)]"
                  }`}
                  title={isFa ? "تنظیمات پیشرفته" : "Advanced Settings"}
                  aria-label="Advanced settings"
                >
                  <SlidersHorizontal className="w-4 h-4" strokeWidth={1.6} />
                </button>
              </div>

              {/* Collapsible Advanced Settings */}
              {isAdvancedOpen && (
                <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5 grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-[12px] animate-fadeIn">
                  {activeWorkflow.mode === "txt2img" && (
                    <>
                      <label className="space-y-1">
                        <span className="text-[var(--text-3)]">{isFa ? "عرض" : "Width"}</span>
                        <input
                          type="number"
                          step={64}
                          min={256}
                          max={2048}
                          value={width}
                          onChange={(e) => setWidth(Number(e.target.value))}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--canvas)] border border-[var(--border)] text-[var(--text)] font-mono text-[16px] sm:text-[12px] outline-none"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[var(--text-3)]">{isFa ? "ارتفاع" : "Height"}</span>
                        <input
                          type="number"
                          step={64}
                          min={256}
                          max={2048}
                          value={height}
                          onChange={(e) => setHeight(Number(e.target.value))}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--canvas)] border border-[var(--border)] text-[var(--text)] font-mono text-[16px] sm:text-[12px] outline-none"
                        />
                      </label>
                    </>
                  )}
                  {activeWorkflow.mode === "upscale" && (
                    <>
                      <label className="space-y-1">
                        <span className="text-[var(--text-3)]">{isFa ? "بزرگ‌نمایی (×)" : "Scale (×)"}</span>
                        <input
                          type="number"
                          step={0.25}
                          min={1}
                          max={4}
                          value={upscaleBy}
                          onChange={(e) => setUpscaleBy(Number(e.target.value))}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--canvas)] border border-[var(--border)] text-[var(--text)] font-mono text-[16px] sm:text-[12px] outline-none"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[var(--text-3)]">Upscaler</span>
                        <select
                          value={upscaleModel}
                          onChange={(e) => setUpscaleModel(e.target.value)}
                          className="w-full px-2 py-1.5 rounded-lg bg-[var(--canvas)] border border-[var(--border)] text-[var(--text)] font-mono text-[14px] sm:text-[11px] outline-none"
                        >
                          {AVAILABLE_UPSCALERS.map((u) => (
                            <option key={u} value={u}>{u}</option>
                          ))}
                        </select>
                      </label>
                    </>
                  )}
                  <label className="space-y-1">
                    <span className="text-[var(--text-3)]">Steps</span>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={steps}
                      onChange={(e) => setSteps(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--canvas)] border border-[var(--border)] text-[var(--text)] font-mono text-[16px] sm:text-[12px] outline-none"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[var(--text-3)]">CFG</span>
                    <input
                      type="number"
                      step={0.5}
                      min={1}
                      max={20}
                      value={cfg}
                      onChange={(e) => setCfg(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--canvas)] border border-[var(--border)] text-[var(--text)] font-mono text-[16px] sm:text-[12px] outline-none"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[var(--text-3)]">Denoise</span>
                    <input
                      type="number"
                      step={0.05}
                      min={0.05}
                      max={1.0}
                      value={denoise}
                      onChange={(e) => setDenoise(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--canvas)] border border-[var(--border)] text-[var(--text)] font-mono text-[16px] sm:text-[12px] outline-none"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[var(--text-3)]">Seed</span>
                    <input
                      type="number"
                      min={0}
                      value={seed}
                      onChange={(e) => setSeed(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--canvas)] border border-[var(--border)] text-[var(--text)] font-mono text-[16px] sm:text-[12px] outline-none"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[var(--text-3)]">Sampler</span>
                    <select
                      value={sampler}
                      onChange={(e) => setSampler(e.target.value)}
                      className="w-full px-2 py-1.5 rounded-lg bg-[var(--canvas)] border border-[var(--border)] text-[var(--text)] font-mono text-[14px] sm:text-[11px] outline-none"
                    >
                      {SAMPLERS.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[var(--text-3)]">Scheduler</span>
                    <select
                      value={scheduler}
                      onChange={(e) => setScheduler(e.target.value)}
                      className="w-full px-2 py-1.5 rounded-lg bg-[var(--canvas)] border border-[var(--border)] text-[var(--text)] font-mono text-[14px] sm:text-[11px] outline-none"
                    >
                      {SCHEDULERS.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </label>
                </div>
              )}

              {errorMsg && (
                <div className="px-3 py-2 rounded-xl bg-red-500/12 border border-red-500/35 text-red-400 text-[12px] flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="break-words min-w-0">{errorMsg}</span>
                </div>
              )}

              {/* Row 5: Prominent Rounded-Full Theme-Blue Generate CTA */}
              {isBusy ? (
                <button
                  type="button"
                  onClick={handleStop}
                  className="mx-auto w-full max-w-[260px] min-h-[48px] rounded-full text-[14px] font-semibold bg-red-500/18 border border-red-500/45 text-red-400 hover:bg-red-500/28 flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>{isFa ? "توقف" : "Stop"}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleGenerate}
                  className="mx-auto w-full max-w-[260px] min-h-[48px] rounded-full text-[14.5px] font-semibold bg-[var(--accent)] text-[var(--accent-ink)] hover:opacity-90 shadow-lg flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer"
                >
                  <span>
                    {activeWorkflow.mode === "upscale"
                      ? isFa ? "افزایش کیفیت" : "Upscale"
                      : activeWorkflow.mode === "inpaint"
                        ? isFa ? "اعمال ماسک" : "Repair"
                        : isFa ? "ساخت عکس" : "Generate"}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      </aside>

      {/* Full ImageViewerModal integration (replaces bare lightbox — fixes B9!) */}
      {isViewerOpen && resultImageUrl && (
        <ImageViewerModal
          imageUrl={resultImageUrl}
          rootImageId={`studio-${resultImageUrl}`}
          title={activeCheckpoint}
          selectedModel={activeCheckpoint}
          onClose={() => setIsViewerOpen(false)}
          language={settings.language}
        />
      )}
    </>
  );
};
