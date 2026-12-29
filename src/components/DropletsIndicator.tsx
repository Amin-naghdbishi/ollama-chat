import React, { useEffect, useState, useId } from "react";
import { Language } from "../lib/i18n";

export interface DropletsIndicatorProps {
  /** "thinking" -> «در حال فکر کردن», "writing" -> «در حال نوشتن» */
  mode?: "thinking" | "writing";
  /** Optional custom short label override */
  label?: string;
  /** Timestamp (ms) when this step started, for elapsed counter */
  startedAt?: number;
  /** Show muted elapsed seconds counter next to label */
  showElapsed?: boolean;
  /** Compact variant (slightly smaller text, e.g. header/inline) */
  compact?: boolean;
  language?: Language;
  className?: string;
}

/**
 * Formats seconds cleanly for Persian (Arabic-Indic digits + decimal separator) or English.
 */
export function formatElapsedSeconds(ms: number, language: Language = "en"): string {
  const sec = Math.max(0.1, ms / 1000);
  const fixed = sec < 10 ? sec.toFixed(1) : Math.round(sec).toString();
  if (language === "fa") {
    const persianDigits = fixed
      .replace(/\./g, "٫")
      .replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
    return `${persianDigits} ثانیه`;
  }
  return `${fixed}s`;
}

/**
 * «قطره‌ها» (Droplets) — lightweight original SVG + CSS thinking/writing indicator.
 * Two small accent-colored droplets smoothly approach, merge, gently stretch, and separate
 * in a continuous ~1.6s loop. Appears glassy in Liquid Glass mode and respects
 * `prefers-reduced-motion` (soft opacity fade only).
 */
export const DropletsIndicator: React.FC<DropletsIndicatorProps> = ({
  mode = "thinking",
  label,
  startedAt,
  showElapsed = true,
  compact = false,
  language = "en",
  className = "",
}) => {
  const uid = useId().replace(/:/g, "");
  const filterId = `droplets-goo-${uid}`;
  const sheenId = `droplets-sheen-${uid}`;

  const [startMs] = useState<number>(() => startedAt ?? Date.now());
  const [elapsedMs, setElapsedMs] = useState<number>(() =>
    startedAt ? Math.max(0, Date.now() - startedAt) : 0
  );

  useEffect(() => {
    if (!showElapsed) return;
    const base = startedAt ?? startMs;
    const timer = window.setInterval(() => {
      setElapsedMs(Math.max(0, Date.now() - base));
    }, 100);
    return () => window.clearInterval(timer);
  }, [showElapsed, startedAt, startMs]);

  const defaultLabel =
    mode === "thinking"
      ? language === "fa"
        ? "در حال فکر کردن"
        : "Thinking"
      : language === "fa"
        ? "در حال نوشتن"
        : "Writing";

  const displayLabel = label ?? defaultLabel;

  return (
    <span
      className={`droplets-indicator inline-flex items-center gap-2 select-none transition-opacity duration-300 ${
        compact ? "text-[12.5px]" : "text-[13.5px]"
      } text-[var(--text-2)] ${className}`}
      role="status"
      aria-live="polite"
    >
      {/* Pure SVG + CSS metaball droplets (clipped & isolated to avoid GPU tile seams) */}
      <svg
        aria-hidden="true"
        width="28"
        height="20"
        viewBox="0 0 28 20"
        className="droplets-svg shrink-0 overflow-hidden"
        style={{ contain: "layout paint" }}
      >
        <defs>
          <filter id={filterId} x="-35%" y="-35%" width="170%" height="170%">
            <feGaussianBlur in="SourceGraphic" stdDeviation="1.7" result="blur" />
            <feColorMatrix
              in="blur"
              mode="matrix"
              values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 18 -7"
              result="goo"
            />
            <feComposite in="SourceGraphic" in2="goo" operator="atop" />
          </filter>
          {/* Specular glass sheen used in Liquid Glass mode */}
          <radialGradient id={sheenId} cx="35%" cy="28%" r="68%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.72" />
            <stop offset="48%" stopColor="#ffffff" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </radialGradient>
        </defs>

        <g className="droplets-goo-group" filter={`url(#${filterId})`}>
          <circle
            className="droplet droplet-a"
            cx="14"
            cy="10"
            r="4.0"
            fill="var(--accent)"
          />
          <circle
            className="droplet droplet-b"
            cx="14"
            cy="10"
            r="3.6"
            fill="var(--accent)"
          />
          {/* Subtle glass highlight circles (visible only in Liquid Glass mode via CSS) */}
          <circle
            className="droplet droplet-a droplet-glass-glint"
            cx="13.2"
            cy="8.8"
            r="3.0"
            fill={`url(#${sheenId})`}
          />
          <circle
            className="droplet droplet-b droplet-glass-glint"
            cx="13.4"
            cy="8.9"
            r="2.7"
            fill={`url(#${sheenId})`}
          />
        </g>
      </svg>

      <span className="text-[var(--text-2)]">{displayLabel}</span>

      {showElapsed && elapsedMs >= 200 && (
        <span className="text-[12px] text-[var(--text-3)] opacity-75 tabular-nums">
          {formatElapsedSeconds(elapsedMs, language)}
        </span>
      )}
    </span>
  );
};
