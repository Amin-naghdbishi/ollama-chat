import { Language } from "./i18n";

export type SlashCommandCategory = "image" | "chat" | "model" | "search" | "writing";

export interface SlashCommandOption {
  value: string;
  labelEn: string;
  labelFa: string;
  descriptionEn: string;
  descriptionFa: string;
}

export interface SlashCommandDefinition {
  id: string;
  name: string; // without leading slash, e.g. "aimage"
  aliases?: string[];
  category: SlashCommandCategory;
  titleEn: string;
  titleFa: string;
  descriptionEn: string;
  descriptionFa: string;
  /** True if the command runs immediately with no arguments when selected with Enter */
  instant?: boolean;
  /** Optional hint shown next to the command name in the popup, e.g. "<prompt>" */
  argHintEn?: string;
  argHintFa?: string;
  /** Sub-options displayed in the popup after typing the command + space */
  options?: SlashCommandOption[];
}

export const SLASH_CATEGORY_LABELS: Record<SlashCommandCategory, { en: string; fa: string }> = {
  image: { en: "Image generation", fa: "تولید تصویر" },
  chat: { en: "Chat & context", fa: "گفتگو و کانتکست" },
  model: { en: "Model & mode", fa: "مدل و حالت تفکر" },
  search: { en: "Search & memory", fa: "جستجو و حافظه" },
  writing: { en: "Writing helpers", fa: "کمک‌یارهای متنی" },
};

