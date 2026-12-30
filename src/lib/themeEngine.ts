import { CustomThemePreset, GlassThemeConfig } from "../types";
import {
  ensureContrast,
  getRelativeLuminance,
  hexToRgb,
  mixHex,
  mixRgb,
  normalizeHex,
  pickReadableInk,
  rgba,
  rgbToHex,
} from "./colorUtils";

export interface ThemeColors {
  // Backgrounds
  bgPrimary: string;
  bgSecondary: string;
  bgSurface: string;
  bgElevated: string;
  bgHeader: string;
  surfaceHover?: string;
  surfaceActive?: string;

  // Text
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  textDisabled: string;

  // Accent & Brand
  accentColor: string;
  accentHover: string;
  accentActive: string;
  accentText: string;

  // Buttons
  btnBg: string;
  btnText: string;
  btnHover: string;
  btnActive: string;
  btnDisabledBg: string;
  btnDisabledText: string;

  // Inputs
  inputBg: string;
  inputText: string;
  inputBorder: string;
  inputFocus: string;
  inputPlaceholder: string;

  // Sidebar
  bgSidebar: string;
  sidebarText: string;
  sidebarHover: string;
  sidebarActive: string;
  sidebarBorder: string;

  // Chat Bubbles
  bgUserMsg: string;
  userMsgText: string;
  bgAssistantMsg: string;
  assistantMsgText: string;
  messageHover: string;
  messageBorder: string;

  // Code & Syntax
  codeBg: string;
  codeHeaderBg: string;
  codeText: string;
  codeBorder: string;
  codeInlineBg: string;
  codeInlineText: string;

  // Borders & Dividers
  borderColor: string;
  borderSubtle: string;
  borderStrong: string;
  focusBorder?: string;

  // Status & Feedback
  colorError: string;
  colorWarning: string;
  colorSuccess: string;
  linkColor: string;
  selectionBg: string;
  selectionText: string;

  // Scrollbar
  scrollbarTrack: string;
  scrollbarThumb: string;
  scrollbarThumbHover: string;

  // Composer Container & Controls
  composerBg?: string;
  composerBorder?: string;
  composerHoverBorder?: string;
  composerFocusBorder?: string;
  composerText?: string;
  composerPlaceholder?: string;

  // Image Generation Animation Colors
  imageGenColor1?: string;
  imageGenColor2?: string;
  imageGenColor3?: string;
}

export interface ThemeConfig {
  id: string;
  name: string;
  isDark: boolean;
  colors: ThemeColors;
  isGlass?: boolean;
  isCustom?: boolean;
}

export const DEFAULT_CUSTOM_THEME_DRAFT: Omit<
  CustomThemePreset,
  "id" | "createdAt" | "updatedAt"
> = {
  name: "Alpine Glass",
  backgroundColor: "#081f38",
  surfaceColor: "#0c2b4a",
  accentColor: "#3ea8e8",
  isGlass: true,
};

export const DEFAULT_GLASS_DARK: GlassThemeConfig = {
  id: "glass-dark",
  name: "Alpine Glass",
  isDark: true,
  primaryColor: "#3ea8e8",
  backgroundColor: "#081f38",
  composerHoverBorderColor: "#78c8f5",
  glassOpacity: 0.34,
};

export const DEFAULT_GLASS_LIGHT: GlassThemeConfig = {
  id: "glass-light",
  name: "Glass Light",
  isDark: false,
  primaryColor: "#146399",
  backgroundColor: "#e6f0f7",
  composerHoverBorderColor: "#78b3d8",
  glassOpacity: 0.42,
};

/**
 * Derive a complete, contrast-safe palette from JUST 3 user colors:
 * background (canvas), surface (sidebar/cards/composer), and accent + glass toggle.
 */
