import React, { useEffect, useRef, useState } from "react";
import { Camera, Image as ImageIcon, Loader2, Sparkles, Trash2, X } from "lucide-react";
import { apiFetch, uploadMediaFile } from "../utils/api";
import CameraCaptureModal from "./CameraCaptureModal";

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_VIDEO_BYTES = 100 * 1024 * 1024;

export default function CreateStoryModal({ open, onClose, onCreated }) {
  const [mediaItem, setMediaItem] = useState(null); // { file, type, previewUrl }
  const [caption, setCaption] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [cameraOpen, setCameraOpen] = useState(false);

  const galleryInputRef = useRef(null);
  const mobileCameraInputRef = useRef(null);

  useEffect(() => {
    return () => {
      if (mediaItem?.previewUrl) URL.revokeObjectURL(mediaItem.previewUrl);
    };
  }, [mediaItem]);

  if (!open) return null;

  const setSelectedFile = (file) => {
    setError("");
    if (!file) return;
    const isVideo = file.type.startsWith("video/");
    const limit = isVideo ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
    if (file.size > limit) {
      setError(`File exceeds ${isVideo ? "100 MB video" : "10 MB image"} limit.`);
      return;
    }
    setMediaItem((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return {
        file,
        type: isVideo ? "video" : "image",
        previewUrl: URL.createObjectURL(file),
      };
    });
  };

  const handleOpenCamera = () => {
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || "");
    if (isMobile) {
      mobileCameraInputRef.current?.click();
    } else {
      setCameraOpen(true);
    }
  };

  const handlePublish = async (e) => {
    e.preventDefault();
    if (!mediaItem) {
      setError("Please capture a photo or choose a photo/video from your gallery.");
      return;
    }
    setError("");
    setPublishing(true);
    setProgress(0);
    try {
      const uploaded = await uploadMediaFile(mediaItem.file, {
        scope: "story",
        onProgress: setProgress,
      });
      const story = await apiFetch("/api/stories", {
        method: "POST",
        body: JSON.stringify({
          media_id: uploaded.id,
          caption: caption.trim(),
        }),
      });
      if (mediaItem?.previewUrl) URL.revokeObjectURL(mediaItem.previewUrl);
      setMediaItem(null);
      setCaption("");
      onCreated?.(story);
      onClose();
    } catch (err) {
      setError(err.message || "Could not publish story.");
    } finally {
      setPublishing(false);
      setProgress(0);
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-sm flex items-center justify-center md:p-4"
        role="dialog"
        aria-modal="true"
        aria-label="Add to story"
      >
        <div className="cc-card cc-no-pop w-full md:max-w-md max-md:h-dvh max-md:max-h-dvh md:max-h-[90vh] max-md:rounded-none max-md:border-0 flex flex-col overflow-hidden">
          <div
            className="px-4 md:px-5 py-3.5 max-md:pt-[calc(0.875rem+env(safe-area-inset-top))] border-b flex items-center justify-between shrink-0"
            style={{ borderColor: "var(--border)" }}
          >
            <div className="flex items-center gap-2 font-display font-bold text-base">
              <Sparkles size={17} style={{ color: "var(--accent-ink)" }} />
              <span>Add to Your Story</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="p-1.5 rounded-lg cursor-pointer"
              style={{ color: "var(--text-secondary)" }}
            >
              <X size={18} />
            </button>
          </div>

          <form
            onSubmit={handlePublish}
            className="p-4 md:p-5 max-md:pb-[calc(1rem+env(safe-area-inset-bottom))] space-y-4 overflow-y-auto flex-1 flex flex-col"
          >
            {error && (
              <div className="p-3 rounded-xl text-xs font-medium bg-rose-500/10 border border-rose-500/30 text-rose-500">
                {error}
              </div>
            )}

            <input
              ref={galleryInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime"
              onChange={(e) => {
                setSelectedFile(e.target.files?.[0]);
                e.target.value = "";
              }}
              className="hidden"
            />
            <input
              ref={mobileCameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => {
                setSelectedFile(e.target.files?.[0]);
                e.target.value = "";
              }}
              className="hidden"
            />

            {!mediaItem ? (
              <div className="grid grid-cols-2 gap-3 flex-1 min-h-[220px]">
                <button
                  type="button"
                  onClick={handleOpenCamera}
                  className="rounded-2xl border-2 border-dashed p-5 flex flex-col items-center justify-center gap-2.5 cursor-pointer transition-colors"
                  style={{
                    borderColor: "var(--accent-border)",
                    backgroundColor: "var(--accent-soft)",
                    color: "var(--accent-ink)",
                  }}
                >
                  <Camera size={28} />
                  <span className="text-xs font-bold">Open Camera</span>
                  <span className="text-[11px] opacity-80">Take a photo</span>
                </button>
                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="rounded-2xl border p-5 flex flex-col items-center justify-center gap-2.5 cursor-pointer transition-colors"
                  style={{
                    borderColor: "var(--border)",
                    backgroundColor: "var(--surface-elevated)",
                    color: "var(--text-primary)",
                  }}
                >
                  <ImageIcon size={28} style={{ color: "var(--accent-ink)" }} />
                  <span className="text-xs font-bold">Device Gallery</span>
                  <span className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
                    Photo or video
                  </span>
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <div
                  className="relative rounded-2xl overflow-hidden border bg-black max-h-[50vh] flex items-center justify-center"
                  style={{ borderColor: "var(--border)" }}
                >
                  {mediaItem.type === "image" ? (
                    <img
                      src={mediaItem.previewUrl}
                      alt="Story preview"
                      className="w-full max-h-[50vh] object-contain"
                    />
                  ) : (
                    <video
                      src={mediaItem.previewUrl}
                      controls
                      muted
                      playsInline
                      className="w-full max-h-[50vh]"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (mediaItem.previewUrl) URL.revokeObjectURL(mediaItem.previewUrl);
                      setMediaItem(null);
                    }}
                    className="absolute top-2.5 right-2.5 px-2.5 py-1.5 rounded-xl bg-black/75 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 size={13} />
                    Retake / Remove
                  </button>
                </div>

                <input
                  type="text"
                  maxLength={300}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Add an optional caption..."
                  className="cc-input w-full px-3.5 py-2.5 text-sm"
                />
              </div>
            )}

            {publishing && (
              <div className="space-y-1">
                <div className="flex justify-between text-xs" style={{ color: "var(--text-secondary)" }}>
                  <span>Uploading story...</span>
                  <span>{progress}%</span>
                </div>
                <div className="h-1.5 w-full rounded-full overflow-hidden" style={{ backgroundColor: "var(--border)" }}>
                  <div
                    className="h-full transition-all duration-150"
                    style={{ width: `${progress}%`, backgroundColor: "var(--accent-color)" }}
                  />
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-1 mt-auto">
              <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                Expires automatically in 24 hours
              </span>
              <button
                type="submit"
                disabled={publishing || !mediaItem}
                className="cc-btn-accent cc-pill-btn px-5 py-2.5 min-h-[42px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {publishing && <Loader2 size={14} className="animate-spin" />}
                <span>{publishing ? "Sharing..." : "Share to Story"}</span>
              </button>
            </div>
          </form>
        </div>
      </div>

      <CameraCaptureModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={setSelectedFile}
      />
    </>
  );
}
