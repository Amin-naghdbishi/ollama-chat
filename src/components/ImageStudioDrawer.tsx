import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  X,
  Sparkles,
  Loader2,
  ChevronDown,
  ChevronUp,
  Upload,
  Eraser,
  Paintbrush,
  Undo2,
  Trash2,
  Download,
  Maximize2,
  ArrowUpRight,
  Square,
  AlertCircle,
} from "lucide-react";
import { AppSettings, ChatMessage } from "../types";
import { Storage } from "../lib/storage";
import { ComfyApi } from "../services/comfyApi";
import { synthesizeImagePrompt } from "../services/imagePromptService";
import {
  AVAILABLE_UPSCALERS,
  WorkflowFamily,
  findCheckpointForFamily,
  getWorkflowsForFamily,
  getWorkflowFamilyForCheckpoint,
} from "../services/workflowRegistry";

interface ImageStudioDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  settings: AppSettings;
  imageModels: string[];
  selectedImageModel: string | null;
  chatModel: string | null;
  conversationHistory: ChatMessage[];
  lastGeneratedImageUrl?: string | null;
  onOpenImageViewer?: (imageUrl: string) => void;
}

const SAMPLERS = ["euler_ancestral", "dpmpp_2m_sde", "dpmpp_2m", "euler", "deis"];
const SCHEDULERS = ["normal", "karras", "sgm_uniform", "simple"];