export function deriveCustomThemeColors(input: {
  backgroundColor: string;
  surfaceColor: string;
  accentColor: string;
  isGlass: boolean;
}): { colors: ThemeColors; isDark: boolean } {
  const bgHex = normalizeHex(input.backgroundColor, "#262624");
  const surfHex = normalizeHex(input.surfaceColor, "#30302e");
  const accHex = normalizeHex(input.accentColor, "#3ea8e8");

  const bgRgb = hexToRgb(bgHex);
  const surfRgb = hexToRgb(surfHex);
  const accRgb = hexToRgb(accHex);

  const bgLum = getRelativeLuminance(bgRgb);
  const surfLum = getRelativeLuminance(surfRgb);
  const isDark = bgLum < 0.42;

  const whiteRgb = { r: 255, g: 255, b: 255 };
  const blackRgb = { r: 0, g: 0, b: 0 };

  const isGlass = Boolean(input.isGlass);

  // High-contrast crisp typography calibrated for translucent blue/alpine glass over bright sky & dark ridges
  const rawPrimary = isDark ? (isGlass ? "#f2f8fd" : "#f5f4ed") : "#0e1d2b";
  const textPrimary = ensureContrast(
    rawPrimary,
    mixRgb(bgRgb, surfRgb, 0.5),
    7.0
  );
  const textSecondary = isGlass
    ? isDark
      ? "#dcebf8"
      : "#21384d"
    : ensureContrast(
        isDark ? mixHex(textPrimary, bgHex, 0.22) : mixHex(textPrimary, bgHex, 0.28),
        surfRgb,
        4.6
      );
  const textMuted = isGlass
    ? isDark
      ? "#bcd4e8"
      : "#4a657d"
    : ensureContrast(
        isDark ? mixHex(textPrimary, bgHex, 0.45) : mixHex(textPrimary, bgHex, 0.48),
        surfRgb,
        3.6
      );
  const textDisabled = isGlass
    ? isDark
      ? "#7194b3"
      : "#829cb3"
    : mixHex(textPrimary, bgHex, 0.62);

  // Accent hover/active/ink
  const accentText = pickReadableInk(accRgb, "#ffffff", "#061829");
  const accentHover = isDark
    ? rgbToHex(
        mixRgb(accRgb, whiteRgb, 0.1).r,
        mixRgb(accRgb, whiteRgb, 0.1).g,
        mixRgb(accRgb, whiteRgb, 0.1).b
      )
    : rgbToHex(
        mixRgb(accRgb, blackRgb, 0.1).r,
        mixRgb(accRgb, blackRgb, 0.1).g,
        mixRgb(accRgb, blackRgb, 0.1).b
      );
  const accentActive = isDark
    ? rgbToHex(
        mixRgb(accRgb, blackRgb, 0.12).r,
        mixRgb(accRgb, blackRgb, 0.12).g,
        mixRgb(accRgb, blackRgb, 0.12).b
      )
    : rgbToHex(
        mixRgb(accRgb, blackRgb, 0.2).r,
        mixRgb(accRgb, blackRgb, 0.2).g,
        mixRgb(accRgb, blackRgb, 0.2).b
      );
  const linkColor = ensureContrast(accHex, bgRgb, 4.5);

  // Derived structural shades
  const sidebarSolidRgb = isDark
    ? mixRgb(surfRgb, blackRgb, 0.22)
    : mixRgb(surfRgb, bgRgb, 0.35);
  const elevatedSolidRgb = isDark
    ? mixRgb(surfRgb, whiteRgb, 0.05)
    : mixRgb(surfRgb, whiteRgb, 0.35);
  const codeBgRgb = isDark
    ? mixRgb(bgRgb, blackRgb, 0.28)
    : mixRgb(bgRgb, blackRgb, 0.045);
  const codeHeaderRgb = isDark
    ? mixRgb(bgRgb, blackRgb, 0.18)
    : mixRgb(bgRgb, blackRgb, 0.08);

  const borderInk = isDark ? { r: 196, g: 228, b: 252 } : blackRgb;
  const hoverInk = isDark ? { r: 190, g: 224, b: 250 } : blackRgb;

  // Balanced smoked crystal Liquid Glass: visibly translucent over the mountains while keeping text razor-sharp
  const bgPrimary = isGlass ? rgba(bgRgb, isDark ? 0.34 : 0.42) : bgHex;
  const bgSecondary = isGlass
    ? rgba(sidebarSolidRgb, isDark ? 0.42 : 0.48)
    : rgbToHex(sidebarSolidRgb.r, sidebarSolidRgb.g, sidebarSolidRgb.b);
  const bgSurface = isGlass ? rgba(surfRgb, isDark ? 0.38 : 0.48) : surfHex;
  const bgElevated = isGlass
    ? rgba(elevatedSolidRgb, isDark ? 0.64 : 0.72)
    : rgbToHex(elevatedSolidRgb.r, elevatedSolidRgb.g, elevatedSolidRgb.b);
  const bgSidebar = isGlass
    ? rgba(sidebarSolidRgb, isDark ? 0.46 : 0.56)
    : rgbToHex(sidebarSolidRgb.r, sidebarSolidRgb.g, sidebarSolidRgb.b);
  const bgHeader = isGlass ? "transparent" : bgHex;

  const borderColor = isGlass
    ? rgba(borderInk, isDark ? 0.22 : 0.16)
    : rgba(borderInk, isDark ? 0.10 : 0.10);
  const borderSubtle = isGlass
    ? rgba(borderInk, isDark ? 0.12 : 0.10)
    : rgba(borderInk, isDark ? 0.06 : 0.06);
  const borderStrong = isGlass
    ? rgba(borderInk, isDark ? 0.36 : 0.24)
    : rgba(borderInk, isDark ? 0.18 : 0.18);
  const focusBorder = isGlass
    ? rgba(accRgb, isDark ? 0.72 : 0.55)
    : rgba(borderInk, isDark ? 0.28 : 0.30);

  const surfaceHover = rgba(hoverInk, isDark ? 0.12 : 0.07);
  const surfaceActive = rgba(hoverInk, isDark ? 0.20 : 0.12);

  const bgUserMsg = isGlass
    ? rgba(mixRgb(surfRgb, accRgb, 0.22), isDark ? 0.52 : 0.58)
    : surfLum === bgLum
    ? rgbToHex(
        mixRgb(bgRgb, borderInk, 0.06).r,
        mixRgb(bgRgb, borderInk, 0.06).g,
        mixRgb(bgRgb, borderInk, 0.06).b
      )
    : surfHex;

  const codeBg = isGlass
    ? rgba(codeBgRgb, isDark ? 0.70 : 0.72)
    : rgbToHex(codeBgRgb.r, codeBgRgb.g, codeBgRgb.b);
  const codeHeaderBg = isGlass
    ? rgba(codeHeaderRgb, isDark ? 0.76 : 0.78)
    : rgbToHex(codeHeaderRgb.r, codeHeaderRgb.g, codeHeaderRgb.b);

  const colorError = isDark ? "#e56b60" : "#b9382c";
  const colorWarning = isDark ? "#d8a25e" : "#996414";
  const colorSuccess = isDark ? "#7ab38a" : "#2d6f45";

  const colors: ThemeColors = {
    bgPrimary,
    bgSecondary,
    bgSurface,
    bgElevated,
    bgHeader,
    surfaceHover,
    surfaceActive,

    textPrimary,
    textSecondary,
    textMuted,
    textDisabled,

    accentColor: accHex,
    accentHover,
    accentActive,
    accentText,

    btnBg: isGlass ? rgba(surfRgb, isDark ? 0.40 : 0.48) : surfHex,
    btnText: textPrimary,
    btnHover: surfaceHover,
    btnActive: surfaceActive,
    btnDisabledBg: rgba(hoverInk, 0.05),
    btnDisabledText: textDisabled,

    inputBg: isGlass ? rgba(bgRgb, isDark ? 0.42 : 0.50) : surfHex,
    inputText: textPrimary,
    inputBorder: borderColor,
    inputFocus: focusBorder,
    inputPlaceholder: textMuted,

    bgSidebar,
    sidebarText: textSecondary,
    sidebarHover: surfaceHover,
    sidebarActive: surfaceActive,
    sidebarBorder: borderSubtle,

    bgUserMsg,
    userMsgText: textPrimary,
    bgAssistantMsg: "transparent",
    assistantMsgText: textPrimary,
    messageHover: rgba(hoverInk, isDark ? 0.035 : 0.025),
    messageBorder: borderSubtle,

    codeBg,
    codeHeaderBg,
    codeText: ensureContrast(isDark ? "#ecebe4" : "#22221f", codeBgRgb, 5.5),
    codeBorder: borderSubtle,
    codeInlineBg: rgba(hoverInk, isDark ? 0.09 : 0.06),
    codeInlineText: ensureContrast(
      isDark ? mixHex(accHex, "#ffffff", 0.35) : mixHex(accHex, "#000000", 0.25),
      bgRgb,
      4.5
    ),

    borderColor,
    borderSubtle,
    borderStrong,
    focusBorder,

    colorError,
    colorWarning,
    colorSuccess,
    linkColor,
    selectionBg: rgba(accRgb, 0.28),
    selectionText: textPrimary,

    scrollbarTrack: "transparent",
    scrollbarThumb: rgba(borderInk, isDark ? 0.16 : 0.15),
    scrollbarThumbHover: rgba(borderInk, isDark ? 0.28 : 0.28),

    composerBg: isGlass ? rgba(bgRgb, isDark ? 0.44 : 0.52) : surfHex,
    composerBorder: borderColor,
    composerHoverBorder: borderStrong,
    composerFocusBorder: focusBorder,
    composerText: textPrimary,
    composerPlaceholder: textMuted,

    imageGenColor1: textMuted,
    imageGenColor2: accHex,
    imageGenColor3: textDisabled,
  };

  return { colors, isDark };
}

