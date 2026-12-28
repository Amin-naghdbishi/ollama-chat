import React, { useEffect, useState } from "react";

/**
 * Generates a smooth edge-bevel optical displacement map (data URL) on an offscreen canvas.
 * R channel encodes horizontal lens refraction, G channel encodes vertical lens refraction.
 * The interior stays optically flat (128,128) while the perimeter bends pixels like curved glass.
 */
function createRefractionMapDataUrl(size = 160): string {
  if (typeof document === "undefined") return "";
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  const img = ctx.createImageData(size, size);
  const data = img.data;
  const borderWidth = 0.22; // curved rim fraction

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / (size - 1)) * 2 - 1; // -1..1
      const v = (y / (size - 1)) * 2 - 1; // -1..1

      const ax = Math.abs(u);
      const ay = Math.abs(v);
      const edgeX = Math.max(0, (ax - (1 - borderWidth)) / borderWidth);
      const edgeY = Math.max(0, (ay - (1 - borderWidth)) / borderWidth);

      // Smooth cubic lens curve along perimeter only
      const bendX = Math.sign(u) * Math.pow(edgeX, 2.2) * 1.0;
      const bendY = Math.sign(v) * Math.pow(edgeY, 2.2) * 1.0;

      const r = Math.max(0, Math.min(255, Math.round(128 + bendX * 115)));
      const g = Math.max(0, Math.min(255, Math.round(128 + bendY * 115)));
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

interface GlassFilterSvgProps {
  enabled: boolean;
}

/**
 * Global hidden SVG refraction filter + subtle pointer-tracking light highlight for Liquid Glass.
 */
export const GlassFilterSvg: React.FC<GlassFilterSvgProps> = ({ enabled }) => {
  const [mapUrl, setMapUrl] = useState<string>("");

  useEffect(() => {
    if (!enabled) {
      document.documentElement.removeAttribute("data-glass-refract");
      return;
    }
    const url = createRefractionMapDataUrl(160);
    setMapUrl(url);

    const supported = supportsSvgBackdropFilter();
    document.documentElement.setAttribute(
      "data-glass-refract",
      supported ? "svg" : "fallback"
    );

    // Subtle specular highlight reaction to pointer position
    let rafId = 0;
    const handlePointerMove = (e: PointerEvent) => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        const px = (e.clientX / Math.max(1, window.innerWidth)) * 100;
        const py = (e.clientY / Math.max(1, window.innerHeight)) * 100;
        document.documentElement.style.setProperty("--lg-px", `${px.toFixed(1)}%`);
        document.documentElement.style.setProperty("--lg-py", `${py.toFixed(1)}%`);
        rafId = 0;
      });
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [enabled]);

  if (!enabled || !mapUrl) return null;

  return (
    <svg
      aria-hidden="true"
      width="0"
      height="0"
      style={{ position: "fixed", pointerEvents: "none", visibility: "hidden" }}
    >
      <defs>
        <filter
          id="liquid-glass-refract"
          x="-5%"
          y="-5%"
          width="110%"
          height="110%"
          colorInterpolationFilters="sRGB"
        >
          <feImage
            href={mapUrl}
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
            scale="18"
            xChannelSelector="R"
            yChannelSelector="G"
            result="refracted"
          />
          <feColorMatrix
            in="refracted"
            type="saturate"
            values="1.35"
            result="saturated"
          />
          <feGaussianBlur in="saturated" stdDeviation="0.4" />
        </filter>
      </defs>
    </svg>
  );
};
