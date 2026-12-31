/**
 * Workflow Registry & 1B-Friendly Prompting Rules for Pony Diffusion V6 XL and BigLust v1.6.
 *
 * Every workflow builder produces a ComfyUI API-format graph whose node input names
 * and types are verified directly against ComfyUI's live /object_info schema.
 */

export type WorkflowFamily = "pony" | "biglust";
export type WorkflowMode = "txt2img" | "upscale" | "inpaint";

export interface WorkflowRuntimeParams {
  checkpoint: string;
  positivePrompt: string;
  negativePrompt: string;
  width: number;
  height: number;
  steps: number;
  cfg: number;
  sampler: string;
  scheduler: string;
  seed: number;
  denoise: number;
  upscaleBy: number;
  upscaleModel: string;
  /** Uploaded ComfyUI filename for upscale / inpaint source image */
  sourceImageFilename?: string;
  /** Uploaded ComfyUI filename for inpaint red-channel mask image */
  maskImageFilename?: string;
}

export interface WorkflowDefinition {
  id: string;
  family: WorkflowFamily;
  mode: WorkflowMode;
  numberLabel: string; // e.g. "01", "02", "03", "09", "10"
  titleFa: string;
  titleEn: string;
  subtitleFa: string;
  subtitleEn: string;
  defaults: {
    width: number;
    height: number;
    steps: number;
    cfg: number;
    sampler: string;
    scheduler: string;
    denoise: number;
    upscaleBy: number;
    upscaleModel: string;
    negativePrompt: string;
  };
  /** Exact API node ID containing the final SaveImage/PreviewImage output */
  outputNodeId: string;
  buildGraph: (params: WorkflowRuntimeParams) => Record<string, any>;
}

export const AVAILABLE_UPSCALERS = [
  "4x-AnimeSharp.pth",
  "4x-UltraSharp.pth",
  "4x-UltraMix_Balanced.pth",
];

// ============================================================================
// 1. Model Family Helpers
// ============================================================================

export function isPonyCheckpoint(ckptName?: string | null): boolean {
  if (!ckptName) return false;
  return ckptName.toLowerCase().includes("pony");
}

export function isBigLustCheckpointName(ckptName?: string | null): boolean {
  if (!ckptName) return false;
  const lower = ckptName.toLowerCase();
  return lower.includes("biglust");
}

export function getWorkflowFamilyForCheckpoint(ckptName?: string | null): WorkflowFamily | null {
  if (isPonyCheckpoint(ckptName)) return "pony";
  if (isBigLustCheckpointName(ckptName)) return "biglust";
  return null;
}

export function findCheckpointForFamily(
  family: WorkflowFamily,
  installedCheckpoints: string[],
  preferred?: string | null
): string | null {
  if (preferred && getWorkflowFamilyForCheckpoint(preferred) === family) {
    return preferred;
  }
  const match = installedCheckpoints.find((ckpt) => getWorkflowFamilyForCheckpoint(ckpt) === family);
  if (match) return match;
  // Reasonable fallback names matching Arch ComfyUI setup
  return family === "pony"
    ? "ponyDiffusionV6XL_v6StartWithThisOne.safetensors"
    : "bigLust1.6.safetensors";
}

// ============================================================================
// 2. Short, Style-Neutral 1B-Friendly English LLM Prompt Guides
// ============================================================================

export const PONY_SCORE_PREFIX =
  "score_9, score_8_up, score_7_up, score_6_up, score_5_up, score_4_up";

export const PONY_DEFAULT_PROMPT_GUIDE = `Convert the request into exactly 3 English lines. No extra text.
Pick STYLE from: anime, cartoon, furry, pony, realistic, 3d, painting, watercolor, pixel
Pick RATING from: safe, questionable, explicit

STYLE: <one word>
RATING: <one word>
PROMPT: <short comma-separated English visual tags: medium, subject, pose, clothes, setting, lighting, camera>`;

export const BIGLUST_DEFAULT_PROMPT_GUIDE = `Write ONE short English image prompt matching the style requested in the chat or user text.
Include medium/style, subject, pose, clothing, setting, lighting, and visual details.
Output ONLY the prompt in English. No explanations, no score_9 tags.`;

export const GENERIC_DEFAULT_PROMPT_GUIDE = `Write ONE concise English image prompt matching the requested style and subject.
Include medium/style, subject, pose, clothing, environment, lighting, and composition.
Output ONLY the prompt in English. No explanations.`;

export function getDefaultPromptGuideForModel(ckptName?: string | null): string {
  const family = getWorkflowFamilyForCheckpoint(ckptName);
  if (family === "pony") return PONY_DEFAULT_PROMPT_GUIDE;
  if (family === "biglust") return BIGLUST_DEFAULT_PROMPT_GUIDE;
  return GENERIC_DEFAULT_PROMPT_GUIDE;
}

const PONY_SOURCE_STYLE_MAP: Record<string, string> = {
  anime: "source_anime",
  manga: "source_anime",
  cartoon: "source_cartoon",
  comic: "source_cartoon",
  furry: "source_furry",
  anthro: "source_furry",
  pony: "source_pony",
};

const PONY_MEDIUM_TAG_MAP: Record<string, string> = {
  realistic: "photorealistic",
  photo: "photorealistic, candid photo",
  photography: "photorealistic, candid photo",
  "3d": "3d render",
  cgi: "3d render",
  painting: "digital painting, painterly",
  oil: "oil painting",
  watercolor: "watercolor painting",
  pixel: "pixel art, 16-bit",
};

const VALID_RATINGS = new Set(["safe", "questionable", "explicit"]);

function stripLegacyQualityJunk(text: string): string {
  return text
    .replace(/\bscore\s+([0-9](?:_up)?)\b/gi, "")
    .replace(/\bscore_[0-9](?:_up)?\b/gi, "")
    .replace(/\bsource_(?:anime|cartoon|furry|pony)\b/gi, "")
    .replace(/\brating_(?:safe|questionable|explicit)\b/gi, "")
    .replace(/\b(masterpiece|best quality|ultra detailed|ultra-detailed|high quality|8k|4k|hdr|absurdres)\b/gi, "")
    .replace(/\s*,\s*,+/g, ", ")
    .replace(/^[,\s]+|[,\s]+$/g, "")
    .trim();
}

