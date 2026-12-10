import React, { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Download, X } from "lucide-react";
import { withMediaToken } from "../utils/api";

export default function MediaLightbox({ items = [], initialIndex = 0, onClose }) {
  const [index, setIndex] = useState(initialIndex);

  useEffect(() => {
    setIndex(initialIndex);
  }, [initialIndex]);

  useEffect(() => {
    if (!items || items.length === 0) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft" && items.length > 1) {
        setIndex((i) => (i - 1 + items.length) % items.length);
      }
      if (e.key === "ArrowRight" && items.length > 1) {
        setIndex((i) => (i + 1) % items.length);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [items, onClose]);

  if (!items || items.length === 0) return null;
  const current = items[index] || items[0];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex flex-col items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Full screen media viewer"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl flex items-center justify-between text-white pb-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="text-xs sm:text-sm font-medium truncate pr-4">
          {current.original_filename}
          {items.length > 1 ? ` (${index + 1} / ${items.length})` : ""}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <a
            href={withMediaToken(current.download_url)}
            download={current.original_filename}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-white/10 hover:bg-white/20 text-white inline-flex items-center gap-1.5"
          >
            <Download size={14} />
            <span>Download</span>
          </a>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close viewer"
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>
      </div>

      <div
        className="relative flex-1 w-full max-w-5xl flex items-center justify-center min-h-0"
        onClick={(e) => e.stopPropagation()}
      >
        {items.length > 1 && (
          <button
            type="button"
            onClick={() => setIndex((i) => (i - 1 + items.length) % items.length)}
            aria-label="Previous image"
            className="absolute left-2 z-10 p-2.5 rounded-full bg-black/60 hover:bg-black/80 text-white cursor-pointer"
          >
            <ChevronLeft size={20} />
          </button>
        )}

        <img
          src={withMediaToken(current.url)}
          alt={current.original_filename}
          className="max-h-[82vh] max-w-full rounded-xl object-contain shadow-2xl"
        />

        {items.length > 1 && (
          <button
            type="button"
            onClick={() => setIndex((i) => (i + 1) % items.length)}
            aria-label="Next image"
            className="absolute right-2 z-10 p-2.5 rounded-full bg-black/60 hover:bg-black/80 text-white cursor-pointer"
          >
            <ChevronRight size={20} />
          </button>
        )}
      </div>
    </div>
  );
}
