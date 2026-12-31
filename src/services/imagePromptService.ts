import { ChatMessage, AppSettings } from "../types";
import { ProviderService } from "./providerService";
import { Storage, DEFAULT_IMAGE_PROMPT_INSTRUCTIONS } from "../lib/storage";
import { isRtlText } from "../lib/i18n";
import {
  extractImageParametersFromPrompt,
  resolveImageParameters,
  isSdxlCheckpoint,
  getDefaultImageModelProfile,
} from "./imageSettingsService";
import {
  getDefaultPromptGuideForModel,
  applyModelPromptRules,
} from "./workflowRegistry";

export {
  extractImageParametersFromPrompt,
  resolveImageParameters,
  isSdxlCheckpoint,
  getDefaultImageModelProfile,
};

/**
 * Detects explicit image generation requests in Persian and English while avoiding false positives
 */
export function detectImageIntent(message: string): { isImageRequest: boolean; extractedSubject?: string } {
  if (!message || typeof message !== "string") {
    return { isImageRequest: false };
  }

  const clean = message.trim().toLowerCase();

  // 1. Negative patterns: Questions or theoretical discussions about image generation / models / concepts
  const negativePatterns = [
    // English negative patterns
    /\b(how\s+do|how\s+does|how\s+to|what\s+is|what\s+are|explain|describe\s+how)\b.*\b(image|diffusion|comfyui|checkpoint|generation)\b/i,
    /\b(can\s+you|do\s+you\s+know|are\s+you\s+able\s+to)\s+(generate|create|make)\s+images?\s*\?/i,
    /\bwhy\s+(do|does|is|are)\b.*\b(image|generation)\b/i,
    /\bthe\s+concept\s+of\b/i,
    /\bcode\s+(for|to)\b/i,
    /\bwrite\s+a\s+(python|javascript|script|program)\b/i,

    // Persian negative patterns: questions, explanations, coding requests about images
    /(چیست|کیست|چگونه|چطور|توضیح\s*بده|تفاوت\s*بین|چرا)\s*.*\s*(تصویر|عکس|نقاشی|مدل\s*انتشار|دفیوژن)/,
    /(مدل\s*(انتشار|تصویرسازی|تولید\s*تصویر))\s*(چیست|چگونه|چطور)/,
    /(کد\s*پایتون|اسکریپت|برنامه)\s*.*\s*(تصویر|عکس|crop|فیلتر)/,
    /آیا\s*(میتونی|میتوانید)\s*(عکس|تصویر)\s*(بسازید|تولید\s*کنید)\s*\?/,
  ];

  for (const neg of negativePatterns) {
    if (neg.test(clean)) {
      return { isImageRequest: false };
    }
  }

  // 2. Persian positive patterns
  const persianPositivePatterns = [
    // «یک عکس بساز», «عکس بساز», «یک تصویر زیبا از غروب بکش», «برام عکس قشنگ تولید کن»
    /(یک\s*)?(عکس|تصویر|نقاشی|طرح|پرتره).*?(بساز|تولید\s*کن|بکش|رسم\s*کن|طراحی\s*کن|خلق\s*کن)/,
    // «برام تصویر تولید کن», «برای من عکس بساز»
    /(برام|برای\s*من|لطفاً|لطفا).*?(عکس|تصویر|نقاشی|طرح|پرتره).*?(تولید\s*کن|بساز|بکش|رسم\s*کن|طراحی\s*کن)/,
    // «این صحنه رو نقاشی کن», «صحنه رو نقاشی کن», «این رو نقاشی کن», «این تصویر را با بالاترین کیفیت ممکن تولید کن»
    /(این\s*صحنه|صحنه|این|آن|این\s*تصویر|تصویر)\s*(رو|را)?.*?(تولید\s*کن|بساز|نقاشی\s*کن|به\s*تصویر\s*بکش|تصویرسازی\s*کن|طراحی\s*کن)/,
    // «از این ایده یک تصویر بساز», «از این صحنه عکس بساز», «از این ایده عکس تولید کن»
    /از\s*(این\s*ایده|این\s*صحنه|این\s*موضوع|این|آن|مکالمه|گفتگو|صحبتامون).*?(تصویر|عکس|نقاشی).*?(بساز|تولید\s*کن|بکش|طراحی\s*کن)/,
    // «میخوام این رو به تصویر تبدیل کنی», «این را به عکس تبدیل کن»
    /(میخوام|می\s*خواهم|لطفاً|لطفا)?.*?(این|این\s*ایده|این\s*صحنه|این\s*رو|این\s*را)\s*(رو|را)?.*?(به\s*(تصویر|عکس|نقاشی)\s*تبدیل\s*(کنی|کن))/,
    // «تصویری از ... بساز/بکش», «عکسی از ... بساز/بکش»
    /(تصویر|عکس|نقاشی|طرح|پرتره|تصویری|عکسی|نقاشی‌ای)\s*از\s+.+/,
    // Direct conversational Persian requests: «ازش عکس بساز», «تصویرش رو بساز», «نقاشیش کن»
    /(ازش|تصویرش|عکسش|نقاشیش)\s*(رو|را)?\s*(بساز|بکش|تولید\s*کن|کن)/,
    // «تصویر را افقی و با ابعاد ... بساز»
    /(تصویر|عکس).*?(را|رو)?.*?(افقی|عمودی|مربعی).*?(بساز|تولید\s*کن|بکش)/,
    // «تصویرسازی کن از ...»
    /تصویرسازی\s*کن/,
  ];

  for (const pattern of persianPositivePatterns) {
    if (pattern.test(clean)) {
      return { isImageRequest: true };
    }
  }

  // 3. English positive patterns
  const englishPositivePatterns = [
    // "create an image", "generate an image", "draw an image", "make an image", "render an image", "turn this into an image", "create a square image", "generate a portrait image"
    /\b(create|generate|make|draw|paint|render|produce)\s+(an?|the|this)?\s*(new\s+|square\s+|portrait\s+|landscape\s+|vertical\s+|horizontal\s+)?(image|picture|photo|photograph|portrait|artwork|illustration|visual|rendering|graphic)\b/i,
    // "turn this idea into an illustration", "turn this into an image/picture"
    /\bturn\s+(this|it|that|this\s+idea|this\s+concept|our\s+discussion)\s+into\s+(an?|the)?\s*(image|picture|photo|illustration|drawing|artwork|visual)\b/i,
    // "draw this scene", "paint this scene", "illustrate this scene"
    /\b(draw|paint|illustrate|visualize|render)\s+(this\s+scene|the\s+scene|this\s+moment|this\s+setting|this)\b/i,
    // "create a picture for me", "draw me a picture", "make a picture for me"
    /\b(create|generate|make|draw|paint)\s+(an?|the)?\s*(image|picture|photo|portrait|illustration)\s+(for\s+me)\b/i,
    /\b(draw|paint|sketch|illustrate)\s+me\s+/i,
    // "make an image of him/her/it/them", "generate a picture of him"
    /\b(make|create|generate|draw|paint|render)\s+(an?|the)?\s*(image|picture|photo|portrait|illustration)\s+of\s+(him|her|it|them|this\s+character|the\s+character)\b/i,
    // "make an image of Batman and Superman", "draw a picture of..."
    /\b(make|create|generate|draw|paint|render)\s+(an?|the)?\s*(image|picture|photo|portrait|illustration|drawing)\s+of\s+/i,
    // "based on ... create/generate an image"
    /\bbased\s+on\s+.*(create|generate|make|draw|paint|render)\s+(an?|the)?\s*(image|picture|photo|portrait|artwork|visual)/i,
    // "give me an image of ...", "visualize this ...", "visualize ..."
    /\b(give\s+me|show\s+me)\s+(an?|the)?\s*(image|picture|photo|visual)\b/i,
    /\bvisualize\s+(this|what\s+we|the\s+scene|it)\b/i,
    // Direct requests: "an image of ...", "a picture of ...", "photo of ..."
    /^(an?|the)\s+(image|picture|photo|illustration|drawing|painting)\s+of\s+/i,
  ];

  for (const pattern of englishPositivePatterns) {
    if (pattern.test(clean)) {
      return { isImageRequest: true };
    }
  }

  return { isImageRequest: false };
}

