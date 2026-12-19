import React, { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Eye, Loader2, Send, Trash2, X } from "lucide-react";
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
  const [showViewers, setShowViewers] = useState(false);
  const [viewers, setViewers] = useState([]);
  const [loadingViewers, setLoadingViewers] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [sendingReply, setSendingReply] = useState(false);
  const [replySent, setReplySent] = useState(false);
  const [replyFocused, setReplyFocused] = useState(false);

  useEffect(() => {
    setGroupIdx(initialGroupIndex);
    setStoryIdx(0);
    setProgress(0);
    setShowViewers(false);
    setReplyText("");
    setReplySent(false);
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

  // Auto-advance photo stories every 5s (paused while typing reply or viewing viewers)
  useEffect(() => {
    if (!activeStory || activeStory.media?.media_type === "video" || showViewers || replyFocused) return;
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
  }, [groupIdx, storyIdx, activeStory?.id, showViewers, replyFocused]);

  // Record story view for non-owners
  useEffect(() => {
    if (!activeStory || activeStory.author_id === user?.id) return;
    apiFetch(`/api/stories/${activeStory.id}/view`, { method: "POST" }).catch(() => {});
  }, [activeStory?.id, activeStory?.author_id, user?.id]);

  if (!activeGroup || !activeStory) return null;

  const isOwner = activeStory.author_id === user?.id;

  const handleOpenViewers = async () => {
    setShowViewers(true);
    setLoadingViewers(true);
    try {
      const list = await apiFetch(`/api/stories/${activeStory.id}/viewers`);
      setViewers(Array.isArray(list) ? list : []);
    } catch {
      setViewers([]);
    } finally {
      setLoadingViewers(false);
    }
  };

  const handleSendStoryReply = async (e) => {
    e.preventDefault();
    if (!replyText.trim() || sendingReply) return;
    setSendingReply(true);
    try {
      await apiFetch(`/api/stories/${activeStory.id}/reply`, {
        method: "POST",
        body: JSON.stringify({ content: replyText.trim() }),
      });
      setReplyText("");
      setReplySent(true);
      setTimeout(() => setReplySent(false), 2000);
    } finally {
      setSendingReply(false);
    }
  };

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

        {/* Bottom Overlay: Caption + Viewers (owner) or Reply to DM (viewer) */}
        <div className="absolute bottom-0 inset-x-0 z-20 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] bg-gradient-to-t from-black/85 via-black/45 to-transparent space-y-2.5">
          {activeStory.caption && (
            <p className="text-sm text-white text-center leading-snug">
              {activeStory.caption}
            </p>
          )}
          {isOwner ? (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={handleOpenViewers}
                className="px-3.5 py-1.5 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-sm text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Eye size={14} />
                <span>{activeStory.views_count || 0} views</span>
              </button>
            </div>
          ) : (
            <form onSubmit={handleSendStoryReply} className="flex items-center gap-2">
              <input
                type="text"
                value={replyText}
                onFocus={() => setReplyFocused(true)}
                onBlur={() => setReplyFocused(false)}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder={replySent ? "Sent to DM!" : "Reply to story..."}
                className="flex-1 min-w-0 px-3.5 py-2 rounded-full bg-white/15 text-white placeholder-white/70 border border-white/25 text-xs focus:outline-none focus:border-white/60"
              />
              <button
                type="submit"
                disabled={!replyText.trim() || sendingReply}
                aria-label="Send story reply"
                className="w-9 h-9 rounded-full bg-[#EBBA27] text-slate-900 flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
              >
                {sendingReply ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Send size={14} />
                )}
              </button>
            </form>
          )}
        </div>

        {/* Story Viewers Sheet */}
        {showViewers && (
          <div className="absolute inset-0 z-30 bg-black/75 backdrop-blur-sm flex items-end">
            <div className="w-full rounded-t-3xl bg-zinc-900 text-white p-4 space-y-3 max-h-[65%] flex flex-col">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-bold">
                  <Eye size={16} />
                  <span>Viewers ({viewers.length})</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowViewers(false)}
                  className="p-1.5 rounded-full bg-white/10 cursor-pointer"
                >
                  <X size={15} />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto space-y-2">
                {loadingViewers ? (
                  <div className="py-6 text-center text-xs text-white/70">
                    Loading viewers...
                  </div>
                ) : viewers.length === 0 ? (
                  <div className="py-6 text-center text-xs text-white/70">
                    No viewers yet.
                  </div>
                ) : (
                  viewers.map((v) => (
                    <div key={v.id} className="flex items-center gap-2.5 py-1">
                      <Avatar name={v.full_name} src={v.avatar_url} size="sm" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{v.full_name}</div>
                        <div className="text-[11px] text-white/60 truncate">@{v.username}</div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
