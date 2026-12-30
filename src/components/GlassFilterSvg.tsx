import React, { useEffect, useMemo } from "react";

/**
 * Generates a physically grounded rounded-rectangle SDF (squircle) optical meniscus
 * displacement map on an offscreen canvas.
 * - R channel encodes horizontal lens refraction (128 = flat).
 * - G channel encodes vertical lens refraction (128 = flat).
 * The center remains optically flat and razor-sharp (ZERO blur), while the curved
 * perimeter bends the sharp image behind it like clear water / liquid glass.
 */
function createRefractionMapDataUrl(
  size = 256,
  bevelWidth = 0.24,
  cornerRadius = 0.30,
  strength = 118
): string {
  if (typeof document === "undefined") return "";
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  const img = ctx.createImageData(size, size);
  const data = img.data;
  const halfExtent = 1 - cornerRadius;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / (size - 1)) * 2 - 1;
      const v = (y / (size - 1)) * 2 - 1;

      const dx = Math.abs(u) - halfExtent;
      const dy = Math.abs(v) - halfExtent;
      const ox = Math.max(dx, 0);
      const oy = Math.max(dy, 0);
      const outsideDist = Math.hypot(ox, oy);
      const insideDist = Math.min(Math.max(dx, dy), 0);
      const sdf = outsideDist + insideDist - cornerRadius;

      let bendX = 0;
      let bendY = 0;

      if (sdf > -bevelWidth) {
        const t = Math.max(0, Math.min(1, (sdf + bevelWidth) / bevelWidth));
        // Smooth convex liquid droplet curve (steep refraction near outer lip)
        const lensCurve = Math.sin(t * Math.PI * 0.5);
        const profile = lensCurve * lensCurve;

        let nx = 0;
        let ny = 0;
        if (outsideDist > 0.0001) {
          nx = (ox / outsideDist) * Math.sign(u);
          ny = (oy / outsideDist) * Math.sign(v);
        } else if (dx > dy) {
          nx = Math.sign(u);
          ny = 0;
        } else {
          nx = 0;
          ny = Math.sign(v);
        }

        bendX = nx * profile;
        bendY = ny * profile;
      }

      const r = Math.max(0, Math.min(255, Math.round(128 + bendX * strength)));
      const g = Math.max(0, Math.min(255, Math.round(128 + bendY * strength)));
      const idx = (y * size + x) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = 128;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  try {
    return canvas.toDataURL("image/png");
  } catch {
    return "";
  }
}

let cachedMaps: { strong: string; soft: string } | null = null;
function getRefractionMaps(): { strong: string; soft: string } {
  if (cachedMaps) return cachedMaps;
  cachedMaps = {
    strong: createRefractionMapDataUrl(256, 0.25, 0.30, 118),
    soft: createRefractionMapDataUrl(256, 0.16, 0.10, 102),
  };
  return cachedMaps;
}

/**
 * Runtime detection for CSS backdrop-filter SVG filter reference support.
 * Chromium supports `backdrop-filter: url(#id)` in modern versions; Firefox and Safari do not.
 */
export function supportsSvgBackdropFilter(): boolean {
  if (typeof window === "undefined" || typeof CSS === "undefined") return false;
  try {
    const ua = navigator.userAgent.toLowerCase();
    const isChromium =
      (ua.includes("chrome") || ua.includes("chromium") || ua.includes("edg")) &&
      !ua.includes("firefox") &&
      !ua.includes("fxios");
    const hasSupport =
      CSS.supports("backdrop-filter", 'url("#liquid-glass-refract")') ||
      CSS.supports("-webkit-backdrop-filter", 'url("#liquid-glass-refract")');
    return isChromium && hasSupport;
  } catch {
    return false;
  }
}

export function initGlassRefractAttribute(enabled: boolean): void {
  if (typeof document === "undefined") return;
  if (!enabled) {
    document.documentElement.removeAttribute("data-glass-refract");
    return;
  }
  const supported = supportsSvgBackdropFilter();
  document.documentElement.setAttribute(
    "data-glass-refract",
    supported ? "svg" : "fallback"
  );
}

interface GlassFilterSvgProps {
  enabled: boolean;
}

/**
 * Global hidden SVG liquid-refraction filters (ZERO blur).
 * Uses RGB chromatic dispersion along the curved SDF meniscus edge so panels
 * refract the sharp scene underneath like clear liquid glass.
 */
export const GlassFilterSvg: React.FC<GlassFilterSvgProps> = ({ enabled }) => {
  const maps = useMemo(() => (enabled ? getRefractionMaps() : null), [enabled]);

  useEffect(() => {
    initGlassRefractAttribute(enabled);
  }, [enabled]);

  if (!enabled || !maps?.strong) return null;

  return (
    <svg
      aria-hidden="true"
      width="0"
      height="0"
      style={{ position: "fixed", pointerEvents: "none", visibility: "hidden" }}
    >
      <defs>
        {/* Crisp liquid lens + subtle chromatic dispersion for composer, menus, and dialogs */}
        <filter
          id="liquid-glass-refract"
          x="0%"
          y="0%"
          width="100%"
          height="100%"
          colorInterpolationFilters="sRGB"
        >
          <feImage
            href={maps.strong}
            x="0"
            y="0"
            width="100%"
            height="100%"
            preserveAspectRatio="none"
            result="refractMap"
          />

          <feDisplacementMap
            in="SourceGraphic"
            in2="refractMap"
            scale="24"
            xChannelSelector="R"
            yChannelSelector="G"
            result="dispR"
          />
          <feColorMatrix
            in="dispR"
            type="matrix"
            values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"
            result="chanR"
          />

          <feDisplacementMap
            in="SourceGraphic"
            in2="refractMap"
            scale="28"
            xChannelSelector="R"
            yChannelSelector="G"
            result="dispG"
          />
          <feColorMatrix
            in="dispG"
            type="matrix"
            values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0"
            result="chanG"
          />

          <feDisplacementMap
            in="SourceGraphic"
            in2="refractMap"
            scale="32"
            xChannelSelector="R"
            yChannelSelector="G"
            result="dispB"
          />
          <feColorMatrix
            in="dispB"
            type="matrix"
            values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"
            result="chanB"
          />

          <feBlend in="chanR" in2="chanG" mode="screen" result="rg" />
          <feBlend in="rg" in2="chanB" mode="screen" result="prism" />
          <feColorMatrix in="prism" type="saturate" values="1.18" />
        </filter>

        {/* Gentler clear liquid lens refraction for sidebars and headers */}
        <filter
          id="liquid-glass-refract-soft"
          x="0%"
          y="0%"
          width="100%"
          height="100%"
          colorInterpolationFilters="sRGB"
        >
          <feImage
            href={maps.soft}
            x="0"
            y="0"
            width="100%"
            height="100%"
            preserveAspectRatio="none"
            result="softMap"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="softMap"
            scale="16"
            xChannelSelector="R"
            yChannelSelector="G"
            result="softDisp"
          />
          <feColorMatrix in="softDisp" type="saturate" values="1.15" />
        </filter>
      </defs>
    </svg>
  );
};
