import React from "react";

export default function Menu01Icon({
  size = 18,
  isOpen = false,
  className = "",
  style,
}) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      className={`cc-menu01 ${isOpen ? "cc-menu01-open" : ""} ${className}`}
      style={style}
      aria-hidden="true"
    >
      <line
        className="cc-menu01-line1"
        x1="4"
        y1="5"
        x2="20"
        y2="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <line
        className="cc-menu01-line2"
        x1="4"
        y1="12"
        x2="20"
        y2="12"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <line
        className="cc-menu01-line3"
        x1="4"
        y1="19"
        x2="20"
        y2="19"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