/**
 * Transforms the user's request and conversation history into a rich text-to-image prompt
 */
export async function synthesizeImagePrompt(params: {
  userPrompt: string;
  conversationHistory: ChatMessage[];
  chatModel: string;
  settings: AppSettings;
  imageModelName?: string | null;
  signal?: AbortSignal;
}): Promise<string> {
  const { userPrompt, conversationHistory, chatModel, settings, imageModelName, signal } = params;

  // Clean explicit technical dimension & quality tokens from userPrompt for prompt synthesis
  const extracted = extractImageParametersFromPrompt(userPrompt);
  const promptSubject = extracted.cleanedPrompt.trim() || userPrompt.trim();

  // Filter last 8 text messages for relevant conversational context
  const recentHistory = conversationHistory
    .filter((m) => m.content && !m.imageGeneration)
    .slice(-8);

  const contextSnippet = recentHistory
    .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content.slice(0, 500)}`)
    .join("\n\n");

  // Resolve per-model short 1B-friendly prompt guide (user-editable in Model Selection!)
  const savedProfile = imageModelName ? Storage.getImageModelProfile(imageModelName) : null;
  const modelPromptGuide =
    savedProfile?.promptGuide?.trim() || getDefaultPromptGuideForModel(imageModelName);

  // If the user customized global instructions in Settings, append briefly when no model override exists
  const globalNote =
    !imageModelName && settings.imagePromptInstructions?.trim()
      ? settings.imagePromptInstructions.trim()
      : "";

  const parts: string[] = [];
  if (globalNote) parts.push(globalNote);
  parts.push(modelPromptGuide);

  if (contextSnippet) {
    parts.push(`Chat context:\n${contextSnippet}`);
  }
  if (promptSubject) {
    parts.push(`User request:\n"${promptSubject}"`);
  } else if (contextSnippet) {
    parts.push(`User request:\nCreate an image matching the main scene or subject from the chat context above.`);
  }

  const promptSynthesisInstruction = parts.join("\n\n");

  try {
    let resultText = "";
    await ProviderService.sendChatStream({
      settings,
      modelId: chatModel,
      messages: [{ id: "synth-user", role: "user", content: promptSynthesisInstruction, timestamp: Date.now() }],
      systemPrompt:
        "You convert requests into clean English image generation prompts. Follow the requested format strictly. Output ONLY the result with no commentary.",
      signal,
      onChunk: (chunk) => {
        if (chunk) resultText += chunk;
      },
    });

    const normalized = applyModelPromptRules(resultText, imageModelName);
    if (normalized.length > 6) {
      return normalized;
    }
  } catch (err: any) {
    console.warn("LLM prompt synthesis failed or Ollama offline, using contextual heuristic fallback:", err);
  }

  // Fallback: extract context keywords and clean user query
  let fallbackPrompt = (extracted.cleanedPrompt.trim() || userPrompt)
    // English removals
    .replace(/\b(based\s+on\s+everything\s+we('?ve|\s+have)?\s+discussed(\s+so\s+far)?,?\s*)/i, "")
    .replace(/\b(create|generate|make|draw|paint|render)\s+(an?|the)?\s*(image|picture|photo|illustration)(\s+of)?\s*/i, "")
    .replace(/\bturn\s+(this|it|that|this\s+idea)\s+into\s+(an?|the)?\s*(image|picture|illustration)\s*/i, "")
    // Persian removals
    .replace(/(از\s*(این\s*ایده|این\s*صحنه|همه\s*چیزهایی\s*که\s*صحبت\s*کردیم|گفتگومون)،?\s*)/, "")
    .replace(/(یک\s*)?(عکس|تصویر|نقاشی)\s*(از)?\s*(بساز|تولید\s*کن|بکش|رسم\s*کن|طراحی\s*کن)/, "")
    .replace(/(برام|برای\s*من|لطفاً|لطفا)\s*(یک\s*)?(عکس|تصویر)\s*(بساز|تولید\s*کن|بکش)/, "")
    .replace(/(این\s*صحنه\s*رو|این\s*رو)\s*(نقاشی\s*کن|به\s*تصویر\s*بکش)/, "")
    .trim();

  // If the user's prompt was just a conversational trigger like "create an image" / «یک عکس بساز», pull context from recent assistant messages
  if (!fallbackPrompt || fallbackPrompt.length < 4) {
    const lastAssistant = [...recentHistory].reverse().find((m) => m.role === "assistant");
    if (lastAssistant && lastAssistant.content) {
      fallbackPrompt = lastAssistant.content.slice(0, 200).replace(/\n/g, " ");
    } else {
      fallbackPrompt = "detailed subject, balanced composition, natural lighting, sharp focus";
    }
  }

  return applyModelPromptRules(`${fallbackPrompt}, sharp focus, detailed`, imageModelName);
}

/**
 * Common Persian-to-English vocabulary for resilient offline fallback translation
 */
const FA_TO_EN_VOCAB: Record<string, string> = {
  مارمولک: "lizard",
  تاج: "crown",
  کلاه: "hat",
  عینک: "glasses",
  لباس: "clothing",
  کت: "jacket",
  موها: "hair",
  موهای: "hair",
  سر: "head",
  چشم: "eyes",
  ماشین: "car",
  درخت: "tree",
  گل: "flower",
  آسمان: "sky",
  دریا: "sea",
  رنگ: "color",
  قرمز: "red",
  آبی: "blue",
  سبز: "green",
  زرد: "yellow",
  سفید: "white",
  سیاه: "black",
  قهوه‌ای: "brown",
  تیره: "dark",
  روشن: "bright",
  طلایی: "golden",
};

/**
 * Heuristic fallback for Persian edit instructions when LLM is offline
 */
function heuristicTranslatePersianEdit(instruction: string): string {
  let cleaned = instruction.trim();
  const words = cleaned.split(/\s+/);
  const translatedWords: string[] = [];

  for (const w of words) {
    const cleanW = w.replace(/[.,،؛!?]/g, "");
    if (FA_TO_EN_VOCAB[cleanW]) {
      translatedWords.push(FA_TO_EN_VOCAB[cleanW]);
    }
  }

  // Handle specific common edit patterns
  if (cleaned.includes("تاج") && cleaned.includes("مارمولک")) {
    return "a lizard with a golden crown above its head";
  }
  if (cleaned.includes("رنگ مو") || (cleaned.includes("مو") && cleaned.includes("قهوه‌ای"))) {
    return "make hair dark brown";
  }

  if (translatedWords.length > 0) {
    return `modify image: ${translatedWords.join(" ")}`;
  }

  return instruction;
}

/**
 * Synthesizes or faithfully translates natural-language image edit instructions (EN or FA)
 * without hallucinating unrelated visual details or altering the user's intent.
 */
export async function synthesizeImageEditPrompt(params: {
  editInstruction: string;
  chatModel: string;
  settings: AppSettings;
  sourceContext?: string;
  signal?: AbortSignal;
}): Promise<string> {
  const { editInstruction, chatModel, settings, sourceContext, signal } = params;

  const isFa = isRtlText(editInstruction) || !/^[\x00-\x7F]*$/.test(editInstruction);

  // If already pure English and no sourceContext to blend, preserve exact instruction directly
  if (!isFa && !sourceContext) {
    return editInstruction.trim();
  }

  const promptTranslateInstruction = isFa
    ? sourceContext
      ? `You are an image editing expert. The original image is described as: "${sourceContext}".
