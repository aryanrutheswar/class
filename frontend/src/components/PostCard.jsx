import React, { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import {
  Award,
  Bookmark,
  Check,
  Copy,
  Heart,
  Loader2,
  MessageSquare,
  Pencil,
  Pin,
  Search,
  Send,
  Share2,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { apiFetch, withMediaToken } from "../utils/api";
import Avatar from "./Avatar";
import MediaLightbox from "./MediaLightbox";

function renderRichText(text) {
  if (!text) return null;
  const parts = text.split(/(@[a-zA-Z0-9_.-]{2,40}|#[a-zA-Z0-9_]{2,40})/g);
  return parts.map((part, idx) => {
    if (part.startsWith("@") && part.length > 2) {
      const uname = part.slice(1).toLowerCase();
      return (
        <Link
          key={idx}
          to={`/profile/${uname}`}
          className="font-semibold hover:underline"
          style={{ color: "var(--brand-teal)" }}
        >
          {part}
        </Link>
      );
    }
    if (part.startsWith("#") && part.length > 2) {
      return (
        <Link
          key={idx}
          to={`/explore?q=${encodeURIComponent(part)}`}
          className="font-semibold hover:underline"
          style={{ color: "var(--accent-ink)" }}
        >
          {part}
        </Link>
      );
    }
    return part;
  });
}

export default function PostCard({ post, onUpdated, onDeleted }) {
  const { user } = useAuth();
  const [showComments, setShowComments] = useState(false);
  const [comments, setComments] = useState([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [submittingComment, setSubmittingComment] = useState(false);
  const [copied, setCopied] = useState(false);
  const [sharedSent, setSharedSent] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [shareConversations, setShareConversations] = useState([]);
  const [loadingShareConvs, setLoadingShareConvs] = useState(false);
  const [shareSearch, setShareSearch] = useState("");
  const [selectedConvIds, setSelectedConvIds] = useState([]);
  const [shareNote, setShareNote] = useState("");
  const [sendingShare, setSendingShare] = useState(false);
  const [shareError, setShareError] = useState("");
  const [likeBurst, setLikeBurst] = useState(0);
  const [saveBurst, setSaveBurst] = useState(0);
  const [shareBurst, setShareBurst] = useState(0);
  const [votingOptionId, setVotingOptionId] = useState(null);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editTitle, setEditTitle] = useState(post.title || "");
  const [editContent, setEditContent] = useState(post.content || "");
  const [editTags, setEditTags] = useState(post.tags || "");
  const [savingEdit, setSavingEdit] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(null);
  const [brokenMediaIds, setBrokenMediaIds] = useState({});

  const isOwner = user?.id === post.author.id;

  const handleToggleLike = async () => {
    setLikeBurst((n) => n + 1);
    const res = await apiFetch(`/api/posts/${post.id}/like`, { method: "POST" });
    onUpdated({
      ...post,
      liked_by_me: res.liked,
      likes_count: res.likes_count,
    });
  };

  const handleToggleBookmark = async () => {
    setSaveBurst((n) => n + 1);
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

  const handleTogglePin = async () => {
    const res = await apiFetch(`/api/posts/${post.id}/pin`, { method: "POST" });
    onUpdated({ ...post, is_pinned: res.is_pinned });
  };

  const handleVotePoll = async (optionId) => {
    if (votingOptionId) return;
    setVotingOptionId(optionId);
    try {
      const updated = await apiFetch(`/api/posts/${post.id}/vote`, {
        method: "POST",
        body: JSON.stringify({ option_id: optionId }),
      });
      onUpdated(updated);
    } finally {
      setVotingOptionId(null);
    }
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (savingEdit) return;
    setSavingEdit(true);
    try {
      const updated = await apiFetch(`/api/posts/${post.id}`, {
        method: "PUT",
        body: JSON.stringify({
          title: editTitle.trim(),
          content: editContent.trim(),
          tags: editTags.trim(),
        }),
      });
      onUpdated(updated);
      setShowEditModal(false);
    } finally {
      setSavingEdit(false);
    }
  };

  const getConvDisplay = (conv) => {
    if (conv._isConnection) {
      return {
        title: conv.full_name || "Student",
        subtitle: conv.username ? `@${conv.username}` : "",
        avatar: conv.avatar_url || "",
      };
    }
    if (conv.is_group) {
      return {
        title: conv.name || "Group Chat",
        subtitle: `${conv.members?.length || 0} members`,
        avatar: "",
      };
    }
    const other = conv.members?.find((m) => m.id !== user?.id);
    if (!other) {
      return {
        title: `${user?.full_name || "You"} (You)`,
        subtitle: "Message yourself",
        avatar: user?.avatar_url || "",
      };
    }
    return {
      title: other.full_name || "Direct Message",
      subtitle: other.username ? `@${other.username}` : "",
      avatar: other.avatar_url || "",
    };
  };

  const filteredShareConvs = useMemo(() => {
    const q = shareSearch.trim().toLowerCase();
    if (!q) return shareConversations;
    return shareConversations.filter((conv) => {
      const { title, subtitle } = getConvDisplay(conv);
      return (
        title.toLowerCase().includes(q) || subtitle.toLowerCase().includes(q)
      );
    });
  }, [shareConversations, shareSearch, user?.id]);

  const handleOpenShare = async () => {
    setShareBurst((n) => n + 1);
    setShowShareModal(true);
    setShareSearch("");
    setSelectedConvIds([]);
    setShareNote("");
    setShareError("");
    setLoadingShareConvs(true);
    try {
      const [convList, connList] = await Promise.all([
        apiFetch("/api/conversations"),
        apiFetch("/api/users/connections").catch(() => []),
      ]);
      const validConvs = Array.isArray(convList) ? convList : [];
      const hasSelfDm = validConvs.some(
        (c) => !c.is_group && c.members?.every((m) => m.id === user?.id)
      );
      const dmUserIds = new Set();
      validConvs.forEach((c) => {
        if (!c.is_group) {
          c.members?.forEach((m) => {
            if (m.id !== user?.id) dmUserIds.add(m.id);
          });
        }
      });
      const selfConn =
        !hasSelfDm && user?.id
          ? [
              {
                ...user,
                full_name: `${user.full_name} (You)`,
                id: `user-${user.id}`,
                _userId: user.id,
                _isConnection: true,
              },
            ]
          : [];
      const extraConnections = (Array.isArray(connList) ? connList : [])
        .filter((u) => u.id !== user?.id && !dmUserIds.has(u.id))
        .map((u) => ({
          ...u,
          id: `user-${u.id}`,
          _userId: u.id,
          _isConnection: true,
        }));
      setShareConversations([...validConvs, ...selfConn, ...extraConnections]);
    } catch (err) {
      setShareError(err?.message || "Could not load your chats.");
    } finally {
      setLoadingShareConvs(false);
    }
  };

  const toggleSelectConv = (convId) => {
    setSelectedConvIds((prev) =>
      prev.includes(convId)
        ? prev.filter((id) => id !== convId)
        : [...prev, convId]
    );
  };

  const handleSendShareToDm = async () => {
    if (selectedConvIds.length === 0 || sendingShare) return;
    setSendingShare(true);
    setShareError("");
    const finalContent = shareNote.trim() || "Shared a post";

    try {
      await Promise.all(
        selectedConvIds.map(async (selectedId) => {
          const item = shareConversations.find((c) => c.id === selectedId);
          let targetConvId = selectedId;
          if (item?._isConnection) {
            const created = await apiFetch("/api/conversations", {
              method: "POST",
              body: JSON.stringify({
                member_ids: [item._userId],
                is_group: false,
              }),
            });
            targetConvId = created.id;
          }
          return apiFetch(`/api/conversations/${targetConvId}/messages`, {
            method: "POST",
            body: JSON.stringify({
              content: finalContent,
              message_type: "text",
              shared_post_id: post.id,
            }),
          });
        })
      );
      setShowShareModal(false);
      setSharedSent(true);
      setTimeout(() => setSharedSent(false), 2000);
    } catch (err) {
      setShareError(err?.message || "Failed to send post to DM.");
    } finally {
      setSendingShare(false);
    }
  };

  const handleCopyLink = async () => {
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
              <span
                key={`mob-save-${saveBurst}`}
                className={`relative inline-flex ${saveBurst > 0 ? "cc-save-pop" : ""}`}
              >
                <Bookmark
                  size={13}
                  fill={post.bookmarked_by_me ? "currentColor" : "none"}
                />
                {saveBurst > 0 && <span className="cc-action-ring" />}
              </span>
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
              <span
                key={`mob-like-${likeBurst}`}
                className={`relative inline-flex ${likeBurst > 0 ? "cc-like-pop" : ""}`}
              >
                <Heart
                  size={16}
                  fill={post.liked_by_me ? "currentColor" : "none"}
                />
                {likeBurst > 0 && <span className="cc-action-ring" />}
              </span>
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
              onClick={handleOpenShare}
              className="inline-flex items-center gap-1 text-xs font-semibold cursor-pointer py-1 active:scale-90 transition-transform"
              style={{
                color: sharedSent ? "var(--accent-ink)" : "var(--text-secondary)",
              }}
              aria-label="Share post"
            >
              <span
                key={`mob-share-${shareBurst}-${sharedSent}`}
                className={`relative inline-flex ${shareBurst > 0 || sharedSent ? "cc-share-pop" : ""}`}
              >
                {sharedSent ? <Check size={15} /> : <Share2 size={15} />}
                {(shareBurst > 0 || sharedSent) && <span className="cc-action-ring" />}
              </span>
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

        <div className="flex items-center gap-1.5 shrink-0">
          {post.is_pinned && (
            <span
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold"
              style={{
                backgroundColor: "rgba(18, 126, 162, 0.12)",
                color: "var(--brand-teal)",
              }}
            >
              <Pin size={10} />
              Pinned
            </span>
          )}
          {post.community_name && (
            <Link
              to={`/explore?tab=communities&community=${post.community_id}`}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold hover:underline"
              style={{
                backgroundColor: "var(--surface-elevated)",
                color: "var(--brand-teal)",
                border: "1px solid var(--border)",
              }}
            >
              <Users size={10} />
              {post.community_name}
            </Link>
          )}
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
            <>
              <button
                type="button"
                onClick={handleTogglePin}
                className="p-1.5 rounded-lg cursor-pointer transition-colors hover:opacity-80"
                style={{
                  color: post.is_pinned ? "var(--brand-teal)" : "var(--text-secondary)",
                }}
                title={post.is_pinned ? "Unpin from profile" : "Pin to profile"}
                aria-label={post.is_pinned ? "Unpin post" : "Pin post"}
              >
                <Pin size={14} />
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditTitle(post.title || "");
                  setEditContent(post.content || "");
                  setEditTags(post.tags || "");
                  setShowEditModal(true);
                }}
                className="p-1.5 rounded-lg cursor-pointer transition-colors hover:opacity-80"
                style={{ color: "var(--text-secondary)" }}
                title="Edit post"
                aria-label="Edit post"
              >
                <Pencil size={14} />
              </button>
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
            </>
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
              {renderRichText(post.content)}
            </p>
          )}
        </div>

        {/* Campus Poll */}
        {Array.isArray(post.poll_options) && post.poll_options.length > 0 && (() => {
          const totalVotes = post.poll_options.reduce(
            (sum, o) => sum + (o.votes_count || 0),
            0
          );
          return (
            <div className="space-y-2">
              {post.poll_options.map((opt) => {
                const selected = post.my_vote_option_id === opt.id;
                const pct =
                  totalVotes > 0
                    ? Math.round(((opt.votes_count || 0) / totalVotes) * 100)
                    : 0;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={Boolean(votingOptionId)}
                    onClick={() => handleVotePoll(opt.id)}
                    className="relative w-full text-left rounded-xl border overflow-hidden px-3.5 py-2.5 text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer transition-colors"
                    style={{
                      borderColor: selected ? "var(--brand-teal)" : "var(--border)",
                      backgroundColor: "var(--surface-elevated)",
                    }}
                  >
                    <span
                      className="absolute inset-y-0 left-0 transition-all duration-300"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: selected
                          ? "rgba(18, 126, 162, 0.2)"
                          : "rgba(148, 163, 184, 0.14)",
                      }}
                    />
                    <span className="relative z-10 truncate">{opt.text}</span>
                    <span
                      className="relative z-10 text-[11px] shrink-0"
                      style={{ color: selected ? "var(--brand-teal)" : "var(--text-secondary)" }}
                    >
                      {pct}% ({opt.votes_count || 0})
                    </span>
                  </button>
                );
              })}
              <div className="text-[11px] px-1" style={{ color: "var(--text-muted)" }}>
                {totalVotes} {totalVotes === 1 ? "vote" : "votes"}
              </div>
            </div>
          );
        })()}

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
                  className={`grid gap-2 ${visibleImages.length === 1 ? "grid-cols-1" : "grid-cols-2"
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
                        className={`relative rounded-2xl overflow-hidden border cursor-pointer group ${visibleImages.length === 1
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
            {tagList.map((tag) => {
              const clean = tag.replace(/^#/, "");
              return (
                <Link
                  key={tag}
                  to={`/explore?q=${encodeURIComponent(`#${clean}`)}`}
                  className="text-xs font-medium hover:underline"
                  style={{ color: "var(--accent-ink)" }}
                >
                  #{clean}
                </Link>
              );
            })}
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
            <span
              key={`desk-like-${likeBurst}`}
              className={`relative inline-flex ${likeBurst > 0 ? "cc-like-pop" : ""}`}
            >
              <Heart
                size={17}
                fill={post.liked_by_me ? "currentColor" : "none"}
              />
              {likeBurst > 0 && <span className="cc-action-ring" />}
            </span>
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
            onClick={handleOpenShare}
            className="px-2.5 py-1.5 max-md:min-h-[40px] rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-all active:scale-90"
            style={{
              color: sharedSent ? "var(--accent-ink)" : "var(--text-secondary)",
            }}
            aria-label="Share post to DM"
            title="Share to DM"
          >
            <span
              key={`desk-share-${shareBurst}-${sharedSent}`}
              className={`relative inline-flex ${shareBurst > 0 || sharedSent ? "cc-share-pop" : ""}`}
            >
              {sharedSent ? <Check size={16} /> : <Share2 size={16} />}
              {(shareBurst > 0 || sharedSent) && <span className="cc-action-ring" />}
            </span>
            {sharedSent && <span>Sent</span>}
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
          <span
            key={`desk-save-${saveBurst}`}
            className={`relative inline-flex ${saveBurst > 0 ? "cc-save-pop" : ""}`}
          >
            <Bookmark
              size={17}
              fill={post.bookmarked_by_me ? "currentColor" : "none"}
            />
            {saveBurst > 0 && <span className="cc-action-ring" />}
          </span>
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
                      {renderRichText(c.content)}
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

      {/* Edit Post Modal */}
      {showEditModal &&
        createPortal(
          <div className="fixed inset-0 z-[80] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
            <form
              onSubmit={handleSaveEdit}
              className="cc-card cc-no-pop cc-modal-pop w-full max-w-md p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-display font-bold text-base">Edit Post</h2>
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="p-1.5 rounded-lg cursor-pointer"
                  style={{ color: "var(--text-secondary)" }}
                >
                  <X size={16} />
                </button>
              </div>
              <div className="space-y-3">
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  required
                  minLength={3}
                  placeholder="Title"
                  className="cc-input w-full px-3 py-2 text-sm rounded-xl"
                />
                <textarea
                  rows={4}
                  value={editContent}
                  onChange={(e) => setEditContent(e.target.value)}
                  placeholder="Caption"
                  className="cc-input w-full px-3 py-2 text-sm rounded-xl resize-none"
                />
                <input
                  type="text"
                  value={editTags}
                  onChange={(e) => setEditTags(e.target.value)}
                  placeholder="Tags (comma separated)"
                  className="cc-input w-full px-3 py-2 text-xs rounded-xl"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold border cursor-pointer"
                  style={{
                    backgroundColor: "var(--surface-elevated)",
                    borderColor: "var(--border)",
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="cc-btn-accent px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {savingEdit ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* Share to DM Modal */}
      {showShareModal &&
        createPortal(
          <div className="fixed inset-0 z-[80] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="cc-card cc-no-pop cc-modal-pop w-full max-w-md p-5 space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Share2 size={17} style={{ color: "var(--brand-teal)" }} />
                <h2 className="font-display font-bold text-base">
                  Share to DM
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowShareModal(false)}
                className="p-1.5 rounded-lg cursor-pointer"
                style={{ color: "var(--text-secondary)" }}
                aria-label="Close share modal"
              >
                <X size={16} />
              </button>
            </div>

            <div
              className="p-3 rounded-xl text-xs space-y-1 border"
              style={{
                backgroundColor: "var(--surface-elevated)",
                borderColor: "var(--border)",
              }}
            >
              <div className="font-semibold truncate">
                {post.title || `Post by ${post.author.full_name}`}
              </div>
              {post.content && (
                <p
                  className="line-clamp-2"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {post.content}
                </p>
              )}
            </div>

            <div className="relative">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: "var(--text-muted)" }}
              />
              <input
                type="text"
                value={shareSearch}
                onChange={(e) => setShareSearch(e.target.value)}
                placeholder="Search people you are texting..."
                className="cc-input w-full pl-9 pr-3 py-2 text-xs rounded-xl"
              />
            </div>

            <div
              data-lenis-prevent
              className="flex-1 min-h-[160px] max-h-60 overflow-y-auto space-y-1.5"
            >
              {loadingShareConvs ? (
                <div
                  className="py-8 flex items-center justify-center gap-2 text-xs"
                  style={{ color: "var(--text-secondary)" }}
                >
                  <Loader2 size={15} className="animate-spin" />
                  <span>Loading your chats...</span>
                </div>
              ) : filteredShareConvs.length === 0 ? (
                <div
                  className="py-8 text-center text-xs"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {shareConversations.length === 0
                    ? "No active chats yet. Start a conversation in Messages first."
                    : "No matching people found."}
                </div>
              ) : (
                filteredShareConvs.map((conv) => {
                  const { title, subtitle, avatar } = getConvDisplay(conv);
                  const selected = selectedConvIds.includes(conv.id);
                  return (
                    <button
                      key={conv.id}
                      type="button"
                      onClick={() => toggleSelectConv(conv.id)}
                      className="w-full p-2.5 rounded-xl flex items-center justify-between gap-3 text-left cursor-pointer border transition-colors"
                      style={{
                        backgroundColor: selected
                          ? "var(--accent-soft)"
                          : "var(--surface-elevated)",
                        borderColor: selected
                          ? "var(--accent-color)"
                          : "var(--border)",
                      }}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar
                          name={title}
                          src={avatar}
                          size="sm"
                          highlight={selected}
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate flex items-center gap-1.5">
                            <span className="truncate">{title}</span>
                            {conv.is_group && (
                              <Users
                                size={11}
                                style={{ color: "var(--brand-teal)" }}
                              />
                            )}
                          </div>
                          {subtitle && (
                            <div
                              className="text-[11px] truncate"
                              style={{ color: "var(--text-secondary)" }}
                            >
                              {subtitle}
                            </div>
                          )}
                        </div>
                      </div>
                      <span
                        className="w-5 h-5 rounded-full flex items-center justify-center shrink-0 border"
                        style={{
                          backgroundColor: selected
                            ? "var(--accent-color)"
                            : "transparent",
                          borderColor: selected
                            ? "var(--accent-color)"
                            : "var(--border)",
                          color: selected ? "var(--accent-fg)" : "transparent",
                        }}
                      >
                        <Check size={12} />
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            <input
              type="text"
              value={shareNote}
              onChange={(e) => setShareNote(e.target.value)}
              placeholder="Write a message (optional)..."
              className="cc-input w-full px-3 py-2 text-xs rounded-xl"
            />

            {shareError && (
              <div className="p-2 rounded-xl text-xs bg-rose-500/10 text-rose-500 border border-rose-500/30">
                {shareError}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={handleCopyLink}
                className="px-3 py-2 rounded-xl text-xs font-semibold border flex items-center gap-1.5 cursor-pointer"
                style={{
                  backgroundColor: "var(--surface-elevated)",
                  borderColor: "var(--border)",
                  color: "var(--text-primary)",
                }}
              >
                {copied ? <Check size={13} /> : <Copy size={13} />}
                <span>{copied ? "Copied" : "Copy Link"}</span>
              </button>

              <button
                type="button"
                disabled={selectedConvIds.length === 0 || sendingShare}
                onClick={handleSendShareToDm}
                className="cc-btn-accent px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {sendingShare ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <Send size={13} />
                )}
                <span>
                  {sendingShare
                    ? "Sending..."
                    : selectedConvIds.length > 1
                    ? `Send (${selectedConvIds.length})`
                    : "Send"}
                </span>
              </button>
            </div>
          </div>
        </div>,
          document.body
        )}
    </article>
  );
}