/** Legacy compatibility wrapper */
export function deriveGlassThemeColors(config: GlassThemeConfig): ThemeColors {
  const bgRgb = hexToRgb(config.backgroundColor);
  const surfRgb = config.isDark
    ? mixRgb(bgRgb, { r: 255, g: 255, b: 255 }, 0.08)
    : mixRgb(bgRgb, { r: 255, g: 255, b: 255 }, 0.75);
  const derived = deriveCustomThemeColors({
    backgroundColor: config.backgroundColor,
    surfaceColor: rgbToHex(surfRgb.r, surfRgb.g, surfRgb.b),
    accentColor: config.primaryColor,
    isGlass: true,
  }).colors;
  const clampedOpacity = Math.max(0.1, Math.min(1, config.glassOpacity ?? 0.78));
  return {
    ...derived,
    bgPrimary: rgba(bgRgb, clampedOpacity),
    composerHoverBorder: config.composerHoverBorderColor || derived.composerHoverBorder,
  };
}

export const BUILTIN_THEMES: Record<string, ThemeConfig> = {
  dark: {
    id: "dark",
    name: "Dark",
    isDark: true,
    colors: {
      bgPrimary: "#262624",
      bgSecondary: "#1f1e1d",
      bgSurface: "#2b2b29",
      bgElevated: "#30302e",
      bgHeader: "#262624",
      surfaceHover: "#353532",
      surfaceActive: "#3a3a36",

      textPrimary: "#f5f4ed",
      textSecondary: "#d6d4ca",
      textMuted: "#b4b2a8",
      textDisabled: "#7d7b74",

      accentColor: "#3ea8e8",
      accentHover: "#5ab9f0",
      accentActive: "#2c92d0",
      accentText: "#051626",

      btnBg: "#30302e",
      btnText: "#f5f4ed",
      btnHover: "#383835",
      btnActive: "#40403c",
      btnDisabledBg: "#2a2a28",
      btnDisabledText: "#6f6d66",

      inputBg: "#30302e",
      inputText: "#f5f4ed",
      inputBorder: "rgba(245, 244, 237, 0.10)",
      inputFocus: "rgba(62, 168, 232, 0.60)",
      inputPlaceholder: "#9c9a92",

      bgSidebar: "#1f1e1d",
      sidebarText: "#c2c0b6",
      sidebarHover: "rgba(245, 244, 237, 0.05)",
      sidebarActive: "rgba(245, 244, 237, 0.09)",
      sidebarBorder: "rgba(245, 244, 237, 0.07)",

      bgUserMsg: "#30302e",
      userMsgText: "#f5f4ed",
      bgAssistantMsg: "transparent",
      assistantMsgText: "#f5f4ed",
      messageHover: "rgba(245, 244, 237, 0.04)",
      messageBorder: "rgba(245, 244, 237, 0.08)",

      codeBg: "#1d1c1b",
      codeHeaderBg: "#232220",
      codeText: "#ecebe4",
      codeBorder: "rgba(245, 244, 237, 0.09)",
      codeInlineBg: "rgba(245, 244, 237, 0.08)",
      codeInlineText: "#8fd2ff",

      borderColor: "rgba(245, 244, 237, 0.10)",
      borderSubtle: "rgba(245, 244, 237, 0.06)",
      borderStrong: "rgba(245, 244, 237, 0.18)",
      focusBorder: "rgba(62, 168, 232, 0.60)",

      colorError: "#e56b60",
      colorWarning: "#d8a25e",
      colorSuccess: "#7ab38a",
      linkColor: "#67c0f5",
      selectionBg: "rgba(62, 168, 232, 0.28)",
      selectionText: "#f5f4ed",

      scrollbarTrack: "transparent",
      scrollbarThumb: "rgba(245, 244, 237, 0.14)",
      scrollbarThumbHover: "rgba(245, 244, 237, 0.26)",

      composerBg: "#30302e",
      composerBorder: "rgba(245, 244, 237, 0.10)",
      composerHoverBorder: "rgba(245, 244, 237, 0.20)",
      composerFocusBorder: "rgba(62, 168, 232, 0.60)",
      composerText: "#f5f4ed",
      composerPlaceholder: "#9c9a92",

      imageGenColor1: "#9c9a92",
      imageGenColor2: "#3ea8e8",
      imageGenColor3: "#6f6d66",
    },
  },
  light: {
    id: "light",
    name: "Light",
    isDark: false,
    colors: {
      bgPrimary: "#f8fafc",
      bgSecondary: "#f1f5f9",
      bgSurface: "#ffffff",
      bgElevated: "#ffffff",
      bgHeader: "#f8fafc",
      surfaceHover: "#e9eff6",
      surfaceActive: "#dce6f0",

      textPrimary: "#0f172a",
      textSecondary: "#334155",
      textMuted: "#52637a",
      textDisabled: "#8b9bb0",

      accentColor: "#1a73a8",
      accentHover: "#145e8c",
      accentActive: "#0f4c73",
      accentText: "#ffffff",

      btnBg: "#ffffff",
      btnText: "#0f172a",
      btnHover: "#eef3f8",
      btnActive: "#e2eaf2",
      btnDisabledBg: "#f1f5f9",
      btnDisabledText: "#8b9bb0",

      inputBg: "#ffffff",
      inputText: "#0f172a",
      inputBorder: "rgba(15, 23, 42, 0.14)",
      inputFocus: "rgba(26, 115, 168, 0.55)",
      inputPlaceholder: "#64748b",

      bgSidebar: "#f1f5f9",
      sidebarText: "#334155",
      sidebarHover: "rgba(15, 23, 42, 0.05)",
      sidebarActive: "rgba(15, 23, 42, 0.09)",
      sidebarBorder: "rgba(15, 23, 42, 0.09)",

      bgUserMsg: "#e6f0f8",
      userMsgText: "#0f172a",
      bgAssistantMsg: "transparent",
      assistantMsgText: "#0f172a",
      messageHover: "rgba(15, 23, 42, 0.03)",
      messageBorder: "rgba(15, 23, 42, 0.08)",

      codeBg: "#f1f5f9",
      codeHeaderBg: "#e6edf4",
      codeText: "#0f172a",
      codeBorder: "rgba(15, 23, 42, 0.10)",
      codeInlineBg: "rgba(15, 23, 42, 0.07)",
      codeInlineText: "#0e5887",

      borderColor: "rgba(15, 23, 42, 0.12)",
      borderSubtle: "rgba(15, 23, 42, 0.07)",
      borderStrong: "rgba(15, 23, 42, 0.22)",
      focusBorder: "rgba(26, 115, 168, 0.55)",

      colorError: "#b9382c",
      colorWarning: "#996414",
      colorSuccess: "#236f50",
      linkColor: "#156799",
      selectionBg: "rgba(26, 115, 168, 0.20)",
      selectionText: "#0f172a",

      scrollbarTrack: "transparent",
      scrollbarThumb: "rgba(15, 23, 42, 0.18)",
      scrollbarThumbHover: "rgba(15, 23, 42, 0.30)",

      composerBg: "#ffffff",
      composerBorder: "rgba(15, 23, 42, 0.14)",
      composerHoverBorder: "rgba(15, 23, 42, 0.24)",
      composerFocusBorder: "rgba(26, 115, 168, 0.55)",
      composerText: "#0f172a",
      composerPlaceholder: "#64748b",

      imageGenColor1: "#8b9bb0",
      imageGenColor2: "#1a73a8",
      imageGenColor3: "#52637a",
    },
  },
  "glass-dark": {
    id: "glass-dark",
    name: "Glass Dark",
    isDark: true,
    isGlass: true,
    colors: deriveGlassThemeColors(DEFAULT_GLASS_DARK),
  },
  "glass-light": {
    id: "glass-light",
    name: "Glass Light",
    isDark: false,
    isGlass: true,
    colors: deriveGlassThemeColors(DEFAULT_GLASS_LIGHT),
  },
};