export const ImageStudioDrawer: React.FC<ImageStudioDrawerProps> = ({
  isOpen,
  onClose,
  settings,
  imageModels,
  selectedImageModel,
  chatModel,
  conversationHistory,
  lastGeneratedImageUrl,
  onOpenImageViewer,
}) => {
  const isFa = settings.language === "fa";

  const initialFamily: WorkflowFamily =
    getWorkflowFamilyForCheckpoint(selectedImageModel) || "pony";

  const [family, setFamily] = useState<WorkflowFamily>(initialFamily);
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

  // Advanced parameters (initialized from active workflow defaults)
  const [isAdvancedOpen, setIsAdvancedOpen] = useState(false);
  const [width, setWidth] = useState(activeWorkflow.defaults.width);
  const [height, setHeight] = useState(activeWorkflow.defaults.height);
  const [steps, setSteps] = useState(activeWorkflow.defaults.steps);
  const [cfg, setCfg] = useState(activeWorkflow.defaults.cfg);
  const [sampler, setSampler] = useState(activeWorkflow.defaults.sampler);
  const [scheduler, setScheduler] = useState(activeWorkflow.defaults.scheduler);
  const [seed, setSeed] = useState(0); // 0 = random
  const [denoise, setDenoise] = useState(activeWorkflow.defaults.denoise);
  const [upscaleBy, setUpscaleBy] = useState(activeWorkflow.defaults.upscaleBy);
  const [upscaleModel, setUpscaleModel] = useState(activeWorkflow.defaults.upscaleModel);

  // Uploaded source image & mask state (for upscale / inpaint)
  const [sourceImageDataUrl, setSourceImageDataUrl] = useState<string | null>(null);
  const [sourceDims, setSourceDims] = useState<{ w: number; h: number } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Mask brush canvas state
  const maskCanvasRef = useRef<HTMLCanvasElement>(null);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const maskHistoryRef = useRef<ImageData[]>([]);
  const [brushSize, setBrushSize] = useState(28);
  const [isEraser, setIsEraser] = useState(false);
  const [hasMaskStrokes, setHasMaskStrokes] = useState(false);

  // Runtime state
  const [isEnhancing, setIsEnhancing] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [progressPercent, setProgressPercent] = useState(0);
  const [progressText, setProgressText] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resultImageUrl, setResultImageUrl] = useState<string | null>(null);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Sync workflow when family changes
  const handleSelectFamily = (nextFamily: WorkflowFamily) => {
    setFamily(nextFamily);
    const list = getWorkflowsForFamily(nextFamily);
    setWorkflowId(list[0].id);
    setErrorMsg(null);
  };

  // Load workflow defaults cleanly whenever active workflow changes
  useEffect(() => {
    const savedProfile = activeCheckpoint ? Storage.getImageModelProfile(activeCheckpoint) : null;
    setWidth(activeWorkflow.defaults.width);
    setHeight(activeWorkflow.defaults.height);
    setSteps(activeWorkflow.defaults.steps);
    setCfg(activeWorkflow.defaults.cfg);
    setSampler(activeWorkflow.defaults.sampler);
    setScheduler(activeWorkflow.defaults.scheduler);
    setDenoise(activeWorkflow.defaults.denoise);
    setUpscaleBy(activeWorkflow.defaults.upscaleBy);
    setUpscaleModel(activeWorkflow.defaults.upscaleModel);
    // Prefer workflow's tuned negative prompt; fall back to model profile if workflow default is empty
    setNegativePrompt(
      activeWorkflow.defaults.negativePrompt ||
        (activeWorkflow.mode === "txt2img" ? savedProfile?.negativePrompt || "" : "")
    );
    setErrorMsg(null);
  }, [activeWorkflow, activeCheckpoint]);

  // Initialize mask canvas matching source image resolution
  useEffect(() => {
    if (activeWorkflow.mode !== "inpaint" || !sourceDims || !maskCanvasRef.current) return;
    const canvas = maskCanvasRef.current;
    canvas.width = sourceDims.w;
    canvas.height = sourceDims.h;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    maskHistoryRef.current = [];
    setHasMaskStrokes(false);
  }, [sourceDims, sourceImageDataUrl, activeWorkflow.mode]);

  // Close on Escape (desktop) when not actively drawing
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  const loadSourceDataUrl = useCallback((url: string) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      setSourceDims({ w: img.naturalWidth || 1024, h: img.naturalHeight || 1024 });
      setSourceImageDataUrl(url);
      setErrorMsg(null);
    };
    img.onerror = () => {
      setErrorMsg(isFa ? "خطا در بارگذاری تصویر." : "Failed to load image.");
    };
    img.src = url;
  }, [isFa]);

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

  // Mask Canvas Pointer Drawing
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
    if (!canvas || !ctx || !pt) return;

    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    // Snapshot for Undo
    try {
      const snap = ctx.getImageData(0, 0, canvas.width, canvas.height);
      maskHistoryRef.current.push(snap);
      if (maskHistoryRef.current.length > 20) maskHistoryRef.current.shift();
    } catch {
      // ignore snapshot failure on huge canvases
    }

    isDrawingRef.current = true;
    lastPointRef.current = pt;

    const scaledBrush = Math.max(
      4,
      (brushSize / Math.max(1, canvas.getBoundingClientRect().width)) * canvas.width
    );

    ctx.save();
    ctx.globalCompositeOperation = isEraser ? "destination-out" : "source-over";
    ctx.fillStyle = "rgba(255, 64, 64, 1)";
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
    ctx.strokeStyle = "rgba(255, 64, 64, 1)";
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
    // Re-check if any painted pixels remain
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

  /**
   * Exports a pure opaque RGB mask PNG (red = masked area, black = keep original)
   * to completely prevent HTML5 canvas premultiplied-alpha black halos in ComfyUI.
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
      const alpha = s[i + 3];
      if (alpha > 20) {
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

  // Build English prompt via local LLM (chat context + model's editable promptGuide, OR prompt-only!)
  const handleBuildWithLlm = async () => {
    if (isEnhancing || !chatModel) {
      if (!chatModel) {
        setErrorMsg(isFa ? "ابتدا یک مدل چت در برنامه انتخاب کنید." : "Select a chat model first.");
      }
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
    void ComfyApi.interrupt(settings.comfyUiEndpoint);
  };

  const handleGenerate = async () => {
    if (isGenerating) return;
    setErrorMsg(null);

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
      maskDataUrl = exportOpaqueRedMaskDataUrl();
      if (!maskDataUrl) {
        setErrorMsg(isFa ? "ابتدا ناحیهٔ موردنظر را با قلم ماسک بکشید." : "Please paint a mask area first.");
        return;
      }
    }

    setIsGenerating(true);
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

    try {
      let sourceImageFilename: string | undefined;
      let maskImageFilename: string | undefined;

      if (sourceImageDataUrl) {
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

      setProgressText(isFa ? "ارسال به ComfyUI..." : "Queueing in ComfyUI...");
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
      setProgressPercent(100);
      setProgressText(isFa ? "آماده شد" : "Done");
    } catch (err: any) {
      if (err?.name === "AbortError") {
        setProgressText(isFa ? "لغو شد" : "Cancelled");
      } else {
        setErrorMsg(err?.message || (isFa ? "خطا در اجرای ورکفلو." : "Workflow execution failed."));
      }
      progressSocket.close();
    } finally {
      setIsGenerating(false);
      abortControllerRef.current = null;
    }
  };

  const handlePromptKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleGenerate();
    }
  };

  const handleDownloadResult = async () => {
    if (!resultImageUrl) return;
    try {
      const res = await fetch(resultImageUrl);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${activeWorkflow.id}-${Date.now()}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      window.open(resultImageUrl, "_blank");
    }
  };

  if (!isOpen) return null;

  return (
    <>
      {/* Subtle backdrop on mobile */}
      <div
        className="fixed inset-0 z-40 bg-black/35 md:hidden animate-fadeIn"
        onClick={onClose}
      />

      <aside
        dir={isFa ? "rtl" : "ltr"}
        aria-label={isFa ? "پنل تولید تصویر" : "Image Studio"}
        className="glass-sidebar fixed md:relative inset-y-0 end-0 z-50 md:z-20 w-[min(100vw,460px)] md:w-[min(54vw,520px)] lg:w-[min(56vw,780px)] xl:w-[840px] max-w-full h-[100dvh] md:h-full bg-[var(--surface-raised)] border-s border-[var(--border)] shadow-2xl md:shadow-none flex flex-col overflow-hidden animate-fadeIn transition-[width] duration-200 ease-out"
      >
        {/* Minimal Header (safe-area aware on notched phones) */}
        <header className="min-h-[52px] pt-[env(safe-area-inset-top)] shrink-0 px-4 border-b border-[var(--border-subtle-token)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="w-4 h-4 text-[var(--accent)] shrink-0" strokeWidth={1.7} />
            <h2 className="text-[15px] sm:text-[14px] font-semibold text-[var(--text)] truncate">
              {isFa ? "تولید تصویر" : "Image Studio"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] sm:min-w-[34px] sm:min-h-[34px] flex items-center justify-center rounded-[var(--radius-control)] text-[var(--text-3)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
            aria-label={isFa ? "بستن" : "Close"}
          >
            <X className="w-4 h-4" strokeWidth={1.7} />
          </button>
        </header>

        {/* Responsive Workspace: single vertical scroll on phone, spacious 2-column on desktop (lg+) */}
        <div className="flex-1 min-h-0 flex flex-col overflow-y-auto lg:overflow-hidden lg:grid lg:grid-cols-[minmax(320px,390px)_minmax(0,1fr)] custom-scrollbar">
          {/* Controls Column */}
          <div className="min-w-0 lg:overflow-y-auto lg:custom-scrollbar p-4 space-y-4 lg:border-e lg:border-[var(--border-subtle-token)] shrink-0">
            {/* 1. Model Selector (Only Pony & BigLust) */}
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border-subtle-token)]">
              <button
                type="button"
                onClick={() => handleSelectFamily("pony")}
                className={`min-h-[40px] sm:min-h-[34px] py-1.5 px-2 rounded-[calc(var(--radius-control)-2px)] text-[13px] sm:text-[12.5px] font-medium transition-colors cursor-pointer ${
                  family === "pony"
                    ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                    : "text-[var(--text-2)] hover:text-[var(--text)]"
                }`}
              >
                Pony V6 XL (5)
              </button>
              <button
                type="button"
                onClick={() => handleSelectFamily("biglust")}
                className={`min-h-[40px] sm:min-h-[34px] py-1.5 px-2 rounded-[calc(var(--radius-control)-2px)] text-[13px] sm:text-[12.5px] font-medium transition-colors cursor-pointer ${
                  family === "biglust"
                    ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                    : "text-[var(--text-2)] hover:text-[var(--text)]"
                }`}
              >
                BigLust v1.6 (4)
              </button>
            </div>

            {/* 2. Workflow Selector */}
            <div className="space-y-1.5">
              <label className="block text-[12.5px] sm:text-[12px] font-medium text-[var(--text-2)]">
                {isFa ? "ورکفلو" : "Workflow"}
              </label>
              <div className="space-y-1.5 sm:space-y-1">
                {workflows.map((wf) => {
                  const selected = wf.id === activeWorkflow.id;
                  return (
                    <button
                      key={wf.id}
                      type="button"
                      onClick={() => setWorkflowId(wf.id)}
                      className={`w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-[var(--radius-control)] border text-start transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                        selected
                          ? "border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--text)]"
                          : "border-[var(--border-subtle-token)] bg-[var(--surface)] text-[var(--text-2)] hover:text-[var(--text)] hover:border-[var(--border)]"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-[13px] sm:text-[12.5px] font-medium truncate">
                          <span dir="ltr" className="font-mono text-[11px] opacity-70 me-1.5">
                            {wf.numberLabel}
                          </span>
                          {isFa ? wf.titleFa : wf.titleEn}
                        </div>
                      </div>
                      <span dir="ltr" className="text-[11px] text-[var(--text-3)] shrink-0 font-mono">
                        {wf.mode === "inpaint" ? "Mask" : wf.mode === "upscale" ? "Upscale" : wf.subtitleEn.split("·")[0].trim()}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 4. Positive Prompt + Build with LLM */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[12.5px] sm:text-[12px] font-medium text-[var(--text-2)]">
                  {isFa ? "پرامپت مثبت" : "Positive Prompt"}
                </label>
                <button
                  type="button"
                  disabled={isEnhancing}
                  onClick={handleBuildWithLlm}
                  className="min-h-[36px] sm:min-h-[30px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--radius-control)] text-[12px] sm:text-[11.5px] font-medium bg-[var(--surface)] border border-[var(--border)] text-[var(--accent)] hover:bg-[var(--surface-hover)] disabled:opacity-50 transition-colors cursor-pointer"
                  title={
                    isFa
                      ? "تبدیل/ساخت پرامپت انگلیسی با چت مدل لوکال (از چت یا همین متن)"
                      : "Build English prompt with your local LLM from chat context or this text"
                  }
                >
                  {isEnhancing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" strokeWidth={1.7} />
                  )}
                  <span>{isFa ? "ساخت با LLM" : "Build with LLM"}</span>
                </button>
              </div>
              <textarea
                dir="auto"
                rows={4}
                value={positivePrompt}
                onChange={(e) => setPositivePrompt(e.target.value)}
                onKeyDown={handlePromptKeyDown}
                placeholder={
                  activeWorkflow.mode === "inpaint"
                    ? isFa
                      ? "توصیف کنید داخل ناحیه ماسک چه باشد... (Enter = اجرا)"
                      : "Describe what should appear in the mask... (Enter to run)"
                    : activeWorkflow.mode === "upscale"
                      ? isFa
                        ? "اختیاری: سبک/جزئیات (Enter = اجرا)"
                        : "Optional style/detail hints (Enter to run)"
                      : isFa
                        ? "توضیح عکس (فارسی یا انگلیسی)... Enter = ساخت"
                        : "Describe the image... Enter to generate"
                }
                className="w-full px-3 py-2.5 rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border)] focus:border-[var(--accent)] outline-none text-[16px] sm:text-[13px] text-[var(--text)] resize-y leading-relaxed"
              />
            </div>

            {/* 5. Negative Prompt */}
            <div className="space-y-1.5">
              <label className="text-[12.5px] sm:text-[12px] font-medium text-[var(--text-2)]">
                {isFa ? "پرامپت منفی" : "Negative Prompt"}
              </label>
              <textarea
                dir="ltr"
                rows={2}
                value={negativePrompt}
                onChange={(e) => setNegativePrompt(e.target.value)}
                placeholder="Optional negative prompt..."
                className="w-full px-3 py-2 rounded-[var(--radius-control)] bg-[var(--surface)] border border-[var(--border-subtle-token)] focus:border-[var(--accent)] outline-none font-mono text-[16px] sm:text-[11.5px] text-[var(--text-2)] resize-y leading-relaxed"
              />
            </div>

            {/* 6. Collapsible Advanced Settings */}
            <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle-token)] bg-[var(--surface)]/50 overflow-hidden">
              <button
                type="button"
                onClick={() => setIsAdvancedOpen((v) => !v)}
                className="w-full min-h-[42px] sm:min-h-[36px] px-3 py-2 flex items-center justify-between text-[12.5px] sm:text-[12px] font-medium text-[var(--text-2)] hover:text-[var(--text)] cursor-pointer"
              >
                <span>{isFa ? "تنظیمات پیشرفته" : "Advanced Settings"}</span>
                {isAdvancedOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>

              {isAdvancedOpen && (
                <div className="px-3 pb-3 pt-2 border-t border-[var(--border-subtle-token)] grid grid-cols-2 gap-2.5 text-[12px]">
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
                          className="w-full px-2.5 py-2 sm:py-1.5 rounded-[var(--radius-control)] bg-[var(--canvas)] border border-[var(--border)] text-[var(--text)] font-mono text-[16px] sm:text-[12px]"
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
                          className="w-full px-2.5 py-2 sm:py-1.5 rounded-[var(--radius-control)] bg-[var(--canvas)] border border-[var(--border)] text-[var(--text)] font-mono text-[16px] sm:text-[12px]"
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
                          className="w-full px-2.5 py-2 sm:py-1.5 rounded-[var(--radius-control)] bg-[var(--canvas)] border border-[var(--border)] text-[var(--text)] font-mono text-[16px] sm:text-[12px]"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[var(--text-3)]">Upscaler</span>
                        <select
                          value={upscaleModel}
                          onChange={(e) => setUpscaleModel(e.target.value)}
                          className="w-full px-2 py-2 sm:py-1.5 rounded-[var(--radius-control)] bg-[var(--canvas)] border border-[var(--border)] text-[var(--text)] text-[14px] sm:text-[11px] font-mono"
                        >
                          {AVAILABLE_UPSCALERS.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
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
                      className="w-full px-2.5 py-2 sm:py-1.5 rounded-[var(--radius-control)] bg-[var(--canvas)] border border-[var(--border)] text-[var(--text)] font-mono text-[16px] sm:text-[12px]"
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
                      className="w-full px-2.5 py-2 sm:py-1.5 rounded-[var(--radius-control)] bg-[var(--canvas)] border border-[var(--border)] text-[var(--text)] font-mono text-[16px] sm:text-[12px]"
                    />
                  </label>

                  {(activeWorkflow.mode === "inpaint" || activeWorkflow.mode === "upscale" || activeWorkflow.numberLabel !== "01") && (
                    <label className="space-y-1">
                      <span className="text-[var(--text-3)]">Denoise</span>
                      <input
                        type="number"
                        step={0.02}
                        min={0.05}
                        max={1.0}
                        value={denoise}
                        onChange={(e) => setDenoise(Number(e.target.value))}
                        className="w-full px-2.5 py-2 sm:py-1.5 rounded-[var(--radius-control)] bg-[var(--canvas)] border border-[var(--border)] text-[var(--text)] font-mono text-[16px] sm:text-[12px]"
                      />
                    </label>
                  )}

                  <label className="space-y-1">
                    <span className="text-[var(--text-3)]">Seed (0 = random)</span>
                    <input
                      type="number"
                      min={0}
                      value={seed}
                      onChange={(e) => setSeed(Number(e.target.value))}
                      className="w-full px-2.5 py-2 sm:py-1.5 rounded-[var(--radius-control)] bg-[var(--canvas)] border border-[var(--border)] text-[var(--text)] font-mono text-[16px] sm:text-[12px]"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="text-[var(--text-3)]">Sampler</span>
                    <select
                      value={sampler}
                      onChange={(e) => setSampler(e.target.value)}
                      className="w-full px-2 py-2 sm:py-1.5 rounded-[var(--radius-control)] bg-[var(--canvas)] border border-[var(--border)] text-[var(--text)] font-mono text-[14px] sm:text-[11px]"
                    >
                      {SAMPLERS.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="text-[var(--text-3)]">Scheduler</span>
                    <select
                      value={scheduler}
                      onChange={(e) => setScheduler(e.target.value)}
                      className="w-full px-2 py-2 sm:py-1.5 rounded-[var(--radius-control)] bg-[var(--canvas)] border border-[var(--border)] text-[var(--text)] font-mono text-[14px] sm:text-[11px]"
                    >
                      {SCHEDULERS.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}
            </div>

            {errorMsg && (
              <div className="px-3 py-2 rounded-[var(--radius-control)] bg-red-500/10 border border-red-500/30 text-red-400 text-[12px] flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="break-words min-w-0">{errorMsg}</span>
              </div>
            )}
          </div>

          {/* Unified Stage Column: visible on BOTH mobile & desktop (single mask canvas ref, zero duplication!) */}
          <div className="flex flex-col min-w-0 p-4 gap-3 bg-[var(--surface)]/30 border-t lg:border-t-0 border-[var(--border-subtle-token)] lg:overflow-y-auto lg:custom-scrollbar">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileSelected}
              className="hidden"
            />

            <div className="flex items-center justify-between gap-2 shrink-0">
              <span className="text-[12px] font-medium text-[var(--text-2)]">
                {activeWorkflow.mode === "inpaint"
                  ? isFa
                    ? "بوم تصویر و ماسک"
                    : "Source & Mask Canvas"
                  : activeWorkflow.mode === "upscale"
                    ? isFa
                      ? "تصویر ورودی / خروجی"
                      : "Source / Upscaled Output"
                    : isFa
                      ? "پیش‌نمایش خروجی"
                      : "Output Preview"}
              </span>
              {(activeWorkflow.mode === "upscale" || activeWorkflow.mode === "inpaint") && (
                <div className="flex items-center gap-2">
                  {lastGeneratedImageUrl && (
                    <button
                      type="button"
                      onClick={() => loadSourceDataUrl(lastGeneratedImageUrl)}
                      className="text-[12px] text-[var(--accent)] hover:underline cursor-pointer"
                    >
                      {isFa ? "استفاده از آخرین عکس" : "Use latest image"}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--radius-control)] text-[12px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-hover)] cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" strokeWidth={1.6} />
                    <span>{isFa ? "آپلود عکس" : "Upload"}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Stage Surface */}
            <div className="flex-1 min-h-[300px] flex flex-col items-center justify-center rounded-[var(--radius-card)] border border-[var(--border-subtle-token)] bg-black/15 relative overflow-hidden p-3">
              {isGenerating && (
                <div className="absolute inset-0 z-20 flex flex-col items-center justify-center overflow-hidden">
                  <div className="absolute inset-0 gemini-edit-aurora" />
                  <div className="absolute inset-y-0 left-0 w-1/2 gemini-edit-sheen pointer-events-none" />
                  <div className="relative z-10 px-5 py-3.5 rounded-2xl bg-black/55 border border-white/20 backdrop-blur-md flex flex-col items-center gap-2 min-w-[180px] shadow-2xl">
                    <div className="flex items-center gap-2 text-white">
                      <Sparkles className="w-4 h-4 text-sky-300 animate-pulse" strokeWidth={1.8} />
                      <span className="font-mono text-[22px] font-semibold tabular-nums leading-none">
                        {progressPercent}%
                      </span>
                    </div>
                    <div className="w-40 h-1.5 rounded-full bg-white/15 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-sky-400 via-violet-400 to-pink-400 transition-all duration-200"
                        style={{ width: `${Math.max(4, progressPercent)}%` }}
                      />
                    </div>
                    <span className="font-mono text-[11.5px] text-white/80">{progressText}</span>
                  </div>
                </div>
              )}

              {(activeWorkflow.mode === "inpaint" || activeWorkflow.mode === "upscale") && sourceImageDataUrl && !resultImageUrl ? (
                <div className="relative max-w-full max-h-full rounded-[var(--radius-control)] overflow-hidden border border-[var(--border)] bg-black/20 select-none">
                  <img src={sourceImageDataUrl} alt="Source" className="max-h-[58vh] w-auto block pointer-events-none object-contain" />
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
                  className="max-h-[60vh] max-w-full rounded-[var(--radius-control)] object-contain shadow-lg"
                />
              ) : (activeWorkflow.mode === "inpaint" || activeWorkflow.mode === "upscale") ? (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full h-full min-h-[260px] rounded-[var(--radius-control)] border border-dashed border-[var(--border)] text-[var(--text-3)] hover:text-[var(--text)] hover:border-[var(--accent)] transition-colors flex flex-col items-center justify-center gap-2 cursor-pointer"
                >
                  <Upload className="w-6 h-6" strokeWidth={1.5} />
                  <span className="text-[13px]">
                    {isFa ? "عکس را اینجا آپلود کنید یا از آخرین عکس استفاده کنید" : "Upload an image or use the latest output"}
                  </span>
                </button>
              ) : (
                <div className="text-center space-y-1.5 text-[var(--text-3)] p-6">
                  <Sparkles className="w-7 h-7 mx-auto opacity-50" strokeWidth={1.4} />
                  <p className="text-[13px]">
                    {isFa
                      ? "پرامپت را بنویسید و Enter بزنید تا نتیجه این‌جا نمایش داده شود."
                      : "Enter a prompt and press Enter to generate here."}
                  </p>
                </div>
              )}
            </div>

            {/* Mask Brush Toolbar (desktop) */}
            {activeWorkflow.mode === "inpaint" && sourceImageDataUrl && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-1 shrink-0">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setIsEraser(false)}
                    className={`p-2 rounded-[var(--radius-control)] cursor-pointer ${
                      !isEraser
                        ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                        : "bg-[var(--surface)] text-[var(--text-2)] border border-[var(--border-subtle-token)]"
                    }`}
                    title={isFa ? "قلم ماسک" : "Brush"}
                  >
                    <Paintbrush className="w-4 h-4" strokeWidth={1.6} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsEraser(true)}
                    className={`p-2 rounded-[var(--radius-control)] cursor-pointer ${
                      isEraser
                        ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                        : "bg-[var(--surface)] text-[var(--text-2)] border border-[var(--border-subtle-token)]"
                    }`}
                    title={isFa ? "پاک‌کن" : "Eraser"}
                  >
                    <Eraser className="w-4 h-4" strokeWidth={1.6} />
                  </button>
                  <button
                    type="button"
                    onClick={handleUndoMask}
                    className="p-2 rounded-[var(--radius-control)] bg-[var(--surface)] text-[var(--text-2)] border border-[var(--border-subtle-token)] hover:text-[var(--text)] cursor-pointer"
                    title={isFa ? "بازگشت" : "Undo"}
                  >
                    <Undo2 className="w-4 h-4" strokeWidth={1.6} />
                  </button>
                  <button
                    type="button"
                    onClick={handleClearMask}
                    className="p-2 rounded-[var(--radius-control)] bg-[var(--surface)] text-[var(--text-2)] border border-[var(--border-subtle-token)] hover:text-[var(--text)] cursor-pointer"
                    title={isFa ? "پاک کردن ماسک" : "Clear mask"}
                  >
                    <Trash2 className="w-4 h-4" strokeWidth={1.6} />
                  </button>
                </div>
                <div className="flex items-center gap-2 text-[11.5px] font-mono text-[var(--text-3)]">
                  <span>{brushSize}px</span>
                  <input
                    type="range"
                    min={8}
                    max={96}
                    value={brushSize}
                    onChange={(e) => setBrushSize(Number(e.target.value))}
                    className="w-24 accent-[var(--accent)]"
                  />
                </div>
              </div>
            )}

            {/* Desktop Result Actions */}
            {resultImageUrl && !isGenerating && (
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (onOpenImageViewer) onOpenImageViewer(resultImageUrl);
                    else setIsLightboxOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-control)] text-[12px] bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] hover:bg-[var(--surface-hover)] cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>{isFa ? "بزرگ‌نمایی" : "View"}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadResult}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-control)] text-[12px] bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] hover:bg-[var(--surface-hover)] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isFa ? "دانلود" : "Download"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    loadSourceDataUrl(resultImageUrl);
                    setResultImageUrl(null);
                    const up = workflows.find((w) => w.mode === "upscale");
                    if (up) setWorkflowId(up.id);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-control)] text-[12px] bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] hover:bg-[var(--surface-hover)] cursor-pointer"
                >
                  <ArrowUpRight className="w-3.5 h-3.5" />
                  <span>{isFa ? "ارسال به Upscale" : "Send to Upscale"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    loadSourceDataUrl(resultImageUrl);
                    setResultImageUrl(null);
                    const inp = workflows.find((w) => w.mode === "inpaint");
                    if (inp) setWorkflowId(inp.id);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-control)] text-[12px] bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] hover:bg-[var(--surface-hover)] cursor-pointer"
                >
                  <Paintbrush className="w-3.5 h-3.5" />
                  <span>{isFa ? "اصلاح با ماسک" : "Mask Repair"}</span>
                </button>
              </div>
            )}

            {activeWorkflow.mode === "inpaint" && sourceImageDataUrl && !hasMaskStrokes && !resultImageUrl && (
              <p className="text-[11.5px] text-[var(--text-3)]">
                {isFa ? "روی ناحیهٔ موردنظر با قلم رنگ بزنید." : "Paint over the region you want to repair."}
              </p>
            )}
          </div>
        </div>

        {/* Bottom Generate Footer (safe-area aware on mobile + full-width clear CTA) */}
        <div className="px-4 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] border-t border-[var(--border-subtle-token)] space-y-2 shrink-0">
          {isGenerating ? (
            <button
              type="button"
              onClick={handleStop}
              className="w-full min-h-[46px] sm:min-h-[42px] py-2.5 rounded-[var(--radius-control)] text-[14px] sm:text-[13px] font-medium bg-red-500/15 border border-red-500/40 text-red-400 hover:bg-red-500/25 flex items-center justify-center gap-2 cursor-pointer"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>{isFa ? "توقف" : "Stop"}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleGenerate}
              className="w-full min-h-[46px] sm:min-h-[42px] py-2.5 rounded-[var(--radius-control)] text-[14px] sm:text-[13px] font-medium bg-[var(--accent)] text-[var(--accent-ink)] hover:opacity-90 flex items-center justify-center gap-2 transition-opacity cursor-pointer"
            >
              <Sparkles className="w-4 h-4 sm:w-3.5 sm:h-3.5" strokeWidth={1.7} />
              <span>
                {activeWorkflow.mode === "upscale"
                  ? isFa
                    ? "افزایش کیفیت"
                    : "Upscale Image"
                  : activeWorkflow.mode === "inpaint"
                    ? isFa
                      ? "تعمیر ناحیه ماسک"
                      : "Repair Masked Area"
                    : isFa
                      ? "ساخت عکس"
                      : "Generate Image"}
              </span>
            </button>
          )}
        </div>
      </aside>

      {isLightboxOpen && resultImageUrl && (
        <div
          className="fixed inset-0 z-[70] bg-black/90 flex items-center justify-center p-4 animate-fadeIn"
          onClick={() => setIsLightboxOpen(false)}
        >
          <button
            type="button"
            onClick={() => setIsLightboxOpen(false)}
            className="fixed top-4 end-4 p-2 rounded-full bg-white/10 text-white hover:bg-white/20 cursor-pointer"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={resultImageUrl}
            alt="Full preview"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-full object-contain rounded-[var(--radius-control)]"
          />
        </div>
      )}
    </>
  );
};
