import { ServicesStatusResponse, ServiceStatusInfo } from "../types";
import { isBigLustCheckpoint } from "./imageSettingsService";

export interface ComfyPromptResponse {
  prompt_id: string;
  number: number;
  node_errors?: Record<string, any>;
}

export interface ComfyHistoryOutput {
  images?: Array<{
    filename: string;
    subfolder: string;
    type: string;
  }>;
}

export interface ComfyHistoryItem {
  prompt: any[];
  outputs: Record<string, ComfyHistoryOutput>;
  status?: {
    status_str: string;
    completed: boolean;
    messages?: any[];
  };
}

class ComfyApiService {
  private isGenerating = false;

  /**
   * Generate a unique clientId shared between /prompt and /ws?clientId=...
   * so ComfyUI routes real-time progress events to the right listener.
   */
  generateClientId(): string {
    return `client_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  }

  private resolveUrl(path: string, endpoint?: string): { url: string; headers: Record<string, string> } {
    const cleanEndpoint = (endpoint || "http://127.0.0.1:8188").replace(/\/$/, "");
    const subPath = path.replace(/^\//, "");

    if (typeof window !== "undefined") {
      return {
        url: `/api/comfyui/${subPath}`,
        headers: {
          "X-ComfyUI-Endpoint": cleanEndpoint,
        },
      };
    }

    return {
      url: `${cleanEndpoint}/${subPath}`,
      headers: {},
    };
  }

  private resolveServiceUrl(path: string): string {
    const subPath = path.replace(/^\//, "");
    if (typeof window !== "undefined") {
      return `/${subPath}`;
    }
    return `http://127.0.0.1:3000/${subPath}`;
  }

  /**
   * Fetch services status (Ollama and ComfyUI)
   */
  async getServicesStatus(ollamaUrl?: string, comfyUrl?: string): Promise<ServicesStatusResponse> {
    const headers: Record<string, string> = {};
    if (ollamaUrl) headers["X-Ollama-Endpoint"] = ollamaUrl;
    if (comfyUrl) headers["X-ComfyUI-Endpoint"] = comfyUrl;

    const res = await fetch(this.resolveServiceUrl("api/services/status"), { headers });
    if (!res.ok) {
      throw new Error(`Failed to check service status: ${res.statusText}`);
    }
    return res.json();
  }

  /**
   * Start a service
   */
  async startService(service: "ollama" | "comfyui"): Promise<{ success: boolean; state: string; message?: string }> {
    const res = await fetch(this.resolveServiceUrl(`api/services/${service}/start`), { method: "POST" });
    if (!res.ok) {
      throw new Error(`Failed to trigger ${service} start: ${res.statusText}`);
    }
    return res.json();
  }

  /**
   * Stop a service
   */
  async stopService(service: "ollama" | "comfyui"): Promise<{ success: boolean; state: string; message?: string }> {
    const res = await fetch(this.resolveServiceUrl(`api/services/${service}/stop`), { method: "POST" });
    if (!res.ok) {
      throw new Error(`Failed to trigger ${service} stop: ${res.statusText}`);
    }
    return res.json();
  }

  /**
   * Fetch available checkpoints dynamically from ComfyUI
   */
  async fetchCheckpoints(endpoint?: string): Promise<string[]> {
    // 1. Try CheckpointLoaderSimple object info
    try {
      const { url, headers } = this.resolveUrl("object_info/CheckpointLoaderSimple", endpoint);
      const res = await fetch(url, { headers });
      if (res.ok) {
        const data = await res.json();
        const ckptList = data?.CheckpointLoaderSimple?.input?.required?.ckpt_name?.[0];
        if (Array.isArray(ckptList) && ckptList.length > 0) {
          return ckptList;
        }
      }
    } catch (e) {
      console.warn("CheckpointLoaderSimple check failed, trying models/checkpoints:", e);
    }

    // 2. Try /models/checkpoints
    try {
      const { url, headers } = this.resolveUrl("models/checkpoints", endpoint);
      const res = await fetch(url, { headers });
      if (res.ok) {
        const list = await res.json();
        if (Array.isArray(list) && list.length > 0) {
          return list;
        }
      }
    } catch (e) {
      console.warn("ComfyUI /models/checkpoints failed, trying full object_info:", e);
    }

    // 3. Fallback to full /object_info
    try {
      const { url, headers } = this.resolveUrl("object_info", endpoint);
      const res = await fetch(url, { headers });
      if (res.ok) {
        const data = await res.json();
        const ckptList = data?.CheckpointLoaderSimple?.input?.required?.ckpt_name?.[0];
        if (Array.isArray(ckptList) && ckptList.length > 0) {
          return ckptList;
        }
      }
    } catch (e) {
      console.error("Failed to fetch ComfyUI checkpoints:", e);
    }

    return [];
  }

