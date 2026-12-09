import React, { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { Award, Loader2, Sparkles, X } from "lucide-react";
import { apiFetch } from "../utils/api";
import { prefersReducedMotion } from "../utils/theme";

const CATEGORIES = [
  "Achievement",
  "Project",
  "Hackathon",
  "Research",
  "Milestone",
  "Certification",
];

export default function CreatePostModal({ open, onClose, onCreated }) {
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [category, setCategory] = useState("Achievement");
  const [tags, setTags] = useState("");
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState("");
  const cardRef = useRef(null);

  useEffect(() => {
    if (!open || prefersReducedMotion() || !cardRef.current) return;
    gsap.fromTo(
      cardRef.current,
      { y: 20, scale: 0.96, opacity: 0 },
      { y: 0, scale: 1, opacity: 1, duration: 0.28, ease: "power3.out" }
    );
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setPosting(true);
    try {
      const created = await apiFetch("/api/posts", {
        method: "POST",
        body: JSON.stringify({ title, content, category, tags }),
      });
      setTitle("");
      setContent("");
      setTags("");
      setCategory("Achievement");
      if (onCreated) onCreated(created);
      onClose();
    } catch (err) {
      setError(err.message || "Could not publish achievement");
    } finally {
      setPosting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Create achievement post"
    >
      <div
        ref={cardRef}
        className="cc-card cc-no-pop w-full max-w-lg overflow-hidden"
      >
        <div
          className="px-5 py-4 border-b flex items-center justify-between"
          style={{ borderColor: "var(--border)" }}
        >
          <div className="flex items-center gap-2 font-display font-bold text-base">
            <Sparkles size={17} style={{ color: "var(--accent-ink)" }} />
            <span>Create New Achievement</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg cursor-pointer transition-colors"
            style={{ color: "var(--text-secondary)" }}
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="p-3 rounded-xl text-xs font-medium bg-rose-500/10 border border-rose-500/30 text-rose-500">
              {error}
            </div>
          )}

          {/* Category Pills */}
          <div className="space-y-1.5">
            <span
              className="text-xs font-semibold block"
              style={{ color: "var(--text-secondary)" }}
            >
              Category
            </span>
            <div className="flex flex-wrap gap-1.5">
              {CATEGORIES.map((c) => {
                const active = category === c;
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCategory(c)}
                    className="px-3 py-1 rounded-full text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                    style={{
                      backgroundColor: active
                        ? "var(--accent-color)"
                        : "var(--surface-elevated)",
                      color: active ? "var(--accent-fg)" : "var(--text-secondary)",
                      border: active
                        ? "1px solid var(--accent-border)"
                        : "1px solid var(--border)",
                    }}
                  >
                    <Award size={11} />
                    {c}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="modal-post-title"
              className="text-xs font-semibold block"
              style={{ color: "var(--text-secondary)" }}
            >
              Headline
            </label>
            <input
              id="modal-post-title"
              type="text"
              required
              minLength={3}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Achievement headline"
              className="cc-input w-full px-3.5 py-2.5 text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="modal-post-content"
              className="text-xs font-semibold block"
              style={{ color: "var(--text-secondary)" }}
            >
              Caption / Details
            </label>
            <textarea
              id="modal-post-content"
              required
              minLength={3}
              rows={4}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Share what you built, learned, or accomplished..."
              className="cc-input w-full px-3.5 py-2.5 text-sm resize-y"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="modal-post-tags"
              className="text-xs font-semibold block"
              style={{ color: "var(--text-secondary)" }}
            >
              Tags
            </label>
            <input
              id="modal-post-tags"
              type="text"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="Tags (comma-separated)"
              className="cc-input w-full px-3.5 py-2 text-xs"
            />
          </div>

          <div
            className="pt-3 border-t flex items-center justify-end gap-2.5"
            style={{ borderColor: "var(--border)" }}
          >
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer border"
              style={{
                backgroundColor: "var(--surface-elevated)",
                borderColor: "var(--border)",
                color: "var(--text-primary)",
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={posting}
              className="cc-btn-accent cc-pill-btn px-5 py-2 text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {posting && <Loader2 size={14} className="animate-spin" />}
              <span>{posting ? "Publishing..." : "Publish Achievement"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
