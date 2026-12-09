import React from "react";
import { Check, Monitor, Moon, Sun } from "lucide-react";

const OPTIONS = [
  {
    id: "dark",
    label: "Dark",
    description: "Pure black & charcoal surfaces",
    icon: Moon,
  },
  {
    id: "light",
    label: "Light",
    description: "Crisp white minimal surfaces",
    icon: Sun,
  },
  {
    id: "system",
    label: "System",
    description: "Follows your device appearance",
    icon: Monitor,
  },
];

function MiniPreview({ mode, accentColor }) {
  if (mode === "system") {
    return (
      <div className="w-full h-16 rounded-lg overflow-hidden border border-zinc-700/60 flex">
        <div className="w-1/2 bg-black p-2 flex flex-col justify-between">
          <div className="h-1.5 w-8 rounded-full bg-zinc-700" />
          <div className="space-y-1">
            <div className="h-2 w-full rounded bg-zinc-900 border border-zinc-800" />
            <div className="h-2 w-3/4 rounded" style={{ backgroundColor: accentColor }} />
          </div>
        </div>
        <div className="w-1/2 bg-zinc-50 p-2 flex flex-col justify-between">
          <div className="h-1.5 w-8 rounded-full bg-zinc-300" />
          <div className="space-y-1">
            <div className="h-2 w-full rounded bg-white border border-zinc-200" />
            <div className="h-2 w-3/4 rounded" style={{ backgroundColor: accentColor }} />
          </div>
        </div>
      </div>
    );
  }

  const isDark = mode === "dark";
  return (
    <div
      className="w-full h-16 rounded-lg p-2.5 flex flex-col justify-between border"
      style={{
        backgroundColor: isDark ? "#000000" : "#F6F6F7",
        borderColor: isDark ? "#27272A" : "#E4E4E7",
      }}
    >
      <div className="flex items-center justify-between">
        <div
          className="h-2 w-12 rounded-full"
          style={{ backgroundColor: isDark ? "#27272A" : "#D4D4D8" }}
        />
        <div
          className="h-2.5 w-2.5 rounded-full"
          style={{ backgroundColor: accentColor }}
        />
      </div>
      <div
        className="rounded-md p-1.5 flex items-center justify-between border"
        style={{
          backgroundColor: isDark ? "#111111" : "#FFFFFF",
          borderColor: isDark ? "#27272A" : "#E4E4E7",
        }}
      >
        <div
          className="h-1.5 w-14 rounded-full"
          style={{ backgroundColor: isDark ? "#52525B" : "#A1A1AA" }}
        />
        <div
          className="h-2.5 w-7 rounded"
          style={{ backgroundColor: accentColor }}
        />
      </div>
    </div>
  );
}

export default function AppearanceSelector({ value, accentColor, onChange }) {
  return (
    <div
      className="grid grid-cols-1 sm:grid-cols-3 gap-3.5"
      role="radiogroup"
      aria-label="Appearance mode"
    >
      {OPTIONS.map((opt) => {
        const Icon = opt.icon;
        const selected = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(opt.id)}
            className="cc-pop-front p-3.5 rounded-2xl text-left cursor-pointer cc-ring-focus flex flex-col gap-3"
            style={{
              backgroundColor: selected
                ? "var(--surface-elevated)"
                : "var(--surface)",
              border: selected
                ? "1.5px solid var(--accent-ink)"
                : "1px solid var(--border)",
              boxShadow: selected ? "0 0 0 3px var(--accent-soft)" : "none",
            }}
          >
            <MiniPreview mode={opt.id} accentColor={accentColor} />
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <Icon
                  size={16}
                  style={{
                    color: selected
                      ? "var(--accent-ink)"
                      : "var(--text-secondary)",
                  }}
                />
                <div>
                  <div
                    className="text-sm font-semibold"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {opt.label}
                  </div>
                  <div
                    className="text-xs"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {opt.description}
                  </div>
                </div>
              </div>
              {selected && (
                <span
                  className="w-5 h-5 rounded-full flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: "var(--accent-color)",
                    color: "var(--accent-fg)",
                  }}
                >
                  <Check size={12} strokeWidth={3} />
                </span>
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
}
