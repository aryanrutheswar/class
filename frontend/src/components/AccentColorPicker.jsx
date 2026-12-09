import React, { useEffect, useRef, useState } from "react";
import anime from "animejs";
import { Check, Pipette } from "lucide-react";
import {
  ACCENT_PRESETS,
  getContrastColor,
  isValidHexColor,
  normalizeHex,
  prefersReducedMotion,
} from "../utils/theme";

export default function AccentColorPicker({ value, onChange, animateEntrance = true }) {
  const normalized = normalizeHex(value);
  const [hexInput, setHexInput] = useState(normalized);
  const [hexError, setHexError] = useState("");
  const gridRef = useRef(null);
  const indicatorRef = useRef(null);

  useEffect(() => {
    setHexInput(normalized);
    setHexError("");
  }, [normalized]);

  useEffect(() => {
    if (!animateEntrance || prefersReducedMotion() || !gridRef.current) return;
    const items = gridRef.current.querySelectorAll(".accent-swatch-card");
    anime({
      targets: items,
      opacity: [0, 1],
      translateY: [12, 0],
      scale: [0.94, 1],
      delay: anime.stagger(35),
      duration: 420,
      easing: "easeOutCubic",
    });
  }, [animateEntrance]);

  useEffect(() => {
    if (prefersReducedMotion() || !indicatorRef.current) return;
    anime({
      targets: indicatorRef.current,
      scale: [0.6, 1],
      opacity: [0.3, 1],
      duration: 260,
      easing: "easeOutBack",
    });
  }, [normalized]);

  const handleSelectPreset = (hex) => {
    setHexError("");
    onChange(hex);
  };

  const handleCustomPickerChange = (e) => {
    const picked = e.target.value.toUpperCase();
    setHexInput(picked);
    setHexError("");
    onChange(picked);
  };

  const handleHexTextChange = (e) => {
    let val = e.target.value.trim().toUpperCase();
    if (val && !val.startsWith("#")) {
      val = `#${val}`;
    }
    setHexInput(val);
    if (isValidHexColor(val)) {
      setHexError("");
      onChange(val);
    } else {
      setHexError("Enter a valid 6-digit HEX code (e.g. #10B981)");
    }
  };

  const isPresetSelected = ACCENT_PRESETS.some((p) => p.hex === normalized);

  return (
    <div className="space-y-4">
      <div
        ref={gridRef}
        className="grid grid-cols-2 sm:grid-cols-5 gap-3"
        role="radiogroup"
        aria-label="Accent colour presets"
      >
        {ACCENT_PRESETS.map((preset) => {
          const selected = normalized === preset.hex;
          const checkColor = getContrastColor(preset.hex);
          return (
            <button
              key={preset.hex}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => handleSelectPreset(preset.hex)}
              className="accent-swatch-card cc-pop-front group relative flex items-center gap-3 p-3 rounded-xl text-left cursor-pointer cc-ring-focus"
              style={{
                backgroundColor: selected
                  ? "var(--surface-elevated)"
                  : "var(--surface)",
                border: selected
                  ? `1.5px solid var(--accent-ink)`
                  : "1px solid var(--border)",
                boxShadow: selected
                  ? "0 0 0 3px var(--accent-soft)"
                  : "none",
              }}
            >
              <span
                className="relative w-8 h-8 rounded-full shrink-0 flex items-center justify-center shadow-sm transition-transform duration-150 group-hover:scale-105"
                style={{
                  backgroundColor: preset.hex,
                  border:
                    preset.hex === "#FFFFFF"
                      ? "1px solid rgba(161,161,170,0.45)"
                      : "1px solid rgba(255,255,255,0.12)",
                }}
              >
                {selected && (
                  <span ref={indicatorRef} className="flex items-center justify-center">
                    <Check size={15} strokeWidth={2.8} style={{ color: checkColor }} />
                  </span>
                )}
              </span>
              <div className="min-w-0">
                <div
                  className="text-xs font-semibold truncate"
                  style={{ color: "var(--text-primary)" }}
                >
                  {preset.name}
                </div>
                <div
                  className="text-[11px] font-mono"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {preset.hex}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Custom HEX picker */}
      <div
        className="cc-pop-front p-3.5 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 theme-transition"
        style={{
          backgroundColor: "var(--surface-elevated)",
          border: !isPresetSelected
            ? "1.5px solid var(--accent-ink)"
            : "1px solid var(--border)",
        }}
      >
        <div className="flex items-center gap-3">
          <label
            htmlFor="custom-accent-picker"
            className="relative w-9 h-9 rounded-full cursor-pointer shrink-0 flex items-center justify-center overflow-hidden border"
            style={{
              backgroundColor: normalized,
              borderColor: "var(--border)",
            }}
            title="Pick a custom colour"
          >
            <Pipette
              size={15}
              style={{ color: getContrastColor(normalized) }}
            />
            <input
              id="custom-accent-picker"
              type="color"
              value={normalized}
              onChange={handleCustomPickerChange}
              className="sr-only"
              aria-label="Custom accent colour picker"
            />
          </label>
          <div>
            <div className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>
              Custom HEX Colour
            </div>
            <div className="text-xs" style={{ color: "var(--text-secondary)" }}>
              Pick any colour or paste a 6-digit HEX code
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:items-end gap-1">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={hexInput}
              onChange={handleHexTextChange}
              maxLength={7}
              placeholder="#10B981"
              aria-label="Custom HEX colour code"
              className="cc-input px-3 py-1.5 text-sm font-mono w-32 uppercase"
            />
            <label
              htmlFor="custom-accent-picker"
              className="px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors"
              style={{
                backgroundColor: "var(--surface)",
                border: "1px solid var(--border)",
                color: "var(--text-primary)",
              }}
            >
              Picker
            </label>
          </div>
          {hexError && (
            <span className="text-[11px] text-rose-400">{hexError}</span>
          )}
        </div>
      </div>
    </div>
  );
}