  /**
   * Interrupt current generation
   */
  async interrupt(endpoint?: string): Promise<void> {
    try {
      const { url, headers } = this.resolveUrl("interrupt", endpoint);
      await fetch(url, {
        method: "POST",
        headers,
      });
    } catch (e) {
      console.warn("ComfyUI interrupt call failed:", e);
    }
    this.isGenerating = false;
  }

  /**
   * Queue text-to-image prompt with ComfyUI
   */
  async queuePrompt(params: {
    checkpoint: string;
    prompt: string;
    negativePrompt?: string;
    width?: number;
    height?: number;
    steps?: number;
    cfg?: number;
    seed?: number;
    endpoint?: string;
    clientId?: string;
  }): Promise<ComfyPromptResponse> {
    if (this.isGenerating) {
      throw new Error("Another image generation job is currently in progress. Please wait for it to complete.");
    }

    const {
      checkpoint,
      prompt,
      negativePrompt = isBigLustCheckpoint(checkpoint)
        ? "score_1,score_2,score_3"
        : "text, watermark, blurry, low quality, distortion, deformed, ugly, bad anatomy, bad hands, missing fingers",
      width = isBigLustCheckpoint(checkpoint) ? 832 : 512,
      height = isBigLustCheckpoint(checkpoint) ? 1216 : 512,
      steps = isBigLustCheckpoint(checkpoint) ? 50 : 20,
      cfg = 7,
      seed = Math.floor(Math.random() * 1000000000),
      endpoint,
      clientId = `client_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    } = params;

    // Build custom comfyui-workflow-41146721 graph for bigLust 1.6 / v16 checkpoints,
    // or standard text-to-image graph for all other checkpoints
    const workflow = isBigLustCheckpoint(checkpoint)
      ? this.buildBigLustWorkflow({
          checkpoint,
          prompt,
          negativePrompt: negativePrompt?.trim() || "score_1,score_2,score_3",
          width,
          height,
          steps,
          cfg,
          seed,
        })
      : {
          "3": {
            class_type: "KSampler",
            inputs: {
              cfg,
              denoise: 1,
              latent_image: ["5", 0],
              model: ["4", 0],
              negative: ["7", 0],
              positive: ["6", 0],
              sampler_name: "euler",
              scheduler: "normal",
              seed,
              steps,
            },
          },
          "4": {
            class_type: "CheckpointLoaderSimple",
            inputs: {
              ckpt_name: checkpoint,
            },
          },
          "5": {
            class_type: "EmptyLatentImage",
            inputs: {
              batch_size: 1,
              height,
              width,
            },
          },
          "6": {
            class_type: "CLIPTextEncode",
            inputs: {
              clip: ["4", 1],
              text: prompt,
            },
          },
          "7": {
            class_type: "CLIPTextEncode",
            inputs: {
              clip: ["4", 1],
              text: negativePrompt,
            },
          },
          "8": {
            class_type: "VAEDecode",
            inputs: {
              samples: ["3", 0],
              vae: ["4", 2],
            },
          },
          "9": {
            class_type: "SaveImage",
            inputs: {
              filename_prefix: "OllamaChat",
              images: ["8", 0],
            },
          },
        };

    this.isGenerating = true;

    try {
      const { url: promptUrl, headers: promptHeaders } = this.resolveUrl("prompt", endpoint);
      const res = await fetch(promptUrl, {
        method: "POST",
        headers: {
          ...promptHeaders,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          prompt: workflow,
          client_id: clientId,
        }),
      });

      if (!res.ok) {
        const errorText = await res.text();
        this.isGenerating = false;
        throw new Error(`ComfyUI prompt error: ${res.status} - ${errorText}`);
      }

      const data: ComfyPromptResponse = await res.json();
      if (data.node_errors && Object.keys(data.node_errors).length > 0) {
        this.isGenerating = false;
        throw new Error(`ComfyUI workflow error: ${JSON.stringify(data.node_errors)}`);
      }

      return data;
    } catch (err) {
      this.isGenerating = false;
      throw err;
    }
  }

  /**
   * Build the custom two-stage workflow (comfyui-workflow-41146721)
   * for bigLust1.6.safetensors / bigLust_v16.safetensors
   */
  buildBigLustWorkflow(params: {
    checkpoint: string;
    prompt: string;
    negativePrompt?: string;
    width?: number;
    height?: number;
    steps?: number;
    cfg?: number;
    seed?: number;
  }): Record<string, any> {
    const {
      checkpoint,
      prompt,
      negativePrompt = "score_1,score_2,score_3",
      width = 832,
      height = 1216,
      steps = 50,
      cfg = 7,
      seed = Math.floor(Math.random() * 1000000000),
    } = params;

    return {
      "142": {
        class_type: "CheckpointLoaderSimple",
        inputs: {
          ckpt_name: checkpoint,
        },
      },
      "129": {
        class_type: "CLIPSetLastLayer",
        inputs: {
          clip: ["142", 1],
          stop_at_clip_layer: -2,
        },
      },
      "6": {
        class_type: "CLIPTextEncode",
        inputs: {
          clip: ["129", 0],
          text: prompt,
        },
      },
      "7": {
        class_type: "CLIPTextEncode",
        inputs: {
          clip: ["129", 0],
          text: negativePrompt,
        },
      },
      "68": {
        class_type: "EmptyLatentImage",
        inputs: {
          width,
          height,
          batch_size: 1,
        },
      },
      "3": {
        class_type: "KSampler",
        inputs: {
          model: ["142", 0],
          positive: ["6", 0],
          negative: ["7", 0],
          latent_image: ["68", 0],
          seed,
          steps,
          cfg,
          sampler_name: "dpmpp_2m_sde",
          scheduler: "sgm_uniform",
          denoise: 1,
        },
      },
      "8": {
        class_type: "VAEDecode",
        inputs: {
          samples: ["3", 0],
          vae: ["142", 2],
        },
      },
      "54": {
        class_type: "ImageScaleBy",
        inputs: {
          image: ["8", 0],
          upscale_method: "lanczos",
          scale_by: 1.3,
        },
      },
      "53": {
        class_type: "VAEEncode",
        inputs: {
          pixels: ["54", 0],
          vae: ["142", 2],
        },
      },
      "82": {
        class_type: "PerturbedAttention",
        inputs: {
          model: ["142", 0],
          scale: 3.5,
          adaptive_scale: 0,
          unet_block: "output",
          unet_block_id: 0,
          sigma_start: -1,
          sigma_end: -1,
          rescale: 0,
          rescale_mode: "full",
          unet_block_list: "",
        },
      },
      "50": {
        class_type: "KSampler",
        inputs: {
          model: ["82", 0],
          positive: ["6", 0],
          negative: ["7", 0],
          latent_image: ["53", 0],
          seed,
          steps: 12,
          cfg: 7,
          sampler_name: "deis",
          scheduler: "karras",
          denoise: 0.4,
        },
      },
      "52": {
        class_type: "VAEDecode",
        inputs: {
          samples: ["50", 0],
          vae: ["142", 2],
        },
      },
      // Node 78 (downscale) and Node 74 (optional grain) removed — VAEDecode 52 feeds directly into SaveImage 51
      "51": {
        class_type: "SaveImage",
        inputs: {
          filename_prefix: "OllamaChat_BigLust",
          images: ["52", 0],
        },
      },
    };
  }

  /**
   * Upload an image to ComfyUI input directory
   */
  async uploadImage(params: {
    imageDataUrl: string;
    endpoint?: string;
    subfolder?: string;
  }): Promise<{ name: string; subfolder?: string }> {
    const { imageDataUrl, endpoint, subfolder = "" } = params;
    const { url, headers } = this.resolveUrl("upload/image", endpoint);

    let blob: Blob;
    const match = imageDataUrl.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
    if (match) {
      const mime = match[1];
      const binary = atob(match[2]);
      const array = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        array[i] = binary.charCodeAt(i);
      }
      blob = new Blob([array], { type: mime });
    } else {
      let targetFetchUrl = imageDataUrl;
      if (typeof window === "undefined" && targetFetchUrl.startsWith("/")) {
        targetFetchUrl = `http://127.0.0.1:3000${targetFetchUrl}`;
      }
      const fetchRes = await fetch(targetFetchUrl);
      blob = await fetchRes.blob();
    }