function cleanRawLlmText(raw: string): string {
  return raw
    .replace(/^```[\w-]*\s*/i, "")
    .replace(/\s*```$/i, "")
    .replace(/^["'`]+|["'`]+$/g, "")
    .replace(/^(here is (the|your) (prompt|image prompt):?\s*)/i, "")
    .replace(/^(output|final prompt|image prompt|positive prompt):\s*/i, "")
    .trim();
}

/**
 * Deterministic post-processor that enforces model-specific prompt rules even when
 * the local LLM is tiny (e.g. 1B parameters).
 */
export function applyModelPromptRules(rawOutput: string, ckptName?: string | null): string {
  const family = getWorkflowFamilyForCheckpoint(ckptName);
  const cleaned = cleanRawLlmText(rawOutput);

  if (family === "pony") {
    let styleWord = "";
    let ratingWord = "safe";
    let body = "";

    const styleMatch = cleaned.match(/^\s*STYLE\s*:\s*([a-zA-Z0-9_-]+)/im);
    const ratingMatch = cleaned.match(/^\s*RATING\s*:\s*([a-zA-Z0-9_-]+)/im);
    const promptMatch = cleaned.match(/^\s*PROMPT\s*:\s*([\s\S]+)$/im);

    if (styleMatch) styleWord = styleMatch[1].trim().toLowerCase();
    if (ratingMatch) {
      const candidate = ratingMatch[1].trim().toLowerCase().replace(/^rating_/, "");
      if (VALID_RATINGS.has(candidate)) ratingWord = candidate;
    }

    if (promptMatch) {
      // Take the prompt body up to any trailing stray metadata lines
      body = promptMatch[1].split(/\n+(?:STYLE|RATING|NOTE|EXPLANATION)\s*:/i)[0].trim();
    } else {
      // Fallback: if 1B model ignored 3-line format, strip labels and recover tags
      body = cleaned
        .replace(/^\s*(STYLE|RATING)\s*:.*$/gim, "")
        .replace(/^\s*PROMPT\s*:\s*/gim, "")
        .trim();
    }

    // Preserve explicit source/rating tags if the LLM put them inline and omitted structured lines
    if (!styleWord) {
      const inlineSource = cleaned.match(/\bsource_(anime|cartoon|furry|pony)\b/i);
      if (inlineSource) styleWord = inlineSource[1].toLowerCase();
    }
    if (!ratingMatch) {
      const inlineRating = cleaned.match(/\brating_(safe|questionable|explicit)\b/i);
      if (inlineRating) ratingWord = inlineRating[1].toLowerCase();
    }

    const sanitizedBody = stripLegacyQualityJunk(body.replace(/\n+/g, ", "));
    const parts: string[] = [PONY_SCORE_PREFIX];

    const sourceTag = PONY_SOURCE_STYLE_MAP[styleWord];
    if (sourceTag) {
      parts.push(sourceTag);
    }

    parts.push(`rating_${ratingWord}`);

    const mediumTag = PONY_MEDIUM_TAG_MAP[styleWord];
    if (mediumTag && !sanitizedBody.toLowerCase().includes(mediumTag.split(",")[0])) {
      parts.push(mediumTag);
    }

    if (sanitizedBody) {
      parts.push(sanitizedBody);
    }

    return parts.join(", ");
  }

  if (family === "biglust") {
    // Strip any accidentally leaked Pony score/source/rating tags
    const noPonyTags = cleaned
      .replace(/\bscore\s+([0-9](?:_up)?)\b/gi, "")
      .replace(/\bscore_[0-9](?:_up)?\b/gi, "")
      .replace(/\bsource_(?:anime|cartoon|furry|pony)\b/gi, "")
      .replace(/\brating_(?:safe|questionable|explicit)\b/gi, "")
      .replace(/^\s*(STYLE|RATING|PROMPT)\s*:\s*/gim, "")
      .replace(/\n+/g, ", ")
      .replace(/\s*,\s*,+/g, ", ")
      .replace(/^[,\s]+|[,\s]+$/g, "")
      .trim();
    return noPonyTags || cleaned;
  }

  // Generic checkpoints: just return clean single-line English prompt
  return cleaned
    .replace(/^\s*(STYLE|RATING|PROMPT)\s*:\s*/gim, "")
    .replace(/\n+/g, ", ")
    .replace(/\s*,\s*,+/g, ", ")
    .trim();
}

// ============================================================================
// 3. Shared Graph Building Helpers
// ============================================================================

function safeSeed(seed: number): number {
  if (!Number.isFinite(seed) || seed <= 0) {
    return Math.floor(Math.random() * 2147483646) + 1;
  }
  return Math.floor(seed);
}

function makeMaskBranchNodes(
  graph: Record<string, any>,
  maskImageFilename: string
): { softMaskRef: [string, number] } {
  // Pure RGB/red-channel mask image avoids HTML5 canvas premultiplied-alpha black halos
  graph["20"] = {
    class_type: "LoadImage",
    inputs: { image: maskImageFilename },
  };
  graph["21"] = {
    class_type: "ImageToMask",
    inputs: { image: ["20", 0], channel: "red" },
  };
  graph["2"] = {
    class_type: "GrowMask",
    inputs: { mask: ["21", 0], expand: 10, tapered_corners: true },
  };
  graph["3"] = {
    class_type: "MaskToImage",
    inputs: { mask: ["2", 0] },
  };
  graph["4"] = {
    class_type: "ImageBlur",
    inputs: { image: ["3", 0], blur_radius: 10, sigma: 4.0 },
  };
  graph["5"] = {
    class_type: "ImageToMask",
    inputs: { image: ["4", 0], channel: "red" },
  };
  return { softMaskRef: ["5", 0] };
}

function makeFaceDetailerInputs(opts: {
  image: [string, number];
  model: [string, number];
  clip: [string, number];
  vae: [string, number];
  positive: [string, number];
  negative: [string, number];
  bboxDetector: [string, number];
  segmDetector?: [string, number];
  seed: number;
  steps: number;
  cfg: number;
  sampler: string;
  scheduler: string;
  denoise: number;
  feather: number;
  bboxThreshold: number;
  bboxDilation: number;
  bboxCropFactor: number;
  noiseMaskFeather: number;
}) {
  const inputs: Record<string, any> = {
    image: opts.image,
    model: opts.model,
    clip: opts.clip,
    vae: opts.vae,
    guide_size: 512,
    guide_size_for: true,
    max_size: 1024,
    seed: opts.seed,
    steps: opts.steps,
    cfg: opts.cfg,
    sampler_name: opts.sampler,
    scheduler: opts.scheduler,
    positive: opts.positive,
    negative: opts.negative,
    denoise: opts.denoise,
    feather: opts.feather,
    noise_mask: true,
    force_inpaint: false,
    bbox_threshold: opts.bboxThreshold,
    bbox_dilation: opts.bboxDilation,
    bbox_crop_factor: opts.bboxCropFactor,
    sam_detection_hint: "center-1",
    sam_dilation: 0,
    sam_threshold: 0.93,
    sam_bbox_expansion: 0,
    sam_mask_hint_threshold: 0.7,
    sam_mask_hint_use_negative: "False",
    drop_size: 15,
    bbox_detector: opts.bboxDetector,
    wildcard: "",
    cycle: 1,
    inpaint_model: false,
    noise_mask_feather: opts.noiseMaskFeather,
    tiled_encode: true,
    tiled_decode: true,
  };
  if (opts.segmDetector) {
    inputs.segm_detector_opt = opts.segmDetector;
  }
  return inputs;
}

// ============================================================================
// 4. Pony Diffusion V6 XL Workflows (01, 02, 03, 09, 10)
// ============================================================================

const PONY_WORKFLOWS: WorkflowDefinition[] = [
  {
    id: "pony-01",
    family: "pony",
    mode: "txt2img",
    numberLabel: "01",
    titleFa: "متن به عکس ساده",
    titleEn: "Simple txt2img",
    subtitleFa: "1152×896 · سریع",
    subtitleEn: "1152×896 · Fast",
    defaults: {
      width: 1152,
      height: 896,
      steps: 30,
      cfg: 8.0,
      sampler: "euler_ancestral",
      scheduler: "normal",
      denoise: 1.0,
      upscaleBy: 1.0,
      upscaleModel: "4x-AnimeSharp.pth",
      negativePrompt: "",
    },
    outputNodeId: "8",
    buildGraph: (p) => ({
      "1": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: p.checkpoint } },
      "2": { class_type: "CLIPSetLastLayer", inputs: { clip: ["1", 1], stop_at_clip_layer: -2 } },
      "3": { class_type: "CLIPTextEncode", inputs: { clip: ["2", 0], text: p.positivePrompt } },
      "4": { class_type: "CLIPTextEncode", inputs: { clip: ["2", 0], text: p.negativePrompt || "" } },
      "5": { class_type: "EmptyLatentImage", inputs: { width: p.width, height: p.height, batch_size: 1 } },
      "6": {
        class_type: "KSampler",
        inputs: {
          model: ["1", 0],
          positive: ["3", 0],
          negative: ["4", 0],
          latent_image: ["5", 0],
          seed: safeSeed(p.seed),
          steps: p.steps,
          cfg: p.cfg,
          sampler_name: p.sampler,
          scheduler: p.scheduler,
          denoise: 1.0,
        },
      },
      "7": { class_type: "VAEDecode", inputs: { samples: ["6", 0], vae: ["1", 2] } },
      "8": { class_type: "SaveImage", inputs: { images: ["7", 0], filename_prefix: "PonyV6XL" } },
    }),
  },
  {
    id: "pony-02",
    family: "pony",
    mode: "txt2img",
    numberLabel: "02",
    titleFa: "متن به عکس کیفیت بالا",
    titleEn: "High Quality Hires",
    subtitleFa: "Hires 1.5× · Tiled",
    subtitleEn: "Hires 1.5× · Tiled",
    defaults: {
      width: 1152,
      height: 896,
      steps: 28,
      cfg: 7.5,
      sampler: "euler_ancestral",
      scheduler: "normal",
      denoise: 0.35,
      upscaleBy: 1.5,
      upscaleModel: "4x-UltraMix_Balanced.pth",
      negativePrompt: "score_6_up, score_5_up, score_4_up",
    },
    outputNodeId: "15",
    buildGraph: (p) => {
      const seed = safeSeed(p.seed);
      const scaleFactor = Math.max(0.1, Math.min(1.0, (p.upscaleBy || 1.5) / 4));
      return {
        "1": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: p.checkpoint } },
        "2": { class_type: "CLIPSetLastLayer", inputs: { clip: ["1", 1], stop_at_clip_layer: -2 } },
        "3": { class_type: "CLIPTextEncode", inputs: { clip: ["2", 0], text: p.positivePrompt } },
        "4": { class_type: "CLIPTextEncode", inputs: { clip: ["2", 0], text: p.negativePrompt || "" } },
        "5": { class_type: "EmptyLatentImage", inputs: { width: p.width, height: p.height, batch_size: 1 } },
        "6": {
          class_type: "KSampler",
          inputs: {
            model: ["1", 0],
            positive: ["3", 0],
            negative: ["4", 0],
            latent_image: ["5", 0],
            seed,
            steps: p.steps,
            cfg: p.cfg,
            sampler_name: p.sampler,
            scheduler: p.scheduler,
            denoise: 1.0,
          },
        },
        "7": {
          class_type: "VAEDecodeTiled",
          inputs: { samples: ["6", 0], vae: ["1", 2], tile_size: 512, overlap: 64, temporal_size: 64, temporal_overlap: 8 },
        },
        "9": { class_type: "UpscaleModelLoader", inputs: { model_name: p.upscaleModel || "4x-UltraMix_Balanced.pth" } },
        "10": { class_type: "ImageUpscaleWithModel", inputs: { upscale_model: ["9", 0], image: ["7", 0] } },
        "11": { class_type: "ImageScaleBy", inputs: { image: ["10", 0], upscale_method: "lanczos", scale_by: scaleFactor } },
        "12": {
          class_type: "VAEEncodeTiled",
          inputs: { pixels: ["11", 0], vae: ["1", 2], tile_size: 512, overlap: 64, temporal_size: 64, temporal_overlap: 8 },
        },
        "13": {
          class_type: "KSampler",
          inputs: {
            model: ["1", 0],
            positive: ["3", 0],
            negative: ["4", 0],
            latent_image: ["12", 0],
            seed,
            steps: 15,
            cfg: Math.max(4, p.cfg - 0.5),
            sampler_name: p.sampler,
            scheduler: p.scheduler,
            denoise: p.denoise || 0.35,
          },
        },
        "14": {
          class_type: "VAEDecodeTiled",
          inputs: { samples: ["13", 0], vae: ["1", 2], tile_size: 512, overlap: 64, temporal_size: 64, temporal_overlap: 8 },
        },
        "15": { class_type: "SaveImage", inputs: { images: ["14", 0], filename_prefix: "PonyV6XL_Hires" } },
      };
    },
  },
  {
    id: "pony-03",
    family: "pony",
    mode: "txt2img",
    numberLabel: "03",
    titleFa: "متن به عکس حرفه‌ای — اصلاح دست و صورت",
    titleEn: "Pro txt2img (Face + Hand)",
    subtitleFa: "PAG + 1.5× + Detailers",
    subtitleEn: "PAG + 1.5× + Detailers",
    defaults: {
      width: 896,
      height: 1152,
      steps: 30,
      cfg: 6.5,
      sampler: "euler_ancestral",
      scheduler: "normal",
      denoise: 0.32,
      upscaleBy: 1.5,
      upscaleModel: "4x-AnimeSharp.pth",
      negativePrompt:
        "score_6_up, score_5_up, score_4_up, bad anatomy, bad hands, extra fingers, fewer fingers, six fingers, mutated hands, fused fingers, deformed face, ugly, blurry, lowres, watermark, text, signature",
    },
    outputNodeId: "20",
    buildGraph: (p) => {
      const seed = safeSeed(p.seed);
      return {
        "1": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: p.checkpoint } },
        "2": { class_type: "CLIPSetLastLayer", inputs: { clip: ["1", 1], stop_at_clip_layer: -2 } },
        "3": {
          class_type: "PerturbedAttention",
          inputs: {
            model: ["1", 0],
            scale: 2.0,
            adaptive_scale: 0.0,
            unet_block: "middle",
            unet_block_id: 0,
            sigma_start: -1.0,
            sigma_end: -1.0,
            rescale: 0.0,
            rescale_mode: "full",
          },
        },
        "4": { class_type: "CLIPTextEncode", inputs: { clip: ["2", 0], text: p.positivePrompt } },
        "5": { class_type: "CLIPTextEncode", inputs: { clip: ["2", 0], text: p.negativePrompt || "" } },
        "6": { class_type: "EmptyLatentImage", inputs: { width: p.width, height: p.height, batch_size: 1 } },
        "7": {
          class_type: "KSampler",
          inputs: {
            model: ["3", 0],
            positive: ["4", 0],
            negative: ["5", 0],
            latent_image: ["6", 0],
            seed,
            steps: p.steps,
            cfg: p.cfg,
            sampler_name: p.sampler,
            scheduler: p.scheduler,
            denoise: 1.0,
          },
        },
        "8": {
          class_type: "VAEDecodeTiled",
          inputs: { samples: ["7", 0], vae: ["1", 2], tile_size: 512, overlap: 64, temporal_size: 64, temporal_overlap: 8 },
        },
        "10": { class_type: "UpscaleModelLoader", inputs: { model_name: p.upscaleModel || "4x-AnimeSharp.pth" } },
        "11": {
          class_type: "UltimateSDUpscale",
          inputs: {
            image: ["8", 0],
            model: ["3", 0],
            positive: ["4", 0],
            negative: ["5", 0],
            vae: ["1", 2],
            upscale_by: p.upscaleBy || 1.5,
            seed,
            steps: 14,
            cfg: p.cfg,
            sampler_name: p.sampler,
            scheduler: p.scheduler,
            denoise: p.denoise || 0.32,
            upscale_model: ["10", 0],
            mode_type: "Linear",
            tile_width: 512,
            tile_height: 512,
            mask_blur: 8,
            tile_padding: 32,
            seam_fix_mode: "None",
            seam_fix_denoise: 1.0,
            seam_fix_width: 64,
            seam_fix_mask_blur: 8,
            seam_fix_padding: 16,
            force_uniform_tiles: true,
            tiled_decode: true,
            batch_size: 1,
          },
        },
        "13": { class_type: "UltralyticsDetectorProvider", inputs: { model_name: "segm/Anzhc_Face_seg_1024_v2_y8n.pt" } },
        "14": {
          class_type: "CLIPTextEncode",
          inputs: { clip: ["2", 0], text: "detailed face, symmetrical eyes, crisp pupils, clean lineart, sharp focus" },
        },
        "21": {
          class_type: "ConditioningConcat",
          inputs: { conditioning_to: ["4", 0], conditioning_from: ["14", 0] },
        },
        "15": {
          class_type: "FaceDetailer",
          inputs: makeFaceDetailerInputs({
            image: ["11", 0],
            model: ["3", 0],
            clip: ["2", 0],
            vae: ["1", 2],
            positive: ["21", 0],
            negative: ["5", 0],
            bboxDetector: ["13", 0],
            segmDetector: ["13", 1],
            seed,
            steps: 20,
            cfg: p.cfg,
            sampler: p.sampler,
            scheduler: p.scheduler,
            denoise: 0.32,
            feather: 10,
            bboxThreshold: 0.45,
            bboxDilation: 15,
            bboxCropFactor: 2.5,
            noiseMaskFeather: 20,
          }),
        },
        "16": { class_type: "UltralyticsDetectorProvider", inputs: { model_name: "bbox/hand_yolov9c.pt" } },
        "17": {
          class_type: "CLIPTextEncode",
          inputs: { clip: ["2", 0], text: "detailed hand, anatomically correct, clean digits, sharp focus" },
        },
        "22": {
          class_type: "ConditioningConcat",
          inputs: { conditioning_to: ["4", 0], conditioning_from: ["17", 0] },
        },
        "18": {
          class_type: "CLIPTextEncode",
          inputs: {
            clip: ["2", 0],
            text: "extra fingers, six fingers, fewer fingers, missing fingers, fused fingers, webbed fingers, mutated hands, deformed hands, poorly drawn hands, extra digit, twisted wrist, bad anatomy, blurry",
          },
        },
        "23": {
          class_type: "ConditioningConcat",
          inputs: { conditioning_to: ["5", 0], conditioning_from: ["18", 0] },
        },
        "19": {
          class_type: "FaceDetailer",
          inputs: makeFaceDetailerInputs({
            image: ["15", 0],
            model: ["3", 0],
            clip: ["2", 0],
            vae: ["1", 2],
            positive: ["22", 0],
            negative: ["23", 0],
            bboxDetector: ["16", 0],
            seed,
            steps: 22,
            cfg: Math.max(4.5, p.cfg - 0.5),
            sampler: p.sampler,
            scheduler: p.scheduler,
            denoise: 0.38,
            feather: 12,
            bboxThreshold: 0.38,
            bboxDilation: 20,
            bboxCropFactor: 3.0,
            noiseMaskFeather: 20,
          }),
        },
        "20": { class_type: "SaveImage", inputs: { images: ["19", 0], filename_prefix: "PonyV6XL_Pro" } },
      };
    },
  },
  {
    id: "pony-09",
    family: "pony",
    mode: "upscale",
    numberLabel: "09",
    titleFa: "افزایش کیفیت و رزولوشن عمومی",
    titleEn: "General Upscale",
    subtitleFa: "2× · Anime/Art",
    subtitleEn: "2× · Anime/Art",
    defaults: {
      width: 1024,
      height: 1024,
      steps: 12,
      cfg: 6.5,
      sampler: "euler_ancestral",
      scheduler: "normal",
      denoise: 0.25,
      upscaleBy: 2.0,
      upscaleModel: "4x-AnimeSharp.pth",
      negativePrompt:
        "score_6_up, score_5_up, score_4_up, blurry, lowres, jpeg artifacts, pixelated, muddy colors, noise, watermark, text",
    },
    outputNodeId: "11",
    buildGraph: (p) => {
      if (!p.sourceImageFilename) {
        throw new Error("Please upload an image to upscale.");
      }
      const posText =
        p.positivePrompt.trim() ||
        `${PONY_SCORE_PREFIX}, rating_safe, clean lineart, vibrant colors, crisp details, sharp focus`;
      return {
        "1": { class_type: "LoadImage", inputs: { image: p.sourceImageFilename } },
        "2": { class_type: "EmptyImage", inputs: { width: 64, height: 64, batch_size: 1, color: 16777215 } },
        "3": {
          class_type: "ImageCompositeMasked",
          inputs: { destination: ["1", 0], source: ["2", 0], x: 0, y: 0, resize_source: true, mask: ["1", 1] },
        },
        "5": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: p.checkpoint } },
        "6": { class_type: "CLIPSetLastLayer", inputs: { clip: ["5", 1], stop_at_clip_layer: -2 } },
        "7": { class_type: "CLIPTextEncode", inputs: { clip: ["6", 0], text: posText } },
        "8": { class_type: "CLIPTextEncode", inputs: { clip: ["6", 0], text: p.negativePrompt || "" } },
        "9": { class_type: "UpscaleModelLoader", inputs: { model_name: p.upscaleModel || "4x-AnimeSharp.pth" } },
        "10": {
          class_type: "UltimateSDUpscale",
          inputs: {
            image: ["3", 0],
            model: ["5", 0],
            positive: ["7", 0],
            negative: ["8", 0],
            vae: ["5", 2],
            upscale_by: p.upscaleBy || 2.0,
            seed: safeSeed(p.seed),
            steps: p.steps,
            cfg: p.cfg,
            sampler_name: p.sampler,
            scheduler: p.scheduler,
            denoise: p.denoise || 0.25,
            upscale_model: ["9", 0],
            mode_type: "Linear",
            tile_width: 512,
            tile_height: 512,
            mask_blur: 8,
            tile_padding: 32,
            seam_fix_mode: "None",
            seam_fix_denoise: 1.0,
            seam_fix_width: 64,
            seam_fix_mask_blur: 8,
            seam_fix_padding: 16,
            force_uniform_tiles: true,
            tiled_decode: true,
            batch_size: 1,
          },
        },
        "11": { class_type: "SaveImage", inputs: { images: ["10", 0], filename_prefix: "PonyV6XL_Upscale_2x" } },
      };
    },
  },
  {
    id: "pony-10",
    family: "pony",
    mode: "inpaint",
    numberLabel: "10",
    titleFa: "تعمیر و اصلاح موضعی عکس",
    titleEn: "Inpaint Repair (Mask)",
    subtitleFa: "1:1 هم‌اندازه",
    subtitleEn: "1:1 Seamless Mask",
    defaults: {
      width: 1024,
      height: 1024,
      steps: 28,
      cfg: 6.5,
      sampler: "euler_ancestral",
      scheduler: "normal",
      denoise: 0.75,
      upscaleBy: 1.0,
      upscaleModel: "4x-AnimeSharp.pth",
      negativePrompt:
        "score_6_up, score_5_up, score_4_up, clipping, bad anatomy, deformed, extra limbs, extra fingers, signature, watermark, text, blurry, lowres",
    },
    outputNodeId: "17",
    buildGraph: (p) => {
      if (!p.sourceImageFilename || !p.maskImageFilename) {
        throw new Error("Please upload an image and paint a mask before running inpaint.");
      }
      const graph: Record<string, any> = {
        "1": { class_type: "LoadImage", inputs: { image: p.sourceImageFilename } },
        "7": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: p.checkpoint } },
        "8": { class_type: "CLIPSetLastLayer", inputs: { clip: ["7", 1], stop_at_clip_layer: -2 } },
        "9": { class_type: "DifferentialDiffusion", inputs: { model: ["7", 0], strength: 1.0 } },
        "10": { class_type: "CLIPTextEncode", inputs: { clip: ["8", 0], text: p.positivePrompt } },
        "11": { class_type: "CLIPTextEncode", inputs: { clip: ["8", 0], text: p.negativePrompt || "" } },
        "12": {
          class_type: "VAEEncodeTiled",
          inputs: { pixels: ["1", 0], vae: ["7", 2], tile_size: 512, overlap: 64, temporal_size: 64, temporal_overlap: 8 },
        },
        "14": {
          class_type: "KSampler",
          inputs: {
            model: ["9", 0],
            positive: ["10", 0],
            negative: ["11", 0],
            latent_image: ["13", 0],
            seed: safeSeed(p.seed),
            steps: p.steps,
            cfg: p.cfg,
            sampler_name: p.sampler,
            scheduler: p.scheduler,
            denoise: p.denoise || 0.75,
          },
        },
        "15": {
          class_type: "VAEDecodeTiled",
          inputs: { samples: ["14", 0], vae: ["7", 2], tile_size: 512, overlap: 64, temporal_size: 64, temporal_overlap: 8 },
        },
        "17": { class_type: "SaveImage", inputs: { images: ["16", 0], filename_prefix: "PonyV6XL_Repaired" } },
      };
      const { softMaskRef } = makeMaskBranchNodes(graph, p.maskImageFilename);
      graph["13"] = { class_type: "SetLatentNoiseMask", inputs: { samples: ["12", 0], mask: softMaskRef } };
      graph["16"] = {
        class_type: "ImageCompositeMasked",
        inputs: { destination: ["1", 0], source: ["15", 0], x: 0, y: 0, resize_source: true, mask: softMaskRef },
      };
      return graph;
    },
  },
];