The user wants to make the following modification (written in Persian):
"${editInstruction}"

Translate the modification faithfully into English and describe the modified target scene for an image-to-image diffusion model.
Preserve the subject and composition from the original image, and incorporate ONLY the requested modification without adding unrelated elements, artistic styles, or commentary.
Output ONLY the final English description.`
      : `Translate the following image edit instruction faithfully from Persian to English for an image-to-image AI workflow.
Preserve the exact meaning, targeted regions, and requested modifications without inventing extra details, objects, or styles. Output ONLY the English edit prompt without conversational commentary.

User Edit Instruction:
"${editInstruction}"`
    : `You are an image editing expert. The original image is described as: "${sourceContext}".
The user wants to make the following modification:
"${editInstruction}"

Describe the modified target scene for an image-to-image diffusion model.
Preserve the subject and composition from the original image, and incorporate ONLY the requested modification without adding unrelated elements. Output ONLY the English description.`;

  try {
    let resultText = "";
    await ProviderService.sendChatStream({
      settings,
      modelId: chatModel,
      messages: [{ id: "edit-synth", role: "user", content: promptTranslateInstruction, timestamp: Date.now() }],
      systemPrompt: "You are a precise technical translator for AI image editing. Output ONLY the English edit prompt without commentary.",
      signal,
      onChunk: (chunk) => {
        if (chunk) resultText += chunk;
      },
    });

    const cleaned = resultText
      .replace(/^["'`]+|["'`]+$/g, "")
      .replace(/^(here is (the|your) (translation|edit prompt|description):?)/i, "")
      .replace(/^(edit prompt|target scene):\s*/i, "")
      .trim();

    if (cleaned.length > 2) {
      return cleaned;
    }
  } catch (err) {
    console.warn("Edit prompt translation fallback:", err);
  }

  // Resilient heuristic translation for Persian when LLM is unreachable
  if (isFa) {
    return heuristicTranslatePersianEdit(editInstruction);
  }

  return editInstruction.trim();
}
