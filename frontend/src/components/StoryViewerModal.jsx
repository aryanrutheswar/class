import React, { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Trash2, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { apiFetch, withMediaToken } from "../utils/api";
import Avatar from "./Avatar";

function timeAgo(iso) {
  const ts = new Date(iso.endsWith("Z") ? iso : `${iso}Z`).getTime();
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "Just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ago`;
}

export default function StoryViewerModal({
  groups = [],
  initialGroupIndex = 0,
  onClose,
  onDeleted,
}) {
  const { user } = useAuth();
  const [groupIdx, setGroupIdx] = useState(initialGroupIndex);
  const [storyIdx, setStoryIdx] = useState(0);
  const [progress, setProgress] = useState(0);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setGroupIdx(initialGroupIndex);
    setStoryIdx(0);
    setProgress(0);
  }, [initialGroupIndex]);

  const activeGroup = groups[groupIdx];
  const stories = activeGroup?.stories || [];
  const activeStory = stories[storyIdx];

  const goNext = () => {
    if (storyIdx + 1 < stories.length) {
      setStoryIdx((i) => i + 1);
      setProgress(0);
    } else if (groupIdx + 1 < groups.length) {
      setGroupIdx((g) => g + 1);
      setStoryIdx(0);
      setProgress(0);
    } else {
      onClose();
    }
  };

  const goPrev = () => {
    if (storyIdx > 0) {
      setStoryIdx((i) => i - 1);
      setProgress(0);
    } else if (groupIdx > 0) {
      const prevStories = groups[groupIdx - 1]?.stories || [];
      setGroupIdx((g) => g - 1);
      setStoryIdx(Math.max(0, prevStories.length - 1));
      setProgress(0);
    }
  };

  // Auto-advance photo stories every 5s
  useEffect(() => {
    if (!activeStory || activeStory.media?.media_type === "video") return;
    setProgress(0);
    const stepMs = 50;
    const durationMs = 5000;
    let elapsed = 0;
    const timer = setInterval(() => {
      elapsed += stepMs;
      setProgress(Math.min(100, (elapsed / durationMs) * 100));
      if (elapsed >= durationMs) {
        clearInterval(timer);
        goNext();
      }
    }, stepMs);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupIdx, storyIdx, activeStory?.id]);

  if (!activeGroup || !activeStory) return null;

  const isOwner = activeStory.author_id === user?.id;

  const handleDelete = async () => {
    if (deleting) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/stories/${activeStory.id}`, { method: "DELETE" });
      onDeleted?.(activeStory.id);
      if (stories.length <= 1 && groups.length <= 1) {
        onClose();
      } else {
        goNext();
      }
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[75] bg-black flex items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-label="Story viewer"
    >
      <div className="relative w-full h-full md:max-w-md md:h-[90vh] md:rounded-3xl overflow-hidden bg-zinc-950 flex flex-col">
        {/* Progress Bars */}
        <div className="absolute top-0 inset-x-0 z-20 p-3 pt-[calc(0.75rem+env(safe-area-inset-top))] space-y-2.5 bg-gradient-to-b from-black/75 via-black/30 to-transparent">
          <div className="flex items-center gap-1">
            {stories.map((s, idx) => {
              const pct =
                idx < storyIdx ? 100 : idx === storyIdx ? progress : 0;
              return (
                <div
                  key={s.id}
                  className="flex-1 h-0.5 rounded-full bg-white/30 overflow-hidden"
                >
                  <div
                    className="h-full bg-white transition-[width] duration-75"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2 text-white">
            <div className="flex items-center gap-2.5 min-w-0">
              <Avatar
                name={activeGroup.author.full_name}
                src={activeGroup.author.avatar_url}
                size="sm"
                highlight
              />
              <div className="min-w-0">
                <div className="text-xs font-bold truncate">
                  @{activeGroup.author.username}
                </div>
                <div className="text-[10px] text-white/75">
                  {timeAgo(activeStory.created_at)}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {isOwner && (
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleDelete}
                  aria-label="Delete story"
                  title="Delete story"
                  className="p-2 rounded-full bg-black/40 hover:bg-rose-600/80 text-white cursor-pointer"
                >
                  <Trash2 size={15} />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close story"
                className="p-2 rounded-full bg-black/40 hover:bg-black/70 text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
          </div>
        </div>

        {/* Story Media */}
        <div className="flex-1 relative flex items-center justify-center bg-black">
          {activeStory.media.media_type === "image" ? (
            <img
              src={withMediaToken(activeStory.media.url)}
              alt={activeStory.caption || "Story"}
              className="w-full h-full object-contain"
            />
          ) : (
            <video
              key={activeStory.id}
              src={withMediaToken(activeStory.media.url)}
              autoPlay
              playsInline
              controls
              onTimeUpdate={(e) => {
                const v = e.currentTarget;
                if (v.duration) {
                  setProgress((v.currentTime / v.duration) * 100);
                }
              }}
              onEnded={goNext}
              className="w-full h-full object-contain"
            />
          )}

          {/* Tap Navigation Zones */}
          <button
            type="button"
            onClick={goPrev}
            aria-label="Previous story"
            className="absolute inset-y-16 left-0 w-1/3 z-10 cursor-pointer focus:outline-none"
          />
          <button
            type="button"
            onClick={goNext}
            aria-label="Next story"
            className="absolute inset-y-16 right-0 w-1/3 z-10 cursor-pointer focus:outline-none"
          />

          {/* Desktop Prev / Next Arrows */}
          {(groupIdx > 0 || storyIdx > 0) && (
            <button
              type="button"
              onClick={goPrev}
              aria-label="Previous"
              className="hidden md:flex absolute left-2 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full bg-black/50 text-white items-center justify-center cursor-pointer"
            >
              <ChevronLeft size={18} />
            </button>
          )}
          <button
            type="button"
            onClick={goNext}
            aria-label="Next"
            className="hidden md:flex absolute right-2 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full bg-black/50 text-white items-center justify-center cursor-pointer"
          >
            <ChevronRight size={18} />
          </button>
        </div>

        {/* Caption Overlay */}
        {activeStory.caption && (
          <div className="absolute bottom-0 inset-x-0 z-20 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] bg-gradient-to-t from-black/80 via-black/40 to-transparent text-white text-center">
            <p className="text-sm leading-snug">{activeStory.caption}</p>
          </div>
        )}
      </div>
    </div>
  );
}
