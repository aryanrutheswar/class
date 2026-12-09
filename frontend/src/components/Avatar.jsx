import React from "react";

export default function Avatar({ name = "Student", size = "md", highlight = false }) {
  const initials = (name || "S")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("");

  const sizeMap = {
    xs: "w-7 h-7 text-[11px]",
    sm: "w-9 h-9 text-xs",
    md: "w-11 h-11 text-sm",
    lg: "w-16 h-16 text-lg",
    xl: "w-20 h-20 text-xl",
  };

  return (
    <div
      className={`${sizeMap[size] || sizeMap.md} shrink-0 rounded-full flex items-center justify-center font-semibold select-none theme-transition`}
      style={{
        backgroundColor: highlight ? "var(--accent-color)" : "var(--accent-soft)",
        color: highlight ? "var(--accent-fg)" : "var(--accent-ink)",
        border: "1px solid var(--accent-border)",
      }}
      aria-hidden="true"
    >
      {initials || "CC"}
    </div>
  );
}
