import React, { useState } from "react";
import { Link } from "react-router-dom";
import {
  Award,
  Bookmark,
  Check,
  Heart,
  MessageSquare,
  Send,
  Share2,
  Trash2,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { apiFetch, withMediaToken } from "../utils/api";
import Avatar from "./Avatar";
import BookmarkCheckIcon from "./BookmarkCheckIcon";
import MediaLightbox from "./MediaLightbox";

export default function PostCard({ post, onUpdated, onDeleted }) {
  const { user } = useAuth();
  const [showComments, setShowComments] = useState(false);
  const [comments, setComments] = useState([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [submittingComment, setSubmittingComment] = useState(false);
  const [copied, setCopied] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(null);
  const [brokenMediaIds, setBrokenMediaIds] = useState({});

  const isOwner = user?.id === post.author.id;

  const handleToggleLike = async () => {
    const res = await apiFetch(`/api/posts/${post.id}/like`, { method: "POST" });
    onUpdated({
      ...post,
      liked_by_me: res.liked,
      likes_count: res.likes_count,
    });
  };

  const handleToggleBookmark = async () => {
    const res = await apiFetch(`/api/posts/${post.id}/bookmark`, {
      method: "POST",
    });
    onUpdated({
      ...post,
      bookmarked_by_me: res.bookmarked,
      bookmarks_count: res.bookmarks_count,
    });
  };

  const handleToggleComments = async () => {
    const next = !showComments;
    setShowComments(next);
    if (next && comments.length === 0) {
      setLoadingComments(true);
      try {
        const list = await apiFetch(`/api/posts/${post.id}/comments`);
        setComments(list);
      } finally {
        setLoadingComments(false);
      }
    }
  };

  const handleAddComment = async (e) => {
    e.preventDefault();
    if (!commentText.trim() || submittingComment) return;
    setSubmittingComment(true);
    try {
      const created = await apiFetch(`/api/posts/${post.id}/comments`, {
        method: "POST",
        body: JSON.stringify({ content: commentText.trim() }),
      });
      setComments((prev) => [...prev, created]);
      setCommentText("");
      onUpdated({
        ...post,
        comments_count: post.comments_count + 1,
      });
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleDelete = async () => {
    await apiFetch(`/api/posts/${post.id}`, { method: "DELETE" });
    if (onDeleted) onDeleted(post.id);
  };

  const handleShare = async () => {
    const url = `${window.location.origin}/profile/${post.author.username}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard not permitted
    }
  };

  const tagList = (post.tags || "")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);

  const mediaList = Array.isArray(post.media) ? post.media : [];
  const imageMedia = mediaList.filter((m) => m.media_type === "image");
  const videoMedia = mediaList.filter((m) => m.media_type === "video");
  const firstThumb = imageMedia[0];
  const firstVideo = videoMedia[0];
  const formattedDate = new Date(post.created_at + "Z").toLocaleDateString(
    undefined,
    { month: "short", day: "numeric" }
  );

  return (
    <article className="cc-card overflow-hidden theme-transition rounded-2xl">
      {/* Mobile Compact Card Layout (Reference Phones 1 & 4) */}
      <div className="md:hidden p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span
            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
            style={{
              backgroundColor: "var(--accent-soft)",
              color: "var(--accent-ink)",
              border: "1px solid var(--accent-border)",
            }}
          >
            <Award size={11} />
            {post.category}
          </span>

          <div className="flex items-center gap-1 shrink-0">
            {isOwner && (
              <button
                type="button"
                onClick={handleDelete}
                className="p-1.5 rounded-lg cursor-pointer hover:text-rose-500"
                style={{ color: "var(--text-muted)" }}
                aria-label="Delete achievement"
              >
                <Trash2 size={14} />
              </button>
            )}
            <button
              type="button"
              onClick={handleToggleBookmark}
              className="px-2.5 py-1 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer border"
              style={{
                backgroundColor: post.bookmarked_by_me
                  ? "var(--accent-soft)"
                  : "var(--surface-elevated)",
                color: post.bookmarked_by_me
                  ? "var(--accent-ink)"
                  : "var(--text-secondary)",
                borderColor: post.bookmarked_by_me
                  ? "var(--accent-border)"
                  : "var(--border)",
              }}
              aria-label={post.bookmarked_by_me ? "Saved post" : "Save post"}
            >
              <BookmarkCheckIcon
                size={13}
                fill={post.bookmarked_by_me ? "currentColor" : "none"}
              />
              <span>{post.bookmarked_by_me ? "Saved" : "Save"}</span>
            </button>
          </div>
        </div>

        <h3 className="font-display font-bold text-base leading-snug">
          {post.title}
        </h3>

        <Link
          to={`/profile/${post.author.username}`}
          className="flex items-center gap-2 min-w-0"
        >
          <Avatar name={post.author.full_name} src={post.author.avatar_url} size="xs" highlight />
          <span className="text-xs font-medium truncate" style={{ color: "var(--text-secondary)" }}>
            {post.author.full_name}
            {post.author.major ? ` • ${post.author.major}` : ""}
          </span>
        </Link>

        {(post.content || firstThumb || firstVideo) && (
          <div className="flex items-start gap-3">
            {post.content && (
              <p
                className="flex-1 min-w-0 text-xs leading-relaxed line-clamp-3 whitespace-pre-wrap"
                style={{ color: "var(--text-secondary)" }}
              >
                {post.content}
              </p>
            )}

            {firstThumb && !brokenMediaIds[firstThumb.id] && (
              <button
                type="button"
                onClick={() => setLightboxIndex(0)}
                className="w-16 h-16 rounded-xl overflow-hidden border shrink-0 cursor-pointer"
                style={{
                  borderColor: "var(--border)",
                  backgroundColor: "var(--surface-elevated)",
                }}
              >
                <img
                  src={withMediaToken(firstThumb.url)}
                  alt={firstThumb.original_filename}
                  onError={() =>
                    setBrokenMediaIds((p) => ({ ...p, [firstThumb.id]: true }))
                  }
                  className="w-full h-full object-cover"
                />
              </button>
            )}
          </div>
        )}

        {firstVideo && !brokenMediaIds[firstVideo.id] && (
          <div
            className="rounded-xl overflow-hidden border bg-black"
            style={{ borderColor: "var(--border)" }}
          >
            <video
              src={withMediaToken(firstVideo.url)}
              controls
              muted
              playsInline
              preload="metadata"
              onError={() =>
                setBrokenMediaIds((p) => ({ ...p, [firstVideo.id]: true }))
              }
              className="w-full max-h-56"
            />
          </div>
        )}

        <div
          className="pt-2 border-t flex items-center justify-between gap-2"
          style={{ borderColor: "var(--border)" }}
        >
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleToggleLike}
              className="inline-flex items-center gap-1 text-xs font-semibold cursor-pointer py-1"
              style={{
                color: post.liked_by_me
                  ? "var(--accent-ink)"
                  : "var(--text-secondary)",
              }}
              aria-label="Like post"
            >
              <Heart size={16} fill={post.liked_by_me ? "currentColor" : "none"} />
              <span>{post.likes_count}</span>
            </button>
            <button
              type="button"
              onClick={handleToggleComments}
              className="inline-flex items-center gap-1 text-xs font-semibold cursor-pointer py-1"
              style={{
                color: showComments
                  ? "var(--accent-ink)"
                  : "var(--text-secondary)",
              }}
              aria-label="Toggle comments"
            >
              <MessageSquare size={16} />
              <span>{post.comments_count}</span>
            </button>
            <button
              type="button"
              onClick={handleShare}
              className="inline-flex items-center gap-1 text-xs font-semibold cursor-pointer py-1"
              style={{
                color: copied ? "var(--accent-ink)" : "var(--text-secondary)",
              }}
              aria-label="Share post"
            >
              {copied ? <Check size={15} /> : <Share2 size={15} />}
            </button>
          </div>
          <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>
            {formattedDate}
          </span>
        </div>
      </div>

      {/* Desktop Post Header (unchanged) */}
      <div className="hidden md:flex px-5 pt-4 pb-3 items-center justify-between gap-3">
        <Link
          to={`/profile/${post.author.username}`}
          className="flex items-center gap-3 min-w-0 group"
        >
          <Avatar name={post.author.full_name} src={post.author.avatar_url} size="md" highlight />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-semibold truncate group-hover:underline">
                {post.author.full_name}
              </span>
              <span
                className="text-xs truncate"
                style={{ color: "var(--text-muted)" }}
              >
                @{post.author.username}
              </span>
            </div>
            <div
              className="text-[11px] truncate"
              style={{ color: "var(--text-secondary)" }}
            >
              {[
                post.author.major,
                post.author.university,
                new Date(post.created_at + "Z").toLocaleDateString(),
              ]
                .filter(Boolean)
                .join(" • ")}
            </div>
          </div>
        </Link>

        <div className="flex items-center gap-2 shrink-0">
          <span
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold"
            style={{
              backgroundColor: "var(--accent-soft)",
              color: "var(--accent-ink)",
              border: "1px solid var(--accent-border)",
            }}
          >
            <Award size={12} />
            {post.category}
          </span>
          {isOwner && (
            <button
              type="button"
              onClick={handleDelete}
              className="p-1.5 max-md:min-h-[40px] max-md:min-w-[40px] flex items-center justify-center rounded-lg cursor-pointer transition-colors hover:text-rose-500"
              style={{ color: "var(--text-secondary)" }}
              title="Delete achievement"
              aria-label="Delete achievement"
            >
              <Trash2 size={15} />
            </button>
          )}
        </div>
      </div>

      {/* Desktop Achievement Body */}
      <div className="hidden md:block px-5 pb-4 space-y-3">
        <div
          className="p-4 rounded-2xl border space-y-2"
          style={{
            backgroundColor: "var(--surface-elevated)",
            borderColor: "var(--border)",
          }}
        >
          <h3 className="font-display font-bold text-base sm:text-lg leading-snug">
            {post.title}
          </h3>
          {post.content && (
            <p
              className="text-sm leading-relaxed whitespace-pre-wrap"
              style={{ color: "var(--text-secondary)" }}
            >
              {post.content}
            </p>
          )}
        </div>

        {/* Post Media Gallery (Images & Video) */}
        {Array.isArray(post.media) && post.media.length > 0 && (() => {
          const images = post.media.filter((m) => m.media_type === "image");
          const videos = post.media.filter((m) => m.media_type === "video");
          const visibleImages = images.slice(0, 4);
          const extraCount = images.length - visibleImages.length;

          return (
            <div className="space-y-2.5">
              {visibleImages.length > 0 && (
                <div
                  className={`grid gap-2 ${
                    visibleImages.length === 1 ? "grid-cols-1" : "grid-cols-2"
                  }`}
                >
                  {visibleImages.map((img, idx) => {
                    const showMore = idx === 3 && extraCount > 0;
                    const broken = brokenMediaIds[img.id];
                    return (
                      <button
                        key={img.id}
                        type="button"
                        onClick={() => setLightboxIndex(idx)}
                        className={`relative rounded-2xl overflow-hidden border cursor-pointer group ${
                          visibleImages.length === 1
                            ? "max-h-[460px]"
                            : "aspect-square"
                        }`}
                        style={{
                          borderColor: "var(--border)",
                          backgroundColor: "var(--surface-elevated)",
                        }}
                      >
                        {broken ? (
                          <div
                            className="w-full h-40 flex items-center justify-center text-xs"
                            style={{ color: "var(--text-muted)" }}
                          >
                            Image unavailable
                          </div>
                        ) : (
                          <img
                            src={withMediaToken(img.url)}
                            alt={img.original_filename}
                            onError={() =>
                              setBrokenMediaIds((p) => ({ ...p, [img.id]: true }))
                            }
                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                          />
                        )}
                        {showMore && (
                          <div className="absolute inset-0 bg-black/55 flex items-center justify-center text-white font-display font-bold text-xl">
                            +{extraCount}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {videos.map((vid) => (
                <div
                  key={vid.id}
                  className="rounded-2xl overflow-hidden border bg-black"
                  style={{ borderColor: "var(--border)" }}
                >
                  {brokenMediaIds[vid.id] ? (
                    <div className="p-6 text-center text-xs text-zinc-400">
                      Video unavailable
                    </div>
                  ) : (
                    <video
                      src={withMediaToken(vid.url)}
                      controls
                      muted
                      playsInline
                      preload="metadata"
                      onError={() =>
                        setBrokenMediaIds((p) => ({ ...p, [vid.id]: true }))
                      }
                      className="w-full max-h-[460px]"
                    />
                  )}
                </div>
              ))}
            </div>
          );
        })()}

        {tagList.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {tagList.map((tag) => (
              <span
                key={tag}
                className="text-xs font-medium"
                style={{ color: "var(--accent-ink)" }}
              >
                #{tag.replace(/^#/, "")}
              </span>
            ))}
          </div>
        )}
      </div>

      {lightboxIndex !== null && imageMedia.length > 0 && (
        <MediaLightbox
          items={imageMedia}
          initialIndex={lightboxIndex}
          onClose={() => setLightboxIndex(null)}
        />
      )}

      {/* Desktop Action Row */}
      <div
        className="hidden md:flex px-5 py-3 border-t items-center justify-between gap-2"
        style={{ borderColor: "var(--border)" }}
      >
        <div className="flex items-center gap-1.5 md:gap-2">
          <button
            type="button"
            onClick={handleToggleLike}
            className="px-3 py-1.5 max-md:min-h-[40px] rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-transform active:scale-95"
            style={{
              backgroundColor: post.liked_by_me
                ? "var(--accent-soft)"
                : "transparent",
              color: post.liked_by_me
                ? "var(--accent-ink)"
                : "var(--text-secondary)",
            }}
            aria-label="Like post"
          >
            <Heart size={17} fill={post.liked_by_me ? "currentColor" : "none"} />
            <span>{post.likes_count}</span>
          </button>

          <button
            type="button"
            onClick={handleToggleComments}
            className="px-3 py-1.5 max-md:min-h-[40px] rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-transform active:scale-95"
            style={{
              backgroundColor: showComments
                ? "var(--accent-soft)"
                : "transparent",
              color: showComments
                ? "var(--accent-ink)"
                : "var(--text-secondary)",
            }}
            aria-label="Toggle comments"
          >
            <MessageSquare size={17} />
            <span>{post.comments_count}</span>
          </button>

          <button
            type="button"
            onClick={handleShare}
            className="px-2.5 py-1.5 max-md:min-h-[40px] rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
            style={{
              color: copied ? "var(--accent-ink)" : "var(--text-secondary)",
            }}
            aria-label="Copy profile link"
            title="Copy link"
          >
            {copied ? <Check size={16} /> : <Share2 size={16} />}
            {copied && <span>Copied</span>}
          </button>
        </div>

        <button
          type="button"
          onClick={handleToggleBookmark}
          className="px-3 py-1.5 max-md:min-h-[40px] rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-transform active:scale-95"
          style={{
            backgroundColor: post.bookmarked_by_me
              ? "var(--accent-soft)"
              : "transparent",
            color: post.bookmarked_by_me
              ? "var(--accent-ink)"
              : "var(--text-secondary)",
          }}
          aria-label="Bookmark post"
        >
          <BookmarkCheckIcon
            size={17}
            fill={post.bookmarked_by_me ? "currentColor" : "none"}
          />
          <span>{post.bookmarked_by_me ? "Saved" : "Save"}</span>
        </button>
      </div>

      {/* Comments Drawer */}
      {showComments && (
        <div
          className="px-4 md:px-5 py-4 border-t space-y-3"
          style={{
            borderColor: "var(--border)",
            backgroundColor: "var(--surface-elevated)",
          }}
        >
          {loadingComments ? (
            <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
              Loading comments...
            </p>
          ) : comments.length === 0 ? (
            <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
              No comments yet. Be the first to congratulate!
            </p>
          ) : (
            <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
              {comments.map((c) => (
                <div
                  key={c.id}
                  className="p-2.5 rounded-xl flex items-start gap-2.5 border"
                  style={{
                    backgroundColor: "var(--surface)",
                    borderColor: "var(--border)",
                  }}
                >
                  <Avatar name={c.author.full_name} src={c.author.avatar_url} size="xs" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <Link
                        to={`/profile/${c.author.username}`}
                        className="text-xs font-semibold hover:underline"
                      >
                        {c.author.full_name}
                      </Link>
                      <span
                        className="text-[11px]"
                        style={{ color: "var(--text-muted)" }}
                      >
                        @{c.author.username}
                      </span>
                    </div>
                    <p
                      className="text-xs mt-0.5"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {c.content}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}

          <form onSubmit={handleAddComment} className="flex gap-2">
            <input
              type="text"
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder="Add a comment..."
              className="cc-input flex-1 px-3.5 py-2 text-xs"
            />
            <button
              type="submit"
              disabled={submittingComment || !commentText.trim()}
              className="cc-btn-accent px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <Send size={13} />
              Post
            </button>
          </form>
        </div>
      )}
    </article>
  );
}
