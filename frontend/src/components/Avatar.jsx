import React, { useEffect, useState } from "react";
import { withMediaToken } from "../utils/api";

export default function Avatar({
  name = "Student",
  src = "",
  size = "md",
  highlight = false,
}) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [src]);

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

  const resolvedSrc =
    src && !imgFailed
      ? src.startsWith("blob:") || src.startsWith("data:") || src.startsWith("http")
        ? src
        : withMediaToken(src)
      : "";

  return (
    <div
      className={`${sizeMap[size] || sizeMap.md} shrink-0 rounded-full overflow-hidden flex items-center justify-center font-semibold select-none theme-transition`}
      style={{
        backgroundColor: highlight ? "var(--accent-color)" : "var(--accent-soft)",
        color: highlight ? "var(--accent-fg)" : "var(--accent-ink)",
        border: "1px solid var(--accent-border)",
      }}
      aria-hidden="true"
    >
      {resolvedSrc ? (
        <img
          src={resolvedSrc}
          alt={name || "Profile avatar"}
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        initials || "CC"
      )}
    </div>
  );
}
