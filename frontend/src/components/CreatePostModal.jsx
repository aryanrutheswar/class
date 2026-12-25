import React, { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { Award, BarChart2, Camera, Image as ImageIcon, Loader2, Plus, Sparkles, Video, X } from "lucide-react";
import { apiFetch, uploadMediaFile } from "../utils/api";
import { prefersReducedMotion } from "../utils/theme";
import CameraCaptureModal from "./CameraCaptureModal";

const CATEGORIES = [
  "Achievement",
  "Project",
  "Hackathon",
  "Research",
  "Milestone",
  "Certification",
];

const MAX_POST_IMAGES = 10;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_VIDEO_BYTES = 100 * 1024 * 1024;

export default function CreatePostModal({ open, onClose, onCreated }) {
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [category, setCategory] = useState("Achievement");
  const [tags, setTags] = useState("");
  const [attachments, setAttachments] = useState([]); // { id, file, type, previewUrl, progress }
  const [shareToStory, setShareToStory] = useState(false);
  const [showPoll, setShowPoll] = useState(false);
  const [pollOptions, setPollOptions] = useState(["", ""]);
  const [communities, setCommunities] = useState([]);
  const [communityId, setCommunityId] = useState("");
  const [cameraOpen, setCameraOpen] = useState(false);
  const [posting, setPosting] = useState(false);
  const [overallProgress, setOverallProgress] = useState(0);
  const [error, setError] = useState("");

  const cardRef = useRef(null);
  const imageInputRef = useRef(null);
  const videoInputRef = useRef(null);
  const mobileCameraInputRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    apiFetch("/api/communities")
      .then((list) => setCommunities(Array.isArray(list) ? list : []))
      .catch(() => {});
  }, [open]);

  useEffect(() => {
    if (!open || prefersReducedMotion() || !cardRef.current) return;
    gsap.fromTo(
      cardRef.current,
      { y: 20, scale: 0.96, opacity: 0 },
      { y: 0, scale: 1, opacity: 1, duration: 0.28, ease: "power3.out" }
    );
  }, [open]);

  useEffect(() => {
    return () => {
      attachments.forEach((a) => {
        if (a.previewUrl) URL.revokeObjectURL(a.previewUrl);
      });
    };
  }, [attachments]);

  if (!open) return null;

  const handleSelectImages = (e) => {
    setError("");
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (!files.length) return;

    const currentImages = attachments.filter((a) => a.type === "image").length;
    if (currentImages + files.length > MAX_POST_IMAGES) {
      setError(`Maximum ${MAX_POST_IMAGES} images allowed per post.`);
      return;
    }

    const next = [];
    for (const file of files) {
      if (file.size > MAX_IMAGE_BYTES) {
        setError(`"${file.name}" exceeds the 10 MB image limit.`);
        return;
      }
      next.push({
        id: `${Date.now()}-${Math.random()}`,
        file,
        type: "image",
        previewUrl: URL.createObjectURL(file),
      });
    }
    setAttachments((prev) => [...prev, ...next]);
  };

  const handleSelectVideo = (e) => {
    setError("");
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (attachments.some((a) => a.type === "video")) {
      setError("Only 1 video is allowed per post.");
      return;
    }
    if (file.size > MAX_VIDEO_BYTES) {
      setError(`"${file.name}" exceeds the 100 MB video limit.`);
      return;
    }
    setAttachments((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random()}`,
        file,
        type: "video",
        previewUrl: URL.createObjectURL(file),
      },
    ]);
  };

  const handleOpenCamera = () => {
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || "");
    if (isMobile) {
      mobileCameraInputRef.current?.click();
    } else {
      setCameraOpen(true);
    }
  };

  const handleCapturedPhoto = (file) => {
    if (!file) return;
    const currentImages = attachments.filter((a) => a.type === "image").length;
    if (currentImages + 1 > MAX_POST_IMAGES) {
      setError(`Maximum ${MAX_POST_IMAGES} images allowed per post.`);
      return;
    }
    setAttachments((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random()}`,
        file,
        type: "image",
        previewUrl: URL.createObjectURL(file),
      },
    ]);
  };

  const removeAttachment = (id) => {
    setAttachments((prev) => {
      const target = prev.find((a) => a.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((a) => a.id !== id);
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (posting) return;
    setError("");
    if (!content.trim() && attachments.length === 0) {
      setError("Add a caption or attach at least one photo or video.");
      return;
    }

    setPosting(true);
    setOverallProgress(0);
    try {
      const mediaIds = [];
      for (let i = 0; i < attachments.length; i += 1) {
        const item = attachments[i];
        const uploaded = await uploadMediaFile(item.file, {
          scope: "post",
          onProgress: (pct) => {
            const total = Math.round(((i + pct / 100) / attachments.length) * 100);
            setOverallProgress(total);
          },
        });
        mediaIds.push(uploaded.id);
      }

      const validPollOptions = showPoll
        ? pollOptions.map((o) => o.trim()).filter(Boolean)
        : [];
      if (showPoll && validPollOptions.length < 2) {
        setError("Please provide at least 2 poll options.");
        setPosting(false);
        return;
      }

      const created = await apiFetch("/api/posts", {
        method: "POST",
        body: JSON.stringify({
          title,
          content,
          category,
          tags,
          media_ids: mediaIds,
          share_to_story: shareToStory && mediaIds.length > 0,
          poll_options: validPollOptions,
          community_id: communityId ? Number(communityId) : null,
        }),
      });

      attachments.forEach((a) => {
        if (a.previewUrl) URL.revokeObjectURL(a.previewUrl);
      });
      setTitle("");
      setContent("");
      setTags("");
      setAttachments([]);
      setShareToStory(false);
      setShowPoll(false);
      setPollOptions(["", ""]);
      setCommunityId("");
      setCategory("Achievement");
      setOverallProgress(0);
      if (onCreated) onCreated(created);
      onClose();
    } catch (err) {
      setError(err.message || "Could not publish achievement");
    } finally {
      setPosting(false);
    }
  };

  return (
    <>
    <div
      className="fixed inset-0 z-[60] bg-black/55 backdrop-blur-sm flex items-center justify-center md:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Create achievement post"
    >
      <div
        ref={cardRef}
        className="cc-card cc-no-pop w-full md:max-w-lg max-md:h-dvh max-md:max-h-dvh md:max-h-[90vh] max-md:rounded-none max-md:border-0 flex flex-col overflow-hidden"
      >
        <div
          className="px-4 md:px-5 py-3.5 md:py-4 max-md:pt-[calc(0.875rem+env(safe-area-inset-top))] border-b flex items-center justify-between shrink-0"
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

        <form onSubmit={handleSubmit} className="p-4 md:p-5 max-md:pb-[calc(1rem+env(safe-area-inset-bottom))] space-y-4 overflow-y-auto flex-1">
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
              rows={3}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Share what you built, learned, or accomplished..."
              className="cc-input w-full px-3.5 py-2.5 text-sm resize-y"
            />
          </div>

          {/* Photo & Video Attachments */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={imageInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                multiple
                onChange={handleSelectImages}
                className="hidden"
              />
              <input
                ref={videoInputRef}
                type="file"
                accept="video/mp4,video/webm,video/quicktime"
                onChange={handleSelectVideo}
                className="hidden"
              />
              <input
                ref={mobileCameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleSelectImages}
                className="hidden"
              />

              <button
                type="button"
                disabled={posting}
                onClick={handleOpenCamera}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 border cursor-pointer"
                style={{
                  backgroundColor: "var(--accent-soft)",
                  borderColor: "var(--accent-border)",
                  color: "var(--accent-ink)",
                }}
              >
                <Camera size={14} />
                <span>Camera</span>
              </button>

              <button
                type="button"
                disabled={posting}
                onClick={() => imageInputRef.current?.click()}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 border cursor-pointer"
                style={{
                  backgroundColor: "var(--surface-elevated)",
                  borderColor: "var(--border)",
                  color: "var(--text-primary)",
                }}
              >
                <ImageIcon size={14} style={{ color: "var(--accent-ink)" }} />
                <span>Add Photos (max 10)</span>
              </button>

              <button
                type="button"
                disabled={posting}
                onClick={() => videoInputRef.current?.click()}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 border cursor-pointer"
                style={{
                  backgroundColor: "var(--surface-elevated)",
                  borderColor: "var(--border)",
                  color: "var(--text-primary)",
                }}
              >
                <Video size={14} style={{ color: "var(--accent-ink)" }} />
                <span>Add Video</span>
              </button>

              <button
                type="button"
                disabled={posting}
                onClick={() => setShowPoll((v) => !v)}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 border cursor-pointer"
                style={{
                  backgroundColor: showPoll
                    ? "var(--accent-soft)"
                    : "var(--surface-elevated)",
                  borderColor: showPoll
                    ? "var(--accent-border)"
                    : "var(--border)",
                  color: showPoll ? "var(--accent-ink)" : "var(--text-primary)",
                }}
              >
                <BarChart2 size={14} />
                <span>{showPoll ? "Remove Poll" : "Add Poll"}</span>
              </button>
            </div>

            {communities.length > 0 && (
              <div className="space-y-1">
                <label className="text-[11px] font-semibold" style={{ color: "var(--text-secondary)" }}>
                  Post to Community (optional)
                </label>
                <select
                  value={communityId}
                  onChange={(e) => setCommunityId(e.target.value)}
                  className="cc-input w-full px-3 py-2 text-xs rounded-xl"
                >
                  <option value="">General Campus Feed</option>
                  {communities.map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {c.name} ({c.category})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {showPoll && (
              <div
                className="p-3 rounded-xl border space-y-2"
                style={{
                  backgroundColor: "var(--surface-elevated)",
                  borderColor: "var(--border)",
                }}
              >
                <div className="text-xs font-semibold">Poll Options</div>
                {pollOptions.map((opt, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={opt}
                      onChange={(e) =>
                        setPollOptions((prev) =>
                          prev.map((item, i) => (i === idx ? e.target.value : item))
                        )
                      }
                      placeholder={`Option ${idx + 1}`}
                      maxLength={140}
                      className="cc-input flex-1 px-3 py-1.5 text-xs rounded-xl"
                    />
                    {pollOptions.length > 2 && (
                      <button
                        type="button"
                        onClick={() =>
                          setPollOptions((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="p-1 text-rose-500 cursor-pointer"
                        aria-label="Remove poll option"
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                ))}
                {pollOptions.length < 5 && (
                  <button
                    type="button"
                    onClick={() => setPollOptions((prev) => [...prev, ""])}
                    className="text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    style={{ color: "var(--brand-teal)" }}
                  >
                    <Plus size={13} />
                    <span>Add option</span>
                  </button>
                )}
              </div>
            )}

            {attachments.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {attachments.map((item) => (
                  <div
                    key={item.id}
                    className="relative rounded-xl overflow-hidden border aspect-square bg-black/5"
                    style={{ borderColor: "var(--border)" }}
                  >
                    {item.type === "image" ? (
                      <img
                        src={item.previewUrl}
                        alt={item.file.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <video
                        src={item.previewUrl}
                        controls
                        muted
                        playsInline
                        className="w-full h-full object-cover"
                      />
                    )}
                    <button
                      type="button"
                      disabled={posting}
                      onClick={() => removeAttachment(item.id)}
                      aria-label={`Remove ${item.file.name}`}
                      className="absolute top-1.5 right-1.5 p-1 rounded-full bg-black/75 text-white cursor-pointer"
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {attachments.length > 0 && (
              <label
                className="flex items-center gap-2.5 p-3 rounded-xl border cursor-pointer text-xs font-semibold select-none"
                style={{
                  backgroundColor: shareToStory
                    ? "var(--accent-soft)"
                    : "var(--surface-elevated)",
                  borderColor: shareToStory
                    ? "var(--accent-border)"
                    : "var(--border)",
                  color: "var(--text-primary)",
                }}
              >
                <input
                  type="checkbox"
                  checked={shareToStory}
                  onChange={(e) => setShareToStory(e.target.checked)}
                  className="accent-[var(--accent-color)] w-4 h-4"
                />
                <span>Also share to my story</span>
              </label>
            )}

            {posting && attachments.length > 0 && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px]" style={{ color: "var(--text-secondary)" }}>
                  <span>Uploading media...</span>
                  <span>{overallProgress}%</span>
                </div>
                <div className="h-1.5 w-full rounded-full overflow-hidden" style={{ backgroundColor: "var(--surface-elevated)" }}>
                  <div
                    className="h-full transition-all duration-150"
                    style={{
                      width: `${overallProgress}%`,
                      backgroundColor: "var(--accent-color)",
                    }}
                  />
                </div>
              </div>
            )}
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

    <CameraCaptureModal
      open={cameraOpen}
      onClose={() => setCameraOpen(false)}
      onCapture={handleCapturedPhoto}
    />
    </>
  );
}