const CUSTOM_THEMES_STORAGE_KEY = "ollama_chat_custom_themes_v1";
const _memoryGlassConfig: Record<string, GlassThemeConfig> = {};
let _memoryCustomThemes: CustomThemePreset[] = [];

export const ThemeEngine = {
  // ---- Custom 3-Color Themes CRUD ----
  getCustomThemes(): CustomThemePreset[] {
    if (typeof localStorage !== "undefined") {
      try {
        const raw = localStorage.getItem(CUSTOM_THEMES_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) return parsed;
        }
      } catch (e) {
        console.warn("Failed to read custom themes:", e);
      }
    }
    return [..._memoryCustomThemes];
  },

  _persistCustomThemes(list: CustomThemePreset[]): void {
    _memoryCustomThemes = list;
    if (typeof localStorage !== "undefined") {
      try {
        localStorage.setItem(CUSTOM_THEMES_STORAGE_KEY, JSON.stringify(list));
      } catch (e) {
        console.error("Failed to save custom themes:", e);
      }
    }
  },

  saveCustomTheme(preset: CustomThemePreset): CustomThemePreset[] {
    const list = this.getCustomThemes();
    const idx = list.findIndex((t) => t.id === preset.id);
    const updatedPreset: CustomThemePreset = {
      ...preset,
      name: preset.name.trim() || "Custom Theme",
      backgroundColor: normalizeHex(preset.backgroundColor, "#262624"),
      surfaceColor: normalizeHex(preset.surfaceColor, "#30302e"),
      accentColor: normalizeHex(preset.accentColor, "#3ea8e8"),
      isGlass: Boolean(preset.isGlass),
      updatedAt: Date.now(),
    };
    if (idx >= 0) list[idx] = updatedPreset;
    else list.push(updatedPreset);
    this._persistCustomThemes(list);
    return list;
  },

  renameCustomTheme(id: string, newName: string): CustomThemePreset[] {
    const list = this.getCustomThemes();
    const idx = list.findIndex((t) => t.id === id);
    if (idx >= 0 && newName.trim()) {
      list[idx] = { ...list[idx], name: newName.trim(), updatedAt: Date.now() };
      this._persistCustomThemes(list);
    }
    return list;
  },

  deleteCustomTheme(id: string): CustomThemePreset[] {
    const list = this.getCustomThemes().filter((t) => t.id !== id);
    this._persistCustomThemes(list);
    return list;
  },

  // ---- Legacy Glass Config API (retained for compatibility) ----
  getGlassThemeConfig(id: "glass-dark" | "glass-light"): GlassThemeConfig {
    const base =
      id === "glass-dark" ? DEFAULT_GLASS_DARK : DEFAULT_GLASS_LIGHT;
    if (typeof localStorage !== "undefined") {
      try {
        const storageKey = `ollama_chat_glass_config_${id}`;
        const raw = localStorage.getItem(storageKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          const migKey = `ollama_chat_glass_migrated_blue_v1_${id}`;
          if (!localStorage.getItem(migKey)) {
            localStorage.setItem(migKey, "1");
            const oldPrimary = String(parsed?.primaryColor || "").toLowerCase();
            if (oldPrimary === "#d97757" || oldPrimary === "#c86747" || oldPrimary === "#b95a3b") {
              localStorage.setItem(storageKey, JSON.stringify(base));
              return { ...base };
            }
          }
          return { ...base, ...parsed, id };
        }
      } catch (e) {
        console.warn(`Failed to read glass config for ${id}:`, e);
      }
    } else if (_memoryGlassConfig[id]) {
      return { ..._memoryGlassConfig[id] };
    }
    return { ...base };
  },

  saveGlassThemeConfig(config: GlassThemeConfig): void {
    _memoryGlassConfig[config.id] = { ...config };
    if (typeof localStorage !== "undefined") {
      try {
        localStorage.setItem(
          `ollama_chat_glass_config_${config.id}`,
          JSON.stringify(config)
        );
      } catch (e) {
        console.error(`Failed to save glass config for ${config.id}:`, e);
      }
    }
  },

  // ---- Theme Lookup & Application ----
  getThemeConfig(themeId: string): ThemeConfig {
    const custom = this.getCustomThemes().find((t) => t.id === themeId);
    if (custom) {
      const derived = deriveCustomThemeColors(custom);
      return {
        id: custom.id,
        name: custom.name,
        isDark: derived.isDark,
        isGlass: custom.isGlass,
        isCustom: true,
        colors: derived.colors,
      };
    }

    if (themeId === "glass-dark" || themeId === "glass-light") {
      const cfg = this.getGlassThemeConfig(themeId);
      return {
        id: themeId,
        name: cfg.name,
        isDark: cfg.isDark,
        isGlass: true,
        colors: deriveGlassThemeColors(cfg),
      };
    }

    if (themeId === "system") {
      const prefersDark =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-color-scheme: dark)").matches;
      return prefersDark ? BUILTIN_THEMES.dark : BUILTIN_THEMES.light;
    }

    return BUILTIN_THEMES[themeId] || BUILTIN_THEMES.dark;
  },

  applyCustomThemeLive(draft: {
    id?: string;
    name?: string;
    backgroundColor: string;
    surfaceColor: string;
    accentColor: string;
    isGlass: boolean;
  }): ThemeConfig {
    const derived = deriveCustomThemeColors(draft);
    const config: ThemeConfig = {
      id: draft.id || "custom-preview",
      name: draft.name || "Custom",
      isDark: derived.isDark,
      isGlass: Boolean(draft.isGlass),
      isCustom: true,
      colors: derived.colors,
    };
    this._applyConfigToDom(config);
    return config;
  },

  applyTheme(themeId: string, glassOverride?: GlassThemeConfig): ThemeConfig {
    let config: ThemeConfig;

    const custom = this.getCustomThemes().find((t) => t.id === themeId);
    if (custom) {
      const derived = deriveCustomThemeColors(custom);
      config = {
        id: custom.id,
        name: custom.name,
        isDark: derived.isDark,
        isGlass: custom.isGlass,
        isCustom: true,
        colors: derived.colors,
      };
    } else if (themeId === "glass-dark" || themeId === "glass-light") {
      const glassConfig = glassOverride || this.getGlassThemeConfig(themeId);
      config = {
        id: themeId,
        name: glassConfig.name,
        isDark: glassConfig.isDark,
        isGlass: true,
        colors: deriveGlassThemeColors(glassConfig),
      };
    } else if (themeId === "system") {
      const prefersDark =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-color-scheme: dark)").matches;
      config = prefersDark ? BUILTIN_THEMES.dark : BUILTIN_THEMES.light;
    } else {
      config = BUILTIN_THEMES[themeId] || BUILTIN_THEMES.dark;
    }

    this._applyConfigToDom(config);
    return config;
  },

  _applyConfigToDom(config: ThemeConfig): void {
    if (typeof document === "undefined") return;

    const root = document.documentElement;
    const { colors, isDark, isGlass } = config;

    if (isDark) {
      root.classList.add("dark");
      root.classList.remove("light");
    } else {
      root.classList.add("light");
      root.classList.remove("dark");
    }

    if (isGlass) {
      root.classList.add("liquid-glass");
      root.setAttribute("data-glass", "true");
    } else {
      root.classList.remove("liquid-glass");
      root.setAttribute("data-glass", "false");
    }
    root.setAttribute("data-theme", config.id);

    const accentRgb = hexToRgb(normalizeHex(colors.accentColor, "#3ea8e8"));
    const dangerRgb = hexToRgb(normalizeHex(colors.colorError, "#e56b60"));

    const cssVars: Record<string, string> = {
      "--canvas": colors.bgPrimary,
      "--surface": colors.bgSurface,
      "--surface-raised": colors.bgElevated || colors.bgSurface,
      "--surface-hover": colors.surfaceHover || colors.btnHover,
      "--surface-active": colors.surfaceActive || colors.btnActive,
      "--sidebar-bg": colors.bgSidebar,
      "--text": colors.textPrimary,
      "--text-2": colors.textSecondary,
      "--text-3": colors.textMuted,
      "--accent": colors.accentColor,
      "--accent-hover-token": colors.accentHover,
      "--accent-active-token": colors.accentActive || colors.accentHover,
      "--accent-ink": colors.accentText,
      "--accent-soft": rgba(accentRgb, 0.14),
      "--border": colors.borderColor,
      "--border-subtle-token": colors.borderSubtle,
      "--border-strong-token": colors.borderStrong || colors.borderColor,
      "--focus-border": colors.focusBorder || colors.inputFocus,
      "--danger": colors.colorError,
      "--danger-ink": isDark ? "#141413" : "#ffffff",
      "--danger-soft": rgba(dangerRgb, isDark ? 0.14 : 0.10),
      "--warning-token": colors.colorWarning,
      "--success-token": colors.colorSuccess,

      "--bg-primary": colors.bgPrimary,
      "--bg-secondary": colors.bgSecondary,
      "--bg-surface": colors.bgSurface,
      "--bg-elevated": colors.bgElevated || colors.bgSurface,
      "--bg-header": colors.bgHeader,

      "--text-primary": colors.textPrimary,
      "--text-secondary": colors.textSecondary,
      "--text-muted": colors.textMuted,
      "--text-disabled": colors.textDisabled || "#6f6d66",

      "--accent-color": colors.accentColor,
      "--accent-hover": colors.accentHover,
      "--accent-active": colors.accentActive || colors.accentHover,
      "--accent-text": colors.accentText,

      "--btn-bg": colors.btnBg,
      "--btn-text": colors.btnText,
      "--btn-hover": colors.btnHover,
      "--btn-active": colors.btnActive,
      "--btn-disabled-bg": colors.btnDisabledBg || colors.btnBg,
      "--btn-disabled-text":
        colors.btnDisabledText || colors.textDisabled || "#6b7280",

      "--input-bg": colors.inputBg,
      "--input-text": colors.inputText || colors.textPrimary,
      "--input-border": colors.inputBorder,
      "--input-focus": colors.inputFocus,
      "--input-placeholder": colors.inputPlaceholder || colors.textMuted,

      "--bg-sidebar": colors.bgSidebar,
      "--sidebar-text": colors.sidebarText || colors.textSecondary,
      "--sidebar-hover": colors.sidebarHover || colors.btnHover,
      "--sidebar-active": colors.sidebarActive || colors.bgSurface,
      "--sidebar-border": colors.sidebarBorder || colors.borderColor,

      "--bg-user-msg": colors.bgUserMsg,
      "--user-msg-text": colors.userMsgText || colors.textPrimary,
      "--bg-assistant-msg": colors.bgAssistantMsg,
      "--assistant-msg-text": colors.assistantMsgText || colors.textPrimary,
      "--message-hover": colors.messageHover || "rgba(255, 255, 255, 0.03)",
      "--message-border": colors.messageBorder || colors.borderColor,

      "--code-bg": colors.codeBg,
      "--code-header-bg": colors.codeHeaderBg,
      "--code-text": colors.codeText || colors.textPrimary,
      "--code-border": colors.codeBorder || colors.borderColor,
      "--code-inline-bg": colors.codeInlineBg,
      "--code-inline-text": colors.codeInlineText,

      "--border-color": colors.borderColor,
      "--border-subtle": colors.borderSubtle,
      "--border-strong": colors.borderStrong || colors.borderColor,

      "--color-error": colors.colorError,
      "--color-warning": colors.colorWarning,
      "--color-success": colors.colorSuccess,
      "--link-color": colors.linkColor,
      "--selection-bg": colors.selectionBg,
      "--selection-text": colors.selectionText,

      "--scrollbar-track": colors.scrollbarTrack,
      "--scrollbar-thumb": colors.scrollbarThumb,
      "--scrollbar-thumb-hover": colors.scrollbarThumbHover,

      "--composer-bg": colors.composerBg || colors.bgSurface || colors.inputBg,
      "--composer-border":
        colors.composerBorder || colors.borderColor || colors.inputBorder,
      "--composer-hover-border":
        colors.composerHoverBorder || colors.borderColor,
      "--composer-focus-border":
        colors.composerFocusBorder || colors.accentColor || colors.inputFocus,
      "--composer-text":
        colors.composerText || colors.inputText || colors.textPrimary,
      "--composer-placeholder":
        colors.composerPlaceholder || colors.inputPlaceholder || colors.textMuted,

      "--image-gen-color-1": colors.imageGenColor1 || "#8f8d85",
      "--image-gen-color-2": colors.imageGenColor2 || "#3ea8e8",
      "--image-gen-color-3": colors.imageGenColor3 || "#6f6d66",

      // Liquid Glass specular & rim tokens (cool alpine tint in dark glass)
      "--lg-rim-light": isDark
        ? "rgba(206, 234, 255, 0.34)"
        : "rgba(255, 255, 255, 0.90)",
      "--lg-rim-bottom": isDark
        ? "rgba(150, 206, 248, 0.12)"
        : "rgba(255, 255, 255, 0.48)",
      "--lg-sheen": isDark
        ? "rgba(190, 224, 250, 0.12)"
        : "rgba(255, 255, 255, 0.56)",
      "--lg-shadow": isDark
        ? "0 14px 36px rgba(2, 12, 24, 0.42), 0 1px 0 rgba(206, 234, 255, 0.24) inset, 0 -1px 0 rgba(150, 206, 248, 0.08) inset"
        : "0 12px 30px rgba(10, 32, 54, 0.12), 0 1px 0 rgba(255, 255, 255, 0.92) inset, 0 -1px 0 rgba(255, 255, 255, 0.40) inset",
    };

    Object.entries(cssVars).forEach(([key, val]) => {
      if (val) root.style.setProperty(key, val);
      else root.style.removeProperty(key);
    });
  },

  applyLiveGlassTheme(config: GlassThemeConfig): void {
    this.applyTheme(config.id, config);
  },
};