    const formData = new FormData();
    const filename = `input_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.png`;
    formData.append("image", blob, filename);
    formData.append("overwrite", "true");
    if (subfolder) formData.append("subfolder", subfolder);

    const uploadHeaders: Record<string, string> = {};
    for (const [k, v] of Object.entries(headers)) {
      if (k.toLowerCase() !== "content-type") {
        uploadHeaders[k] = v;
      }
    }

    const res = await fetch(url, {
      method: "POST",
      headers: uploadHeaders,
      body: formData,
    });

    if (!res.ok) {
      const err = await res.text();
      throw new Error(`Failed to upload image to ComfyUI: ${res.status} - ${err}`);
    }

    return await res.json();
  }

  /**
   * Queue image-to-image or inpainting prompt with ComfyUI
   */
  async queueImg2ImgPrompt(params: {
    checkpoint: string;
    prompt: string;
    negativePrompt?: string;
    sourceImageFilename: string;
    maskImageFilename?: string;
    denoise?: number;
    steps?: number;
    cfg?: number;
    seed?: number;
    endpoint?: string;
    clientId?: string;
  }): Promise<ComfyPromptResponse> {
    if (this.isGenerating) {
      throw new Error("Another image generation job is currently in progress. Please wait for it to complete.");
    }

    const {
      checkpoint,
      prompt,
      negativePrompt = "text, watermark, blurry, low quality, distortion, deformed, ugly, bad anatomy, bad hands, missing fingers",
      sourceImageFilename,
      maskImageFilename,
      denoise = maskImageFilename ? 0.85 : 0.52,
      steps = 25,
      cfg = 7,
      seed = Math.floor(Math.random() * 1000000000),
      endpoint,
      clientId = `client_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    } = params;

    let workflow: Record<string, any>;

    if (maskImageFilename) {
      // Inpainting workflow graph
      workflow = {
        "4": {
          class_type: "CheckpointLoaderSimple",
          inputs: { ckpt_name: checkpoint },
        },
        "6": {
          class_type: "CLIPTextEncode",
          inputs: { clip: ["4", 1], text: prompt },
        },
        "7": {
          class_type: "CLIPTextEncode",
          inputs: { clip: ["4", 1], text: negativePrompt },
        },
        "10": {
          class_type: "LoadImage",
          inputs: { image: sourceImageFilename },
        },
        "10_mask": {
          class_type: "LoadImage",
          inputs: { image: maskImageFilename },
        },
        "11": {
          class_type: "VAEEncodeForInpaint",
          inputs: {
            pixels: ["10", 0],
            vae: ["4", 2],
            mask: ["10_mask", 1],
            grow_mask_by: 6,
          },
        },
        "3": {
          class_type: "KSampler",
          inputs: {
            cfg,
            denoise,
            latent_image: ["11", 0],
            model: ["4", 0],
            negative: ["7", 0],
            positive: ["6", 0],
            sampler_name: "euler",
            scheduler: "normal",
            seed,
            steps,
          },
        },
        "8": {
          class_type: "VAEDecode",
          inputs: { samples: ["3", 0], vae: ["4", 2] },
        },
        "9": {
          class_type: "SaveImage",
          inputs: { filename_prefix: "OllamaChat_Inpaint", images: ["8", 0] },
        },
      };
    } else {
      // Standard image-to-image workflow graph
      workflow = {
        "4": {
          class_type: "CheckpointLoaderSimple",
          inputs: { ckpt_name: checkpoint },
        },
        "6": {
          class_type: "CLIPTextEncode",
          inputs: { clip: ["4", 1], text: prompt },
        },
        "7": {
          class_type: "CLIPTextEncode",
          inputs: { clip: ["4", 1], text: negativePrompt },
        },
        "10": {
          class_type: "LoadImage",
          inputs: { image: sourceImageFilename },
        },
        "11": {
          class_type: "VAEEncode",
          inputs: { pixels: ["10", 0], vae: ["4", 2] },
        },
        "3": {
          class_type: "KSampler",
          inputs: {
            cfg,
            denoise,
            latent_image: ["11", 0],
            model: ["4", 0],
            negative: ["7", 0],
            positive: ["6", 0],
            sampler_name: "euler",
            scheduler: "normal",
            seed,
            steps,
          },
        },
        "8": {
          class_type: "VAEDecode",
          inputs: { samples: ["3", 0], vae: ["4", 2] },
        },
        "9": {
          class_type: "SaveImage",
          inputs: { filename_prefix: "OllamaChat_Img2Img", images: ["8", 0] },
        },
      };
    }

    this.isGenerating = true;

    try {
      const { url: promptUrl, headers: promptHeaders } = this.resolveUrl("prompt", endpoint);
      const res = await fetch(promptUrl, {
        method: "POST",
        headers: {
          ...promptHeaders,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          prompt: workflow,
          client_id: clientId,
        }),
      });

      if (!res.ok) {
        const errorText = await res.text();
        this.isGenerating = false;
        throw new Error(`ComfyUI prompt error: ${res.status} - ${errorText}`);
      }

      const data: ComfyPromptResponse = await res.json();
      if (data.node_errors && Object.keys(data.node_errors).length > 0) {
        this.isGenerating = false;
        throw new Error(`ComfyUI workflow error: ${JSON.stringify(data.node_errors)}`);
      }

      return data;
    } catch (err) {
      this.isGenerating = false;
      throw err;
    }
  }

  /**
   * Pre-open a ComfyUI progress listener before calling /prompt so early
   * progress frames and intermediate Stage 1 images are never missed.
   *
   * In browsers, routes through the local server SSE proxy (/api/comfyui-progress)
   * because ComfyUI rejects cross-origin WebSocket upgrades (403 non matching host and origin).
   */
  openProgressSocket(params: {
    clientId: string;
    endpoint?: string;
    totalSteps?: number;
    onProgress?: (progress: { step: number; totalSteps: number; percent?: number }) => void;
    onIntermediateImage?: (info: { nodeId: string; imageUrl: string; filename: string }) => void;
  }): { close: () => void; setPromptId: (id: string) => void } {
    const { clientId, endpoint, totalSteps = 20, onProgress, onIntermediateImage } = params;
    const cleanEndpoint = (endpoint || "http://127.0.0.1:8188").replace(/\/$/, "");
    let activePromptId: string | null = null;
    let closed = false;
    const persistedNodes = new Set<string>();

    // Track per-node step counts so multi-stage workflows (e.g. bigLust node 3 + node 50)
    // advance smoothly instead of jumping back to 0% between samplers
    const nodeProgress = new Map<string, { value: number; max: number }>();
    let lastEmitTime = 0;

    const persistOutputImage = async (img: { filename: string; subfolder?: string; type?: string }): Promise<string> => {
      const viewSubpath = `view?filename=${encodeURIComponent(img.filename)}&subfolder=${encodeURIComponent(img.subfolder || "")}&type=${encodeURIComponent(img.type || "output")}`;
      const { url: viewUrl, headers: viewHeaders } = this.resolveUrl(viewSubpath, endpoint);
      try {
        const imgRes = await fetch(viewUrl, { headers: viewHeaders });
        if (imgRes.ok) {
          const blob = await imgRes.blob();
          const arrayBuffer = await blob.arrayBuffer();
          let base64 = "";
          if (typeof Buffer !== "undefined") {
            base64 = Buffer.from(arrayBuffer).toString("base64");
          } else {
            const bytes = new Uint8Array(arrayBuffer);
            let binary = "";
            for (let i = 0; i < bytes.byteLength; i++) {
              binary += String.fromCharCode(bytes[i]);
            }
            base64 = btoa(binary);
          }
          const base64Data = `data:${blob.type || "image/png"};base64,${base64}`;
          const saveRes = await fetch(this.resolveServiceUrl("api/generated-images"), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ dataUrl: base64Data, filename: img.filename }),
          });
          if (saveRes.ok) {
            const saved = await saveRes.json();
            return saved.url;
          }
        }
      } catch (e) {
        console.warn("Failed to persist intermediate image, using view URL:", e);
      }
      return viewUrl;
    };

    const emitAggregated = (force = false) => {
      const now = Date.now();
      let sumVal = 0;
      let sumMax = 0;
      for (const entry of nodeProgress.values()) {
        sumVal += entry.value;
        sumMax += entry.max;
      }
      const effectiveMax = sumMax > 0 ? sumMax : totalSteps;
      const percent = effectiveMax > 0
        ? Math.min(100, Math.max(0, Math.round((sumVal / effectiveMax) * 100)))
        : undefined;
      if (force || now - lastEmitTime >= 120 || sumVal >= effectiveMax) {
        lastEmitTime = now;
        onProgress?.({ step: sumVal, totalSteps: effectiveMax, percent });
      }
    };

    const handleMessageString = (raw: string) => {
      try {
        const msg = JSON.parse(raw);

        if (msg.type === "progress" && msg.data) {
          const { value, max, prompt_id, node } = msg.data;
          if (activePromptId && prompt_id && prompt_id !== activePromptId) return;
          const key = String(node || "default");
          const numVal = Math.max(0, Number(value) || 0);
          const numMax = Math.max(1, Number(max) || totalSteps);
          nodeProgress.set(key, { value: numVal, max: numMax });
          emitAggregated(numVal === 0 || numVal >= numMax);
          return;
        }

        if (msg.type === "progress_state" && msg.data?.nodes) {
          const { prompt_id, nodes } = msg.data;
          if (activePromptId && prompt_id && prompt_id !== activePromptId) return;
          let updated = false;
          for (const [nodeId, state] of Object.entries(nodes) as Array<[string, any]>) {
            if (state && typeof state.max === "number" && state.max > 1) {
              nodeProgress.set(nodeId, {
                value: Math.max(0, Number(state.value) || 0),
                max: state.max,
              });
              updated = true;
            }
          }
          if (updated) emitAggregated(false);
          return;
        }

        // Capture completed intermediate image (e.g. Node 10 base image in bigLust)
        // immediately while Stage 2 (Node 50/51) is still running
        if (msg.type === "executed" && msg.data?.output?.images?.length > 0 && onIntermediateImage) {
          const { prompt_id, node, output } = msg.data;
          if (activePromptId && prompt_id && prompt_id !== activePromptId) return;
          const nodeKey = String(node || "");
          if (nodeKey && !persistedNodes.has(nodeKey)) {
            persistedNodes.add(nodeKey);
            const firstImg = output.images[0];
            void persistOutputImage(firstImg).then((imageUrl) => {
              if (!closed) {
                onIntermediateImage({ nodeId: nodeKey, imageUrl, filename: firstImg.filename });
              }
            });
          }
          return;
        }

        if (msg.type === "executing" && msg.data?.node === null) {
          if (activePromptId && msg.data.prompt_id && msg.data.prompt_id !== activePromptId) return;
          onProgress?.({ step: totalSteps, totalSteps, percent: 100 });
        }
      } catch {
        // Ignore binary or non-JSON frames
      }
    };

    // Browser path: use server-side SSE proxy to avoid ComfyUI 403 origin mismatch
    if (typeof window !== "undefined" && typeof EventSource !== "undefined") {
      const sseUrl = `/api/comfyui-progress?clientId=${encodeURIComponent(clientId)}&endpoint=${encodeURIComponent(cleanEndpoint)}`;
      const es = new EventSource(sseUrl);

      es.onmessage = (event: MessageEvent) => {
        if (closed || typeof event.data !== "string") return;
        handleMessageString(event.data);
      };

      es.onerror = () => {
        // Browser auto-reconnects or polling fallback handles completion
      };

      return {
        setPromptId: (id: string) => {
          activePromptId = id;
        },
        close: () => {
          closed = true;
          try { es.close(); } catch {}
        },
      };
    }

    // Non-browser fallback
    if (typeof WebSocket === "undefined") {
      return { close: () => {}, setPromptId: () => {} };
    }

    let ws: WebSocket | null = null;
    try {
      const wsBase = cleanEndpoint.replace(/^http/i, "ws");
      ws = new WebSocket(`${wsBase}/ws?clientId=${encodeURIComponent(clientId)}`);
      ws.onmessage = (event: MessageEvent) => {
        if (!closed && typeof event.data === "string") {
          handleMessageString(event.data);
        }
      };
    } catch {
      // Polling fallback handles completion
    }

    return {
      setPromptId: (id: string) => {
        activePromptId = id;
      },
      close: () => {
        closed = true;
        try { ws?.close(); } catch {}
      },
    };
  }

  /**
   * Queue an arbitrary ComfyUI API-format prompt graph (used by workflowRegistry).
   */
  async queueWorkflowGraph(params: {
    promptGraph: Record<string, any>;
    clientId?: string;
    endpoint?: string;
  }): Promise<{ promptId: string; clientId: string }> {
    const { promptGraph, endpoint } = params;
    const clientId = params.clientId || this.generateClientId();
    const { url, headers } = this.resolveUrl("prompt", endpoint);

    this.isGenerating = true;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...headers,
      },
      body: JSON.stringify({
        prompt: promptGraph,
        client_id: clientId,
      }),
    });

    if (!res.ok) {
      this.isGenerating = false;
      const errText = await res.text();
      throw new Error(`ComfyUI prompt error: ${res.status} - ${errText}`);
    }

    const data: ComfyPromptResponse = await res.json();
    if (data.node_errors && Object.keys(data.node_errors).length > 0) {
      console.warn("ComfyUI node_errors:", data.node_errors);
    }

    return { promptId: data.prompt_id, clientId };
  }

  /**
   * Track prompt progress until image is saved and persist it
   */
  async trackPrompt(params: {
    promptId: string;
    clientId?: string;
    totalSteps?: number;
    outputNodeId?: string;
    endpoint?: string;
    onProgress?: (progress: { step: number; totalSteps: number; percent?: number }) => void;
    onIntermediateImage?: (info: { nodeId: string; imageUrl: string; filename: string }) => void;
    signal?: AbortSignal;
    existingSocket?: { close: () => void; setPromptId: (id: string) => void };
  }): Promise<{ imageUrl: string; filename: string; baseImageUrl?: string }> {
    const { promptId, clientId, totalSteps = 20, outputNodeId, endpoint, onProgress, onIntermediateImage, signal, existingSocket } = params;

    const progressSocket = existingSocket
      ? existingSocket
      : this.openProgressSocket({
          clientId: clientId || promptId,
          endpoint,
          totalSteps,
          onProgress,
          onIntermediateImage,
        });
    progressSocket.setPromptId(promptId);

    const persistImageFromOutput = async (img: { filename: string; subfolder?: string; type?: string }): Promise<string> => {
      const viewSubpath = `view?filename=${encodeURIComponent(img.filename)}&subfolder=${encodeURIComponent(img.subfolder || "")}&type=${encodeURIComponent(img.type || "output")}`;
      const { url: viewUrl, headers: viewHeaders } = this.resolveUrl(viewSubpath, endpoint);
      let persistentUrl = viewUrl;
      try {
        const imgRes = await fetch(viewUrl, { headers: viewHeaders });
        if (imgRes.ok) {
          const blob = await imgRes.blob();
          const arrayBuffer = await blob.arrayBuffer();
          let base64 = "";
          if (typeof Buffer !== "undefined") {
            base64 = Buffer.from(arrayBuffer).toString("base64");
          } else {
            const bytes = new Uint8Array(arrayBuffer);
            let binary = "";
            for (let i = 0; i < bytes.byteLength; i++) {
              binary += String.fromCharCode(bytes[i]);
            }
            base64 = btoa(binary);
          }
          const base64Data = `data:${blob.type || "image/png"};base64,${base64}`;
          const saveRes = await fetch(this.resolveServiceUrl("api/generated-images"), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ dataUrl: base64Data, filename: img.filename }),
          });
          if (saveRes.ok) {
            const saved = await saveRes.json();
            persistentUrl = saved.url;
          }
        }
      } catch (e) {
        console.warn("Failed to persist image to backend disk, falling back to direct URL:", e);
      }
      return persistentUrl;
    };

    const maxPollAttempts = 300; // up to 5 minutes with lightweight 1s cadence
    let attempt = 0;

    try {
      while (attempt < maxPollAttempts) {
        if (signal?.aborted) {
          progressSocket.close();
          await this.interrupt(endpoint);
          throw new DOMException("Generation aborted by user", "AbortError");
        }

        attempt++;
        await new Promise((r) => setTimeout(r, 1000));

        // Check history
        const { url: historyUrl, headers: historyHeaders } = this.resolveUrl(`history/${promptId}`, endpoint);
        const histRes = await fetch(historyUrl, { headers: historyHeaders });
        if (histRes.ok) {
          const histData: Record<string, ComfyHistoryItem> = await histRes.json();
          const item = histData[promptId];

          if (item) {
            // Check outputs for saved images (if both Node 10 base and Node 51 final exist, return both!)
            if (item.outputs) {
              const outputKeys = Object.keys(item.outputs);
              const collected: Array<{ nodeId: string; image: { filename: string; subfolder: string; type: string } }> = [];
              for (const key of outputKeys) {
                const nodeOutput = item.outputs[key];
                if (nodeOutput?.images && nodeOutput.images.length > 0) {
                  collected.push({ nodeId: key, image: nodeOutput.images[0] });
                }
              }

              if (collected.length > 0) {
                // Prefer explicit outputNodeId when provided, else final node "51" or last output
                const baseEntry = !outputNodeId ? collected.find((e) => e.nodeId === "10") : undefined;
                const finalEntry =
                  (outputNodeId ? collected.find((e) => e.nodeId === outputNodeId) : undefined) ||
                  collected.find((e) => e.nodeId === "51") ||
                  collected[collected.length - 1];

                const finalUrl = await persistImageFromOutput(finalEntry.image);
                let baseImageUrl: string | undefined;
                if (baseEntry && baseEntry.nodeId !== finalEntry.nodeId) {
                  baseImageUrl = await persistImageFromOutput(baseEntry.image);
                }

                progressSocket.close();
                this.isGenerating = false;
                return { imageUrl: finalUrl, filename: finalEntry.image.filename, baseImageUrl };
              }
            }

            if (item.status && item.status.completed) {
              progressSocket.close();
              this.isGenerating = false;
              throw new Error("ComfyUI generation completed but no output image was produced.");
            }
          }
        }
      }

      progressSocket.close();
      this.isGenerating = false;
      throw new Error("ComfyUI generation timed out.");
    } catch (err) {
      progressSocket.close();
      this.isGenerating = false;
      throw err;
    }
  }
}

export const ComfyApi = new ComfyApiService();
