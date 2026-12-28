export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface HsvColor {
  h: number; // 0..360
  s: number; // 0..100
  v: number; // 0..100
}

export function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function normalizeHex(input: string, fallback = "#000000"): string {
  const raw = (input || "").trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(raw)) {
    return (
      "#" +
      raw
        .split("")
        .map((c) => c + c)
        .join("")
        .toLowerCase()
    );
  }
  if (/^[0-9a-fA-F]{6}$/.test(raw)) {
    return "#" + raw.toLowerCase();
  }
  return fallback;
}

export function isValidHex(input: string): boolean {
  const raw = (input || "").trim().replace(/^#/, "");
  return /^[0-9a-fA-F]{3}$/.test(raw) || /^[0-9a-fA-F]{6}$/.test(raw);
}

export function hexToRgb(hex: string): RgbColor {
  const norm = normalizeHex(hex, "#262624").slice(1);
  const num = parseInt(norm, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (c: number) =>
    clamp(Math.round(c), 0, 255).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function rgba(rgb: RgbColor, alpha: number): string {
  return `rgba(${clamp(Math.round(rgb.r), 0, 255)}, ${clamp(
    Math.round(rgb.g),
    0,
    255
  )}, ${clamp(Math.round(rgb.b), 0, 255)}, ${clamp(alpha, 0, 1).toFixed(3)})`;
}

export function mixRgb(a: RgbColor, b: RgbColor, t: number): RgbColor {
  const k = clamp(t, 0, 1);
  return {
    r: a.r + (b.r - a.r) * k,
    g: a.g + (b.g - a.g) * k,
    b: a.b + (b.b - a.b) * k,
  };
}

export function mixHex(hexA: string, hexB: string, t: number): string {
  const m = mixRgb(hexToRgb(hexA), hexToRgb(hexB), t);
  return rgbToHex(m.r, m.g, m.b);
}

export function rgbToHsv({ r, g, b }: RgbColor): HsvColor {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    switch (max) {
      case rn:
        h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
        break;
      case gn:
        h = ((bn - rn) / d + 2) * 60;
        break;
      case bn:
        h = ((rn - gn) / d + 4) * 60;
        break;
    }
  }
  const s = max === 0 ? 0 : (d / max) * 100;
  const v = max * 100;
  return { h, s, v };
}

export function hsvToRgb({ h, s, v }: HsvColor): RgbColor {
  const hn = ((h % 360) + 360) % 360;
  const sn = clamp(s, 0, 100) / 100;
  const vn = clamp(v, 0, 100) / 100;
  const c = vn * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = vn - c;

  let rp = 0,
    gp = 0,
    bp = 0;
  if (hn < 60) [rp, gp, bp] = [c, x, 0];
  else if (hn < 120) [rp, gp, bp] = [x, c, 0];
  else if (hn < 180) [rp, gp, bp] = [0, c, x];
  else if (hn < 240) [rp, gp, bp] = [0, x, c];
  else if (hn < 300) [rp, gp, bp] = [x, 0, c];
  else [rp, gp, bp] = [c, 0, x];

  return {
    r: (rp + m) * 255,
    g: (gp + m) * 255,
    b: (bp + m) * 255,
  };
}

export function hsvToHex(hsv: HsvColor): string {
  const { r, g, b } = hsvToRgb(hsv);
  return rgbToHex(r, g, b);
}

/** WCAG 2.1 relative luminance (0..1) */
export function getRelativeLuminance(rgb: RgbColor): number {
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return (
    0.2126 * channel(rgb.r) +
    0.7152 * channel(rgb.g) +
    0.0722 * channel(rgb.b)
  );
}

/** WCAG 2.1 contrast ratio (1..21) */
export function getContrastRatio(a: RgbColor, b: RgbColor): number {
  const l1 = getRelativeLuminance(a);
  const l2 = getRelativeLuminance(b);
  const light = Math.max(l1, l2);
  const dark = Math.min(l1, l2);
  return (light + 0.05) / (dark + 0.05);
}

/** Pick either light or dark text color maximizing WCAG contrast */
export function pickReadableInk(
  bgRgb: RgbColor,
  lightHex = "#f5f4ed",
  darkHex = "#141413"
): string {
  const light = hexToRgb(lightHex);
  const dark = hexToRgb(darkHex);
  return getContrastRatio(bgRgb, dark) >= getContrastRatio(bgRgb, light)
    ? darkHex
    : lightHex;
}

/** Ensure a text color achieves at least `minRatio` contrast against `bgRgb` */
export function ensureContrast(
  fgHex: string,
  bgRgb: RgbColor,
  minRatio = 4.5
): string {
  let fg = hexToRgb(fgHex);
  if (getContrastRatio(fg, bgRgb) >= minRatio) return fgHex;

  const isBgDark = getRelativeLuminance(bgRgb) < 0.45;
  const target = isBgDark
    ? { r: 248, g: 248, b: 245 }
    : { r: 16, g: 16, b: 15 };

  for (let i = 1; i <= 20; i++) {
    const candidate = mixRgb(fg, target, i / 20);
    if (getContrastRatio(candidate, bgRgb) >= minRatio) {
      return rgbToHex(candidate.r, candidate.g, candidate.b);
    }
  }
  return rgbToHex(target.r, target.g, target.b);
}