export const SLASH_COMMANDS: SlashCommandDefinition[] = [
  // 1. Image generation
  {
    id: "aimage",
    name: "aimage",
    aliases: ["ai", "autoimg"],
    category: "image",
    titleEn: "AI-assisted image",
    titleFa: "ساخت تصویر هوشمند",
    descriptionEn: "LLM combines your default instructions + prompt for the image model",
    descriptionFa: "مدل متنی پیام را با پرامپت پیش‌فرض ترکیب کرده و به تصویرساز می‌دهد",
    instant: false,
    argHintEn: "<description>",
    argHintFa: "<توضیح تصویر>",
  },
  {
    id: "image",
    name: "image",
    aliases: ["img", "draw"],
    category: "image",
    titleEn: "Direct image",
    titleFa: "ساخت تصویر مستقیم",
    descriptionEn: "Send your exact text directly to the image model",
    descriptionFa: "ارسال مستقیم متن شما بدون تغییر به مدل تصویرساز",
    instant: false,
    argHintEn: "<exact prompt>",
    argHintFa: "<پرامپت مستقیم>",
  },
  {
    id: "size",
    name: "size",
    aliases: ["res", "dim"],
    category: "image",
    titleEn: "Image size",
    titleFa: "ابعاد تصویر",
    descriptionEn: "Set default width and height for generated images",
    descriptionFa: "تنظیم عرض و ارتفاع پیش‌فرض تولید تصویر",
    instant: false,
    argHintEn: "<W>x<H>",
    argHintFa: "<عرض>x<ارتفاع>",
    options: [
      { value: "1024x1024", labelEn: "1024×1024", labelFa: "1024×1024", descriptionEn: "Square (1:1)", descriptionFa: "مربعی (1:1)" },
      { value: "832x1216", labelEn: "832×1216", labelFa: "832×1216", descriptionEn: "Portrait (2:3)", descriptionFa: "عمودی (2:3)" },
      { value: "1216x832", labelEn: "1216×832", labelFa: "1216×832", descriptionEn: "Landscape (3:2)", descriptionFa: "افقی (3:2)" },
      { value: "768x1024", labelEn: "768×1024", labelFa: "768×1024", descriptionEn: "Tall portrait (3:4)", descriptionFa: "عمودی (3:4)" },
      { value: "1280x720", labelEn: "1280×720", labelFa: "1280×720", descriptionEn: "Widescreen (16:9)", descriptionFa: "عریض (16:9)" },
    ],
  },
  {
    id: "studio",
    name: "studio",
    aliases: ["panel", "ws"],
    category: "image",
    titleEn: "Image studio panel",
    titleFa: "پنل اختصاصی عکس",
    descriptionEn: "Open the right-side workflow panel (Pony & BigLust, upscale, mask inpaint)",
    descriptionFa: "باز کردن پنل سمت راست ورکفلوهای Pony و BigLust (ساخت، آپ‌اسکیل، ماسک)",
    instant: true,
  },

  // 2. Chat & context
  {
    id: "new",
    name: "new",
    aliases: ["newchat"],
    category: "chat",
    titleEn: "New chat",
    titleFa: "گفتگوی جدید",
    descriptionEn: "Start a fresh conversation",
    descriptionFa: "شروع یک گفتگوی تازه",
    instant: true,
  },
  {
    id: "clear",
    name: "clear",
    category: "chat",
    titleEn: "Clear chat",
    titleFa: "پاک کردن پیام‌ها",
    descriptionEn: "Remove all messages in this chat (with confirmation)",
    descriptionFa: "پاک کردن پیام‌های گفتگوی فعلی (با تأیید)",
    instant: true,
  },
  {
    id: "compact",
    name: "compact",
    category: "chat",
    titleEn: "Compact context",
    titleFa: "فشرده‌سازی کانتکست",
    descriptionEn: "Summarize older turns to free up context space",
    descriptionFa: "فشرده‌سازی دستی گفتگو برای آزاد کردن فضا",
    instant: true,
  },
  {
    id: "context",
    name: "context",
    aliases: ["ctx"],
    category: "chat",
    titleEn: "Context manager",
    titleFa: "مدیریت حافظه و کانتکست",
    descriptionEn: "Open the context and memory inspector",
    descriptionFa: "باز کردن صفحه مدیریت حافظه و کانتکست",
    instant: true,
  },

  // 3. Model & thinking
  {
    id: "model",
    name: "model",
    aliases: ["models"],
    category: "model",
    titleEn: "Switch model",
    titleFa: "انتخاب مدل",
    descriptionEn: "Open the chat and image model picker",
    descriptionFa: "باز کردن صفحه انتخاب مدل متنی و تصویرساز",
    instant: true,
  },
  {
    id: "think",
    name: "think",
    aliases: ["thinking"],
    category: "model",
    titleEn: "Thinking mode",
    titleFa: "حالت تفکر مدل",
    descriptionEn: "Set reasoning mode: auto, on, or off",
    descriptionFa: "تنظیم حالت تفکر روی خودکار، روشن یا خاموش",
    instant: false,
    argHintEn: "<auto|on|off>",
    argHintFa: "<auto|on|off>",
    options: [
      { value: "auto", labelEn: "auto", labelFa: "auto", descriptionEn: "Balanced automatic mode", descriptionFa: "حالت خودکار و متعادل" },
      { value: "on", labelEn: "on", labelFa: "on", descriptionEn: "Deeper reasoning before replying", descriptionFa: "استدلال عمیق‌تر قبل از پاسخ" },
      { value: "off", labelEn: "off", labelFa: "off", descriptionEn: "Fastest direct answers", descriptionFa: "سریع‌ترین پاسخ مستقیم" },
    ],
  },
  {
    id: "fast",
    name: "fast",
    category: "model",
    titleEn: "Fast mode",
    titleFa: "حالت سریع",
    descriptionEn: "Turn off deep thinking for instant replies",
    descriptionFa: "خاموش کردن تفکر عمیق برای پاسخ سریع‌تر",
    instant: true,
  },

  // 4. Search & memory
  {
    id: "search",
    name: "search",
    aliases: ["find"],
    category: "search",
    titleEn: "Search chats",
    titleFa: "جستجو در گفتگوها",
    descriptionEn: "Find messages across all conversations",
    descriptionFa: "جستجوی عبارت در کل تاریخچه گفتگوها",
    instant: false,
    argHintEn: "<query>",
    argHintFa: "<عبارت جستجو>",
  },
  {
    id: "memories",
    name: "memories",
    aliases: ["memory", "mem"],
    category: "search",
    titleEn: "Search memories",
    titleFa: "جستجو در حافظه",
    descriptionEn: "Browse saved long-term memories",
    descriptionFa: "باز کردن جستجو در حافظه‌های ذخیره‌شده",
    instant: true,
  },

  // 5. Writing helpers
  {
    id: "summarize",
    name: "summarize",
    aliases: ["sum"],
    category: "writing",
    titleEn: "Summarize",
    titleFa: "خلاصه‌سازی",
    descriptionEn: "Summarize pasted text or the last assistant message",
    descriptionFa: "خلاصه کردن متن واردشده یا آخرین پاسخ دستیار",
    instant: false,
    argHintEn: "[text]",
    argHintFa: "[متن دلخواه]",
  },
  {
    id: "translate",
    name: "translate",
    aliases: ["tr"],
    category: "writing",
    titleEn: "Translate",
    titleFa: "ترجمه سریع",
    descriptionEn: "Translate seamlessly between Persian and English",
    descriptionFa: "ترجمه روان بین فارسی و انگلیسی",
    instant: false,
    argHintEn: "<text>",
    argHintFa: "<متن>",
  },
  {
    id: "explain",
    name: "explain",
    category: "writing",
    titleEn: "Explain clearly",
    titleFa: "توضیح ساده",
    descriptionEn: "Explain a concept step by step in plain language",
    descriptionFa: "توضیح مرحله‌به‌مرحله و ساده یک مفهوم",
    instant: false,
    argHintEn: "<topic>",
    argHintFa: "<موضوع>",
  },
];

