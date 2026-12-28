import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  hexToRgb,
  rgbToHsv,
  hsvToHex,
  isValidHex,
  normalizeHex,
  HsvColor,
} from "../../lib/colorUtils";

interface CustomColorPickerProps {
  label: string;
  description?: string;
  value: string;
  onChange: (hex: string) => void;
}

/**
 * Minimal custom color picker (no native browser input[type=color]).
 * Features: 2D Saturation/Value plane, Hue slider bar, and live HEX input.
 */
export const CustomColorPicker: React.FC<CustomColorPickerProps> = ({
  label,
  description,
  value,
  onChange,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [hsv, setHsv] = useState<HsvColor>(() => rgbToHsv(hexToRgb(value)));
  const [hexDraft, setHexDraft] = useState(() => normalizeHex(value, "#262624"));

  const containerRef = useRef<HTMLDivElement>(null);
  const svPlaneRef = useRef<HTMLDivElement>(null);
  const hueBarRef = useRef<HTMLDivElement>(null);
  const draggingSv = useRef(false);
  const draggingHue = useRef(false);

  // Sync external value changes when not actively dragging
  useEffect(() => {
    if (!draggingSv.current && !draggingHue.current) {
      const norm = normalizeHex(value, "#262624");
      setHexDraft(norm);
      const nextHsv = rgbToHsv(hexToRgb(norm));
      // Preserve current hue for achromatic colors so the hue bar doesn't jump to red
      setHsv((prev) => ({
        h: nextHsv.s < 1 ? prev.h : nextHsv.h,
        s: nextHsv.s,
        v: nextHsv.v,
      }));
    }
  }, [value]);

  // Close popover on outside click or Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [isOpen]);

  const emitHsv = useCallback(
    (next: HsvColor) => {
      setHsv(next);
      const hex = hsvToHex(next);
      setHexDraft(hex);
      onChange(hex);
    },
    [onChange]
  );

  const updateSvFromClient = useCallback(
    (clientX: number, clientY: number) => {
      const rect = svPlaneRef.current?.getBoundingClientRect();
      if (!rect || rect.width === 0 || rect.height === 0) return;
      const s = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
      const v = Math.max(
        0,
        Math.min(100, (1 - (clientY - rect.top) / rect.height) * 100)
      );
      emitHsv({ h: hsv.h, s, v });
    },
    [emitHsv, hsv.h]
  );

  const updateHueFromClient = useCallback(
    (clientX: number) => {
      const rect = hueBarRef.current?.getBoundingClientRect();
      if (!rect || rect.width === 0) return;
      const h = Math.max(
        0,
        Math.min(360, ((clientX - rect.left) / rect.width) * 360)
      );
      emitHsv({ h, s: hsv.s, v: hsv.v });
    },
    [emitHsv, hsv.s, hsv.v]
  );

  useEffect(() => {
    const handleMove = (e: PointerEvent) => {
      if (draggingSv.current) {
        e.preventDefault();
        updateSvFromClient(e.clientX, e.clientY);
      } else if (draggingHue.current) {
        e.preventDefault();
        updateHueFromClient(e.clientX);
      }
    };
    const handleUp = () => {
      draggingSv.current = false;
      draggingHue.current = false;
    };
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
    };
  }, [updateSvFromClient, updateHueFromClient]);

  const handleHexInput = (raw: string) => {
    setHexDraft(raw);
    if (isValidHex(raw)) {
      const norm = normalizeHex(raw);
      setHsv(rgbToHsv(hexToRgb(norm)));
      onChange(norm);
    }
  };

  const handleHexBlur = () => {
    if (!isValidHex(hexDraft)) {
      setHexDraft(normalizeHex(value, "#262624"));
    } else {
      setHexDraft(normalizeHex(hexDraft));
    }
  };

  const normalizedDisplay = normalizeHex(value, "#262624");
  const pureHueHex = hsvToHex({ h: hsv.h, s: 100, v: 100 });

  return (
    <div ref={containerRef} className="relative">
      <div className="flex items-center justify-between gap-4 py-2.5">
        <div className="min-w-0">
          <div className="text-[13.5px] font-medium text-[var(--text)] leading-snug">
            {label}
          </div>
          {description && (
            <div className="text-[12px] text-[var(--text-3)] leading-snug">
              {description}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setIsOpen((v) => !v)}
          className="glass-control flex items-center gap-2.5 px-2.5 py-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer shrink-0"
          aria-expanded={isOpen}
          aria-label={`${label}: ${normalizedDisplay}`}
        >
          <span
            className="w-5 h-5 rounded-[5px] border border-[var(--border-strong-token)] shrink-0"
            style={{ backgroundColor: normalizedDisplay }}
          />
          <span
            dir="ltr"
            className="font-mono text-[12px] text-[var(--text)] uppercase tracking-wide w-[62px] text-center"
          >
            {normalizedDisplay}
          </span>
        </button>
      </div>

      {isOpen && (
        <div
          dir="ltr"
          className="glass-surface absolute end-0 top-full mt-1.5 z-50 w-[240px] p-3 rounded-[var(--radius-card)] bg-[var(--surface-raised)] border border-[var(--border)] space-y-3 animate-fadeIn"
          style={{
            boxShadow:
              "0 12px 32px rgba(0, 0, 0, 0.24), 0 2px 6px rgba(0, 0, 0, 0.12)",
          }}
        >
          {/* 2D Saturation / Value Plane */}
          <div
            ref={svPlaneRef}
            onPointerDown={(e) => {
              e.preventDefault();
              draggingSv.current = true;
              updateSvFromClient(e.clientX, e.clientY);
            }}
            className="relative w-full h-[144px] rounded-[8px] cursor-crosshair select-none touch-none overflow-hidden border border-[var(--border)]"
            style={{
              backgroundColor: pureHueHex,
              backgroundImage:
                "linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent)",
            }}
          >
            <span
              className="absolute w-3.5 h-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white pointer-events-none"
              style={{
                left: `${hsv.s}%`,
                top: `${100 - hsv.v}%`,
                boxShadow: "0 0 0 1px rgba(0,0,0,0.45)",
                backgroundColor: normalizedDisplay,
              }}
            />
          </div>

          {/* Hue Slider Bar */}
          <div
            ref={hueBarRef}
            onPointerDown={(e) => {
              e.preventDefault();
              draggingHue.current = true;
              updateHueFromClient(e.clientX);
            }}
            className="relative w-full h-3.5 rounded-full cursor-pointer select-none touch-none border border-[var(--border)]"
            style={{
              background:
                "linear-gradient(to right, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%)",
            }}
          >
            <span
              className="absolute top-1/2 w-4 h-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white pointer-events-none"
              style={{
                left: `${(hsv.h / 360) * 100}%`,
                backgroundColor: pureHueHex,
                boxShadow: "0 0 0 1px rgba(0,0,0,0.4)",
              }}
            />
          </div>

          {/* HEX Input Row */}
          <div className="flex items-center gap-2">
            <span
              className="w-7 h-7 rounded-[6px] border border-[var(--border-strong-token)] shrink-0"
              style={{ backgroundColor: normalizedDisplay }}
            />
            <input
              type="text"
              dir="ltr"
              value={hexDraft}
              onChange={(e) => handleHexInput(e.target.value)}
              onBlur={handleHexBlur}
              onKeyDown={(e) => {
                if (e.key === "Enter") setIsOpen(false);
              }}
              maxLength={7}
              spellCheck={false}
              className="flex-1 h-7 px-2 rounded-[6px] bg-[var(--canvas)] border border-[var(--border)] focus:border-[var(--focus-border)] font-mono text-[12px] text-[var(--text)] uppercase tracking-wide outline-none"
              placeholder="#262624"
            />
          </div>
        </div>
      )}
    </div>
  );
};