// ============================================================================
// 5. BigLust v1.6 Workflows (01, 02, 03, 04)
// ============================================================================

const BIGLUST_NEGATIVE_DEFAULT =
  "lowres, bad anatomy, bad hands, text, error, missing fingers, extra fingers, extra digit, fewer digits, fused fingers, mutated hands, deformed face, cross-eyed, asymmetric eyes, cropped, worst quality, low quality, jpeg artifacts, signature, watermark, username, blurry";

const BIGLUST_WORKFLOWS: WorkflowDefinition[] = [
  {
    id: "biglust-01",
    family: "biglust",
    mode: "txt2img",
    numberLabel: "01",
    titleFa: "متن به عکس اصلی PAG",
    titleEn: "Main PAG txt2img",
    subtitleFa: "832×1216 → 1.3×",
    subtitleEn: "832×1216 → 1.3×",
    defaults: {
      width: 832,
      height: 1216,
      steps: 50,
      cfg: 5.5,
      sampler: "dpmpp_2m_sde",
      scheduler: "sgm_uniform",
      denoise: 0.4,
      upscaleBy: 1.3,
      upscaleModel: "4x-UltraSharp.pth",
      negativePrompt: BIGLUST_NEGATIVE_DEFAULT,
    },
    outputNodeId: "51",
    buildGraph: (p) => {
      const seed = safeSeed(p.seed);
      return {
        "142": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: p.checkpoint } },
        "129": { class_type: "CLIPSetLastLayer", inputs: { clip: ["142", 1], stop_at_clip_layer: -2 } },
        "82": {
          class_type: "PerturbedAttention",
          inputs: {
            model: ["142", 0],
            scale: 3.5,
            adaptive_scale: 0.0,
            unet_block: "output",
            unet_block_id: 0,
            sigma_start: -1.0,
            sigma_end: -1.0,
            rescale: 0.0,
            rescale_mode: "full",
          },
        },
        "6": { class_type: "CLIPTextEncode", inputs: { clip: ["129", 0], text: p.positivePrompt } },
        "7": { class_type: "CLIPTextEncode", inputs: { clip: ["129", 0], text: p.negativePrompt || "" } },
        "68": { class_type: "EmptyLatentImage", inputs: { width: p.width, height: p.height, batch_size: 1 } },
        "3": {
          class_type: "KSampler",
          inputs: {
            model: ["142", 0],
            positive: ["6", 0],
            negative: ["7", 0],
            latent_image: ["68", 0],
            seed,
            steps: p.steps,
            cfg: p.cfg,
            sampler_name: p.sampler,
            scheduler: p.scheduler,
            denoise: 1.0,
          },
        },
        "8": {
          class_type: "VAEDecodeTiled",
          inputs: { samples: ["3", 0], vae: ["142", 2], tile_size: 512, overlap: 64, temporal_size: 64, temporal_overlap: 8 },
        },
        "54": {
          class_type: "ImageScaleBy",
          inputs: { image: ["8", 0], upscale_method: "lanczos", scale_by: p.upscaleBy || 1.3 },
        },
        "53": {
          class_type: "VAEEncodeTiled",
          inputs: { pixels: ["54", 0], vae: ["142", 2], tile_size: 512, overlap: 64, temporal_size: 64, temporal_overlap: 8 },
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
            cfg: p.cfg,
            sampler_name: "deis",
            scheduler: "karras",
            denoise: p.denoise || 0.4,
          },
        },
        "52": {
          class_type: "VAEDecodeTiled",
          inputs: { samples: ["50", 0], vae: ["142", 2], tile_size: 512, overlap: 64, temporal_size: 64, temporal_overlap: 8 },
        },
        "51": { class_type: "SaveImage", inputs: { images: ["52", 0], filename_prefix: "BigLust_PAG" } },
      };
    },
  },
  {
    id: "biglust-02",
    family: "biglust",
    mode: "txt2img",
    numberLabel: "02",
    titleFa: "متن به عکس حرفه‌ای — اصلاح صورت، چشم و دست",
    titleEn: "Pro txt2img (Face + Eyes + Hand)",
    subtitleFa: "1.3× + PAG + 3 Detailers",
    subtitleEn: "1.3× + PAG + 3 Detailers",
    defaults: {
      width: 832,
      height: 1216,
      steps: 35,
      cfg: 5.0,
      sampler: "dpmpp_2m_sde",
      scheduler: "sgm_uniform",
      denoise: 0.4,
      upscaleBy: 1.3,
      upscaleModel: "4x-UltraSharp.pth",
      negativePrompt: BIGLUST_NEGATIVE_DEFAULT,
    },
    outputNodeId: "32",
    buildGraph: (p) => {
      const seed = safeSeed(p.seed);
      return {
        "1": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: p.checkpoint } },
        "2": { class_type: "CLIPSetLastLayer", inputs: { clip: ["1", 1], stop_at_clip_layer: -2 } },
        "3": { class_type: "EmptyLatentImage", inputs: { width: p.width, height: p.height, batch_size: 1 } },
        "4": { class_type: "CLIPTextEncode", inputs: { clip: ["2", 0], text: p.positivePrompt } },
        "5": { class_type: "CLIPTextEncode", inputs: { clip: ["2", 0], text: p.negativePrompt || "" } },
        "6": {
          class_type: "KSampler",
          inputs: {
            model: ["1", 0],
            positive: ["4", 0],
            negative: ["5", 0],
            latent_image: ["3", 0],
            seed,
            steps: p.steps,
            cfg: p.cfg,
            sampler_name: p.sampler,
            scheduler: p.scheduler,
            denoise: 1.0,
          },
        },
        "7": {
          class_type: "VAEDecodeTiled",
          inputs: { samples: ["6", 0], vae: ["1", 2], tile_size: 512, overlap: 64, temporal_size: 64, temporal_overlap: 8 },
        },
        "9": {
          class_type: "ImageScaleBy",
          inputs: { image: ["7", 0], upscale_method: "lanczos", scale_by: p.upscaleBy || 1.3 },
        },
        "10": {
          class_type: "VAEEncodeTiled",
          inputs: { pixels: ["9", 0], vae: ["1", 2], tile_size: 512, overlap: 64, temporal_size: 64, temporal_overlap: 8 },
        },
        "11": {
          class_type: "PerturbedAttention",
          inputs: {
            model: ["1", 0],
            scale: 3.5,
            adaptive_scale: 0.0,
            unet_block: "output",
            unet_block_id: 0,
            sigma_start: -1.0,
            sigma_end: -1.0,
            rescale: 0.0,
            rescale_mode: "full",
          },
        },
        "12": {
          class_type: "KSampler",
          inputs: {
            model: ["11", 0],
            positive: ["4", 0],
            negative: ["5", 0],
            latent_image: ["10", 0],
            seed,
            steps: 12,
            cfg: p.cfg,
            sampler_name: "deis",
            scheduler: "karras",
            denoise: p.denoise || 0.4,
          },
        },
        "13": {
          class_type: "VAEDecodeTiled",
          inputs: { samples: ["12", 0], vae: ["1", 2], tile_size: 512, overlap: 64, temporal_size: 64, temporal_overlap: 8 },
        },
        "15": { class_type: "UltralyticsDetectorProvider", inputs: { model_name: "bbox/face_yolov9c.pt" } },
        "16": {
          class_type: "CLIPTextEncode",
          inputs: { clip: ["2", 0], text: "detailed realistic face, natural skin texture, pores, symmetrical face, sharp focus" },
        },
        "17": { class_type: "ConditioningConcat", inputs: { conditioning_to: ["4", 0], conditioning_from: ["16", 0] } },
        "18": {
          class_type: "FaceDetailer",
          inputs: makeFaceDetailerInputs({
            image: ["13", 0],
            model: ["11", 0],
            clip: ["2", 0],
            vae: ["1", 2],
            positive: ["17", 0],
            negative: ["5", 0],
            bboxDetector: ["15", 0],
            seed,
            steps: 20,
            cfg: Math.min(6.0, p.cfg + 0.5),
            sampler: "dpmpp_2m",
            scheduler: "karras",
            denoise: 0.35,
            feather: 10,
            bboxThreshold: 0.45,
            bboxDilation: 15,
            bboxCropFactor: 2.5,
            noiseMaskFeather: 20,
          }),
        },
        "19": { class_type: "UltralyticsDetectorProvider", inputs: { model_name: "segm/Anzhc_Eyes_seg_hd.pt" } },
        "20": {
          class_type: "CLIPTextEncode",
          inputs: { clip: ["2", 0], text: "intricate detailed realistic eyes, sharp symmetrical irises, crisp pupils, natural eyelashes, looking at camera" },
        },
        "21": { class_type: "ConditioningConcat", inputs: { conditioning_to: ["4", 0], conditioning_from: ["20", 0] } },
        "22": {
          class_type: "CLIPTextEncode",
          inputs: { clip: ["2", 0], text: "cross-eyed, misaligned pupils, deformed eyes, asymmetric eyes, lazy eye, blurry eyes, bloodshot" },
        },
        "23": { class_type: "ConditioningConcat", inputs: { conditioning_to: ["5", 0], conditioning_from: ["22", 0] } },
        "24": {
          class_type: "FaceDetailer",
          inputs: makeFaceDetailerInputs({
            image: ["18", 0],
            model: ["11", 0],
            clip: ["2", 0],
            vae: ["1", 2],
            positive: ["21", 0],
            negative: ["23", 0],
            bboxDetector: ["19", 0],
            segmDetector: ["19", 1],
            seed,
            steps: 20,
            cfg: p.cfg,
            sampler: "dpmpp_2m",
            scheduler: "karras",
            denoise: 0.28,
            feather: 8,
            bboxThreshold: 0.4,
            bboxDilation: 12,
            bboxCropFactor: 2.0,
            noiseMaskFeather: 15,
          }),
        },
        "25": { class_type: "UltralyticsDetectorProvider", inputs: { model_name: "bbox/hand_yolov9c.pt" } },
        "26": {
          class_type: "CLIPTextEncode",
          inputs: { clip: ["2", 0], text: "detailed realistic hands, five fingers, natural joints, clean fingernails, correct anatomy, sharp focus" },
        },
        "27": { class_type: "ConditioningConcat", inputs: { conditioning_to: ["4", 0], conditioning_from: ["26", 0] } },
        "28": {
          class_type: "CLIPTextEncode",
          inputs: {
            clip: ["2", 0],
            text: "extra fingers, six fingers, fewer fingers, missing fingers, fused fingers, webbed fingers, mutated hands, deformed hands, poorly drawn hands, extra digit, twisted wrist, bad anatomy, blurry",
          },
        },
        "29": { class_type: "ConditioningConcat", inputs: { conditioning_to: ["5", 0], conditioning_from: ["28", 0] } },
        "30": {
          class_type: "FaceDetailer",
          inputs: makeFaceDetailerInputs({
            image: ["24", 0],
            model: ["11", 0],
            clip: ["2", 0],
            vae: ["1", 2],
            positive: ["27", 0],
            negative: ["29", 0],
            bboxDetector: ["25", 0],
            seed,
            steps: 22,
            cfg: p.cfg,
            sampler: "dpmpp_2m",
            scheduler: "karras",
            denoise: 0.42,
            feather: 12,
            bboxThreshold: 0.38,
            bboxDilation: 20,
            bboxCropFactor: 3.0,
            noiseMaskFeather: 20,
          }),
        },
        "31": {
          class_type: "Image Film Grain",
          inputs: { image: ["30", 0], strength: 0.03, grain_size: 1.0, color: 0.0, seed: 1 },
        },
        "32": { class_type: "SaveImage", inputs: { images: ["31", 0], filename_prefix: "BigLust_Pro" } },
      };
    },
  },
  {
    id: "biglust-03",
    family: "biglust",
    mode: "inpaint",
    numberLabel: "03",
    titleFa: "تعمیر و اصلاح موضعی عکس",
    titleEn: "Inpaint Repair (Mask)",
    subtitleFa: "1:1 هم‌اندازه",
    subtitleEn: "1:1 Seamless Mask",
    defaults: {
      width: 1024,
      height: 1024,
      steps: 25,
      cfg: 5.0,
      sampler: "dpmpp_2m",
      scheduler: "karras",
      denoise: 0.72,
      upscaleBy: 1.0,
      upscaleModel: "4x-UltraSharp.pth",
      negativePrompt: BIGLUST_NEGATIVE_DEFAULT,
    },
    outputNodeId: "17",
    buildGraph: (p) => {
      if (!p.sourceImageFilename || !p.maskImageFilename) {
        throw new Error("Please upload an image and paint a mask before running inpaint.");
      }
      const graph: Record<string, any> = {
        "1": { class_type: "LoadImage", inputs: { image: p.sourceImageFilename } },
        "7": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: p.checkpoint } },
        "8": { class_type: "CLIPSetLastLayer", inputs: { clip: ["7", 1], stop_at_clip_layer: -2 } },
        "9": { class_type: "DifferentialDiffusion", inputs: { model: ["7", 0], strength: 1.0 } },
        "10": { class_type: "CLIPTextEncode", inputs: { clip: ["8", 0], text: p.positivePrompt } },
        "11": { class_type: "CLIPTextEncode", inputs: { clip: ["8", 0], text: p.negativePrompt || "" } },
        "12": {
          class_type: "VAEEncodeTiled",
          inputs: { pixels: ["1", 0], vae: ["7", 2], tile_size: 512, overlap: 64, temporal_size: 64, temporal_overlap: 8 },
        },
        "14": {
          class_type: "KSampler",
          inputs: {
            model: ["9", 0],
            positive: ["10", 0],
            negative: ["11", 0],
            latent_image: ["13", 0],
            seed: safeSeed(p.seed),
            steps: p.steps,
            cfg: p.cfg,
            sampler_name: p.sampler,
            scheduler: p.scheduler,
            denoise: p.denoise || 0.72,
          },
        },
        "15": {
          class_type: "VAEDecodeTiled",
          inputs: { samples: ["14", 0], vae: ["7", 2], tile_size: 512, overlap: 64, temporal_size: 64, temporal_overlap: 8 },
        },
        "17": { class_type: "SaveImage", inputs: { images: ["16", 0], filename_prefix: "BigLust_Repaired" } },
      };
      const { softMaskRef } = makeMaskBranchNodes(graph, p.maskImageFilename);
      graph["13"] = { class_type: "SetLatentNoiseMask", inputs: { samples: ["12", 0], mask: softMaskRef } };
      graph["16"] = {
        class_type: "ImageCompositeMasked",
        inputs: { destination: ["1", 0], source: ["15", 0], x: 0, y: 0, resize_source: true, mask: softMaskRef },
      };
      return graph;
    },
  },
  {
    id: "biglust-04",
    family: "biglust",
    mode: "upscale",
    numberLabel: "04",
    titleFa: "افزایش کیفیت و ۲برابر کردن واقع‌گرایانه",
    titleEn: "Realistic Upscale",
    subtitleFa: "2× · Skin & Detail",
    subtitleEn: "2× · Skin & Detail",
    defaults: {
      width: 1024,
      height: 1024,
      steps: 20,
      cfg: 5.0,
      sampler: "dpmpp_2m",
      scheduler: "karras",
      denoise: 0.28,
      upscaleBy: 2.0,
      upscaleModel: "4x-UltraSharp.pth",
      negativePrompt:
        "smooth skin, plastic, airbrushed, CGI, illustration, cartoon, anime, 3d render, blurry, lowres, jpeg artifacts, watermark, text, deformed, bad anatomy",
    },
    outputNodeId: "10",
    buildGraph: (p) => {
      if (!p.sourceImageFilename) {
        throw new Error("Please upload an image to upscale.");
      }
      const posText =
        p.positivePrompt.trim() ||
        "RAW photo, sharp focus, intricate natural skin texture, pores, fine details, natural lighting, high resolution";
      return {
        "1": { class_type: "LoadImage", inputs: { image: p.sourceImageFilename } },
        "3": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: p.checkpoint } },
        "4": { class_type: "CLIPSetLastLayer", inputs: { clip: ["3", 1], stop_at_clip_layer: -2 } },
        "5": { class_type: "CLIPTextEncode", inputs: { clip: ["4", 0], text: posText } },
        "6": { class_type: "CLIPTextEncode", inputs: { clip: ["4", 0], text: p.negativePrompt || "" } },
        "7": { class_type: "UpscaleModelLoader", inputs: { model_name: p.upscaleModel || "4x-UltraSharp.pth" } },
        "8": {
          class_type: "UltimateSDUpscale",
          inputs: {
            image: ["1", 0],
            model: ["3", 0],
            positive: ["5", 0],
            negative: ["6", 0],
            vae: ["3", 2],
            upscale_by: p.upscaleBy || 2.0,
            seed: safeSeed(p.seed),
            steps: p.steps,
            cfg: p.cfg,
            sampler_name: p.sampler,
            scheduler: p.scheduler,
            denoise: p.denoise || 0.28,
            upscale_model: ["7", 0],
            mode_type: "Chess",
            tile_width: 768,
            tile_height: 768,
            mask_blur: 16,
            tile_padding: 64,
            seam_fix_mode: "Half Tile",
            seam_fix_denoise: Math.min(0.18, p.denoise || 0.28),
            seam_fix_width: 64,
            seam_fix_mask_blur: 16,
            seam_fix_padding: 32,
            force_uniform_tiles: true,
            tiled_decode: true,
            batch_size: 1,
          },
        },
        "9": {
          class_type: "Image Film Grain",
          inputs: { image: ["8", 0], strength: 0.03, grain_size: 1.0, color: 0.0, seed: 1 },
        },
        "10": { class_type: "SaveImage", inputs: { images: ["9", 0], filename_prefix: "BigLust_Upscale_2x" } },
      };
    },
  },
];

export const ALL_WORKFLOWS: WorkflowDefinition[] = [...PONY_WORKFLOWS, ...BIGLUST_WORKFLOWS];

export function getWorkflowsForFamily(family: WorkflowFamily): WorkflowDefinition[] {
  return ALL_WORKFLOWS.filter((w) => w.family === family);
}

export function getWorkflowById(id: string): WorkflowDefinition | undefined {
  return ALL_WORKFLOWS.find((w) => w.id === id);
}