export interface ParsedSlashInput {
  /** Whether the input starts with a slash command token */
  isSlash: boolean;
  /** Raw command name without the leading slash (lowercased) */
  commandToken: string;
  /** Whether the user has typed a space after the command token */
  hasSpace: boolean;
  /** Everything after the command token and first space (untrimmed at start? trimmed for execution) */
  args: string;
  /** Exact matched command definition if found by name or alias */
  matchedCommand: SlashCommandDefinition | null;
}

/**
 * Matches a slash command ONLY at the very start of the input string
 * (so URLs or paths in the middle of a sentence never trigger the popup).
 */
export function parseSlashInput(rawInput: string): ParsedSlashInput {
  const match = rawInput.match(/^\/([a-zA-Z0-9_-]*)([\s\S]*)$/);
  if (!match) {
    return {
      isSlash: false,
      commandToken: "",
      hasSpace: false,
      args: "",
      matchedCommand: null,
    };
  }

  const commandToken = match[1].toLowerCase();
  const rest = match[2] || "";
  const hasSpace = /^[\s]/.test(rest);
  const args = hasSpace ? rest.slice(1) : "";

  const matchedCommand =
    SLASH_COMMANDS.find(
      (cmd) =>
        cmd.name === commandToken || (cmd.aliases && cmd.aliases.includes(commandToken))
    ) || null;

  return {
    isSlash: true,
    commandToken,
    hasSpace,
    args,
    matchedCommand,
  };
}

export function filterSlashCommands(query: string): SlashCommandDefinition[] {
  const q = query.trim().toLowerCase();
  if (!q) return SLASH_COMMANDS;

  const scored: Array<{ cmd: SlashCommandDefinition; score: number }> = [];
  for (const cmd of SLASH_COMMANDS) {
    let score = 0;
    if (cmd.name === q) score = 100;
    else if (cmd.aliases?.includes(q)) score = 95;
    else if (cmd.name.startsWith(q)) score = 85;
    else if (cmd.aliases?.some((a) => a.startsWith(q))) score = 75;
    else if (cmd.name.includes(q)) score = 60;
    else if (
      cmd.titleEn.toLowerCase().includes(q) ||
      cmd.titleFa.toLowerCase().includes(q) ||
      cmd.descriptionEn.toLowerCase().includes(q) ||
      cmd.descriptionFa.toLowerCase().includes(q)
    ) {
      score = 40;
    }

    if (score > 0) scored.push({ cmd, score });
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.cmd);
}

export function filterCommandOptions(
  cmd: SlashCommandDefinition,
  argQuery: string
): SlashCommandOption[] {
  if (!cmd.options || cmd.options.length === 0) return [];
  const q = argQuery.trim().toLowerCase();
  if (!q) return cmd.options;
  return cmd.options.filter(
    (opt) =>
      opt.value.toLowerCase().includes(q) ||
      opt.descriptionEn.toLowerCase().includes(q) ||
      opt.descriptionFa.toLowerCase().includes(q)
  );
}

export function getCommandLocalizedTitle(cmd: SlashCommandDefinition, lang: Language): string {
  return lang === "fa" ? cmd.titleFa : cmd.titleEn;
}

export function getCommandLocalizedDesc(cmd: SlashCommandDefinition, lang: Language): string {
  return lang === "fa" ? cmd.descriptionFa : cmd.descriptionEn;
}

export function parseSizeArg(raw: string): { width: number; height: number } | null {
  const cleaned = raw.trim().toLowerCase().replace("×", "x");
  const match = cleaned.match(/^(\d{3,4})\s*x\s*(\d{3,4})$/);
  if (!match) return null;
  const width = parseInt(match[1], 10);
  const height = parseInt(match[2], 10);
  if (isNaN(width) || isNaN(height) || width < 256 || width > 2048 || height < 256 || height > 2048) {
    return null;
  }
  return { width, height };
}
