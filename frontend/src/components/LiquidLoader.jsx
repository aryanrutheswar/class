/*
From Uiverse.io by ShaikhWahid99 - https://uiverse.io/ShaikhWahid99/warm-emu-89
MIT License, Copyright (c) ShaikhWahid99
*/
import React from "react";

export default function LiquidLoader({ label = "Loading" }) {
  return (
    <div className="cc-liquid-loader" role="status" aria-live="polite">
      <div className="cc-loading-text">
        {label}
        <span className="cc-loading-dot">.</span>
        <span className="cc-loading-dot">.</span>
        <span className="cc-loading-dot">.</span>
      </div>

      <div className="cc-loader-track">
        <div className="cc-liquid-fill" />
      </div>
    </div>
  );
}
