import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  Award,
  Ban,
  Bookmark,
  Camera,
  Edit3,
  ExternalLink,
  GraduationCap,
  Grid,
  Image as ImageIcon,
  Link2,
  Loader2,
  MessageCircle,
  Plus,
  Search,
  Settings,
  Trash2,
  UserCheck,
  UserPlus,
  X,
} from "lucide-react";
import Avatar from "../components/Avatar";
import CameraCaptureModal from "../components/CameraCaptureModal";
import CreatePostModal from "../components/CreatePostModal";
import CreateStoryModal from "../components/CreateStoryModal";
import Layout from "../components/Layout";
import PostCard from "../components/PostCard";
import StoryViewerModal from "../components/StoryViewerModal";
import { useAuth } from "../context/AuthContext";
import { apiFetch, uploadMediaFile } from "../utils/api";

const MAX_AVATAR_BYTES = 10 * 1024 * 1024;
const ALLOWED_AVATAR_TYPES = ["image/jpeg", "image/png", "image/webp"];

function normalizeWebsiteInput(raw) {
  const trimmed = (raw || "").trim();
  if (!trimmed) return "";
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith("javascript:") ||
    lower.startsWith("data:") ||
    lower.startsWith("vbscript:") ||
    lower.startsWith("file:")
  ) {
    throw new Error("Unsupported URL scheme.");
  }
  const withScheme =
    lower.startsWith("http://") || lower.startsWith("https://")
      ? trimmed
      : `https://${trimmed}`;
  let parsed;
  try {
    parsed = new URL(withScheme);
  } catch {
    throw new Error("Please enter a valid website URL.");
  }
  if (!["http:", "https:"].includes(parsed.protocol) || !parsed.hostname) {
    throw new Error("Please enter a valid website URL.");
  }
  if (parsed.hostname !== "localhost" && !parsed.hostname.includes(".")) {
    throw new Error("Please enter a valid domain name.");
  }
  return withScheme;
}

export default function ProfilePage() {
  const { username } = useParams();
  const [searchParams] = useSearchParams();
  const isAchievementsView = searchParams.get("tab") === "achievements";
  const [achFilter, setAchFilter] = useState("All");
  const { user, refreshMe, logout } = useAuth();
  const navigate = useNavigate();

  const [profile, setProfile] = useState(null);
  const [posts, setPosts] = useState([]);
  const [savedPosts, setSavedPosts] = useState([]);
  const [activeTab, setActiveTab] = useState("posts");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [userStories, setUserStories] = useState([]);
  const [showStoryViewer, setShowStoryViewer] = useState(false);
  const [showCreateStory, setShowCreateStory] = useState(false);
  const [followModalMode, setFollowModalMode] = useState(null); // "followers" | "following" | null
  const [followItems, setFollowItems] = useState([]);
  const [followHasMore, setFollowHasMore] = useState(false);
  const [followLoading, setFollowLoading] = useState(false);
  const [followQuery, setFollowQuery] = useState("");
  const followReqRef = useRef(0);
  const [unfollowingId, setUnfollowingId] = useState(null);
  const [form, setForm] = useState({
    full_name: "",
    username: "",
    bio: "",
    website_url: "",
    avatar_url: "",
    university: "",
    major: "",
    graduation_year: "",
  });
  const [avatarFile, setAvatarFile] = useState(null);
  const [avatarPreview, setAvatarPreview] = useState("");
  const [avatarProgress, setAvatarProgress] = useState(0);
  const [profileError, setProfileError] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const avatarInputRef = useRef(null);

  // Instagram-style Profile Picture Preview & Editor Modal
  const [showAvatarModal, setShowAvatarModal] = useState(false);
  const [showAvatarSourcePicker, setShowAvatarSourcePicker] = useState(false);
  const [showAvatarCamera, setShowAvatarCamera] = useState(false);
  const [modalAvatarFile, setModalAvatarFile] = useState(null);
  const [modalAvatarPreview, setModalAvatarPreview] = useState("");
  const [modalAvatarProgress, setModalAvatarProgress] = useState(0);
  const [modalAvatarSaving, setModalAvatarSaving] = useState(false);
  const [modalAvatarError, setModalAvatarError] = useState("");
  const modalGalleryInputRef = useRef(null);

  useEffect(() => {
    return () => {
      if (avatarPreview) URL.revokeObjectURL(avatarPreview);
    };
  }, [avatarPreview]);

  useEffect(() => {
    return () => {
      if (modalAvatarPreview) URL.revokeObjectURL(modalAvatarPreview);
    };
  }, [modalAvatarPreview]);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [prof, userPosts, storiesList] = await Promise.all([
        apiFetch(`/api/users/${encodeURIComponent(username)}`),
        apiFetch(`/api/posts?tab=user&username=${encodeURIComponent(username)}`),
        apiFetch(`/api/users/${encodeURIComponent(username)}/stories`).catch(() => []),
      ]);
      setProfile(prof);
      setPosts(userPosts);
      setUserStories(Array.isArray(storiesList) ? storiesList : []);
      if (prof.is_self || prof.id === user?.id) {
        apiFetch("/api/posts?tab=bookmarks")
          .then(setSavedPosts)
          .catch(() => setSavedPosts([]));
      }
      setForm({
        full_name: prof.full_name || "",
        username: prof.username || "",
        bio: prof.bio || "",
        website_url: prof.website_url || "",
        avatar_url: prof.avatar_url || "",
        university: prof.university || "",
        major: prof.major || "",
        graduation_year: prof.graduation_year ? String(prof.graduation_year) : "",
      });
      setAvatarFile(null);
      setAvatarPreview((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return "";
      });
    } catch (err) {
      setError(err.message || "Profile not found");
    } finally {
      setLoading(false);
    }
  }, [username]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const handleToggleFollow = async () => {
    if (!profile) return;
    const prevFollowing = Boolean(profile.is_following);
    const prevCount = profile.followers_count || 0;
    const optimisticFollowing = !prevFollowing;
    const optimisticCount = Math.max(0, prevCount + (optimisticFollowing ? 1 : -1));

    setProfile((prev) =>
      prev
        ? {
            ...prev,
            is_following: optimisticFollowing,
            followers_count: optimisticCount,
          }
        : prev
    );

    try {
      const res = await apiFetch(`/api/users/${profile.id}/follow`, {
        method: "POST",
      });
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              is_following: res.following,
              followers_count: res.followers_count,
            }
          : prev
      );
      window.dispatchEvent(
        new CustomEvent("cc:follow-changed", {
          detail: {
            targetUserId: profile.id,
            following: res.following,
            followersCount: res.followers_count,
            myFollowingCount: res.my_following_count,
          },
        })
      );
      apiFetch(`/api/users/${encodeURIComponent(profile.username)}/stories`)
        .then((storiesList) => {
          setUserStories(Array.isArray(storiesList) ? storiesList : []);
        })
        .catch(() => {});
    } catch {
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              is_following: prevFollowing,
              followers_count: prevCount,
            }
          : prev
      );
    }
  };

  const handleToggleBlock = async () => {
    if (!profile) return;
    const res = await apiFetch(`/api/users/${profile.id}/block`, {
      method: "POST",
    });
    if (res.blocked) {
      setProfile((prev) => ({
        ...prev,
        is_blocked: true,
        is_following: false,
      }));
      setPosts([]);
      setUserStories([]);
    } else {
      await loadProfile();
    }
  };

  const fetchFollowList = useCallback(
    async (mode, queryText, offsetVal = 0) => {
      if (!profile || !mode) return;
      const reqId = ++followReqRef.current;
      setFollowLoading(true);
      try {
        const params = new URLSearchParams({
          limit: "30",
          offset: String(offsetVal),
        });
        if (queryText.trim()) {
          params.set("q", queryText.trim());
        }
        const res = await apiFetch(
          `/api/users/${encodeURIComponent(profile.username)}/${mode}?${params.toString()}`
        );
        if (reqId !== followReqRef.current) return;
        const nextItems = Array.isArray(res?.items) ? res.items : [];
        if (offsetVal === 0) {
          setFollowItems(nextItems);
        } else {
          setFollowItems((prev) => [...prev, ...nextItems]);
        }
        setFollowHasMore(Boolean(res?.has_more));
      } catch {
        if (reqId === followReqRef.current && offsetVal === 0) {
          setFollowItems([]);
        }
      } finally {
        if (reqId === followReqRef.current) {
          setFollowLoading(false);
        }
      }
    },
    [profile]
  );

  const openFollowModal = (mode) => {
    if (!profile) return;
    setFollowQuery("");
    setFollowItems([]);
    setFollowHasMore(false);
    setFollowModalMode(mode);
  };

  useEffect(() => {
    if (!followModalMode || !profile) return;
    const delay = followQuery.trim() ? 200 : 0;
    const timer = setTimeout(() => {
      fetchFollowList(followModalMode, followQuery, 0);
    }, delay);
    return () => clearTimeout(timer);
  }, [followModalMode, followQuery, profile, fetchFollowList]);

  const loadMoreFollows = async () => {
    if (!profile || !followModalMode || followLoading || !followHasMore) return;
    await fetchFollowList(followModalMode, followQuery, followItems.length);
  };

  const handleUnfollowFromModal = async (targetUserId) => {
    setUnfollowingId(targetUserId);
    try {
      const res = await apiFetch(`/api/users/${targetUserId}/follow`, {
        method: "POST",
      });
      if (!res.following) {
        setFollowItems((prev) => prev.filter((u) => u.id !== targetUserId));
        setProfile((prev) =>
          prev
            ? {
                ...prev,
                following_count:
                  typeof res.my_following_count === "number"
                    ? res.my_following_count
                    : Math.max(0, (prev.following_count || 1) - 1),
              }
            : prev
        );
        window.dispatchEvent(
          new CustomEvent("cc:follow-changed", {
            detail: {
              targetUserId,
              following: false,
              followersCount: res.followers_count,
              myFollowingCount: res.my_following_count,
            },
          })
        );
      }
    } finally {
      setUnfollowingId(null);
    }
  };

  const handleMessage = async () => {
    if (!profile) return;
    const conv = await apiFetch("/api/conversations", {
      method: "POST",
      body: JSON.stringify({ member_ids: [profile.id], is_group: false }),
    });
    navigate(`/messages?conv=${conv.id}`);
  };

  const handleSelectAvatar = (e) => {
    setProfileError("");
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!ALLOWED_AVATAR_TYPES.includes(file.type)) {
      setProfileError("Please select a JPG, JPEG, PNG, or WebP image.");
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setProfileError("Profile picture must be 10 MB or smaller.");
      return;
    }
    if (avatarPreview) URL.revokeObjectURL(avatarPreview);
    setAvatarFile(file);
    setAvatarPreview(URL.createObjectURL(file));
  };

  const handleRemoveAvatar = () => {
    if (avatarPreview) URL.revokeObjectURL(avatarPreview);
    setAvatarFile(null);
    setAvatarPreview("");
    setForm((p) => ({ ...p, avatar_url: "" }));
  };

  const openAvatarModal = () => {
    if (!profile) return;
    setModalAvatarError("");
    setShowAvatarSourcePicker(false);
    setShowAvatarModal(true);
  };

  const closeAvatarModal = () => {
    if (modalAvatarSaving) return;
    if (modalAvatarPreview) URL.revokeObjectURL(modalAvatarPreview);
    setModalAvatarFile(null);
    setModalAvatarPreview("");
    setModalAvatarProgress(0);
    setModalAvatarError("");
    setShowAvatarSourcePicker(false);
    setShowAvatarCamera(false);
    setShowAvatarModal(false);
  };

  const applyModalAvatarFile = (file) => {
    setModalAvatarError("");
    if (!file) return;
    if (!ALLOWED_AVATAR_TYPES.includes(file.type)) {
      setModalAvatarError("Please select a JPG, JPEG, PNG, or WebP image.");
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setModalAvatarError("Profile picture must be 10 MB or smaller.");
      return;
    }
    if (modalAvatarPreview) URL.revokeObjectURL(modalAvatarPreview);
    setModalAvatarFile(file);
    setModalAvatarPreview(URL.createObjectURL(file));
    setShowAvatarSourcePicker(false);
  };

  const handleModalSelectAvatar = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    applyModalAvatarFile(file);
  };

  const handleModalCameraCapture = (file) => {
    setShowAvatarCamera(false);
    applyModalAvatarFile(file);
  };

  const handleModalCancelPreview = () => {
    if (modalAvatarSaving) return;
    if (modalAvatarPreview) URL.revokeObjectURL(modalAvatarPreview);
    setModalAvatarFile(null);
    setModalAvatarPreview("");
    setModalAvatarError("");
    setModalAvatarProgress(0);
  };

  const handleModalSaveAvatar = async () => {
    if (!modalAvatarFile || !profile || !(profile.is_self || profile.id === user?.id)) {
      return;
    }
    setModalAvatarError("");
    setModalAvatarSaving(true);
    setModalAvatarProgress(0);
    try {
      const uploaded = await uploadMediaFile(modalAvatarFile, {
        scope: "avatar",
        onProgress: setModalAvatarProgress,
      });
      const updated = await apiFetch("/api/users/me", {
        method: "PUT",
        body: JSON.stringify({
          full_name: profile.full_name || "",
          username: profile.username || "",
          bio: profile.bio || "",
          website_url: profile.website_url || "",
          avatar_url: uploaded.url,
          university: profile.university || "",
          major: profile.major || "",
          graduation_year: profile.graduation_year || null,
        }),
      });

      const nextAvatar = updated.avatar_url || uploaded.url;
      setProfile((prev) => (prev ? { ...prev, ...updated, avatar_url: nextAvatar } : prev));
      setForm((p) => ({ ...p, avatar_url: nextAvatar }));
      setPosts((prev) =>
        prev.map((post) =>
          post.author?.id === updated.id
            ? { ...post, author: { ...post.author, avatar_url: nextAvatar } }
            : post
        )
      );
      setSavedPosts((prev) =>
        prev.map((post) =>
          post.author?.id === updated.id
            ? { ...post, author: { ...post.author, avatar_url: nextAvatar } }
            : post
        )
      );

      await refreshMe();
      if (modalAvatarPreview) URL.revokeObjectURL(modalAvatarPreview);
      setModalAvatarFile(null);
      setModalAvatarPreview("");
      setShowAvatarModal(false);
    } catch (err) {
      setModalAvatarError(err.message || "Could not update profile picture.");
    } finally {
      setModalAvatarSaving(false);
      setModalAvatarProgress(0);
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setProfileError("");

    let normalizedWebsite = "";
    try {
      normalizedWebsite = normalizeWebsiteInput(form.website_url);
    } catch (err) {
      setProfileError(err.message);
      return;
    }

    setSavingProfile(true);
    setAvatarProgress(0);
    try {
      let nextAvatarUrl = form.avatar_url;
      if (avatarFile) {
        const uploaded = await uploadMediaFile(avatarFile, {
          scope: "avatar",
          onProgress: setAvatarProgress,
        });
        nextAvatarUrl = uploaded.url;
      }

      const updated = await apiFetch("/api/users/me", {
        method: "PUT",
        body: JSON.stringify({
          full_name: form.full_name,
          username: form.username,
          bio: form.bio,
          website_url: normalizedWebsite,
          avatar_url: nextAvatarUrl,
          university: form.university,
          major: form.major,
          graduation_year: form.graduation_year
            ? parseInt(form.graduation_year, 10)
            : null,
        }),
      });

      setProfile((prev) => (prev ? { ...prev, ...updated } : prev));
      setForm((p) => ({
        ...p,
        avatar_url: updated.avatar_url || "",
        website_url: updated.website_url || "",
        username: updated.username || p.username,
      }));
      if (avatarPreview) URL.revokeObjectURL(avatarPreview);
      setAvatarFile(null);
      setAvatarPreview("");
      await refreshMe();
      setEditing(false);

      if (updated.username && updated.username !== profile?.username) {
        navigate(`/profile/${updated.username}`, { replace: true });
      }
    } catch (err) {
      setProfileError(err.message || "Could not save profile changes.");
    } finally {
      setSavingProfile(false);
      setAvatarProgress(0);
    }
  };

  return (
    <Layout showRightSidebar={false}>
      <div className="max-w-4xl mx-auto space-y-3.5 md:space-y-6">
        {loading ? (
          <div className="cc-card p-4 md:p-8 rounded-2xl text-center text-sm" style={{ color: "var(--text-secondary)" }}>
            Loading profile...
          </div>
        ) : error ? (
          <div className="cc-card p-4 md:p-8 rounded-2xl text-center text-sm text-rose-400">
            {error}
          </div>
        ) : profile ? (
          <>
            {isAchievementsView ? (
              <div className="cc-card p-4 md:p-5 rounded-2xl flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                    style={{
                      backgroundColor: "var(--accent-soft)",
                      color: "var(--brand-teal)",
                    }}
                  >
                    <Award size={20} />
                  </div>
                  <div>
                    <h1 className="font-display font-bold text-lg md:text-xl">
                      Achievements &amp; Certifications
                    </h1>
                    <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                      All posts and certifications shared by {profile.full_name}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {["All", "Achievement", "Certification", "Project", "Hackathon"].map((cat) => {
                    const active = achFilter === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setAchFilter(cat)}
                        className="px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer border transition-colors"
                        style={{
                          backgroundColor: active ? "var(--accent-color)" : "var(--surface-elevated)",
                          color: active ? "var(--accent-fg)" : "var(--text-secondary)",
                          borderColor: active ? "var(--accent-border)" : "var(--border)",
                        }}
                      >
                        {cat}
                      </button>
                    );
                  })}
                  {(profile.is_self || profile.id === user?.id) && (
                    <button
                      type="button"
                      onClick={() => setShowCreate(true)}
                      className="cc-btn-accent px-3.5 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus size={14} />
                      <span>Post</span>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <>
            {/* Mobile Profile Header (Reference Phone 5) */}
            <section className="md:hidden space-y-4">
              <div className="flex items-center justify-between">
                <span className="font-display font-bold text-base">
                  @{profile.username}
                </span>
                <div className="flex items-center gap-2">
                  {(profile.is_self || profile.id === user?.id) && (
                    <>
                      <Link
                        to="/settings"
                        className="w-9 h-9 rounded-full flex items-center justify-center border"
                        style={{
                          backgroundColor: "var(--surface)",
                          borderColor: "var(--border)",
                          color: "var(--text-primary)",
                        }}
                        aria-label="Settings"
                        title="Settings"
                      >
                        <Settings size={16} />
                      </Link>
                      <button
                        type="button"
                        onClick={async () => {
                          await logout();
                          navigate("/login");
                        }}
                        className="w-9 h-9 p-0.5 rounded-full border flex items-center justify-center cursor-pointer transition-transform active:scale-95"
                        style={{
                          backgroundColor: "var(--surface)",
                          borderColor: "var(--accent-color)",
                        }}
                        aria-label="Log out"
                        title="Log out"
                      >
                        <img
                          src="/logout-icon.png"
                          alt="Logout"
                          className="w-full h-full rounded-full object-cover"
                        />
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-5">
                <button
                  type="button"
                  onClick={openAvatarModal}
                  className="rounded-full p-0.5 shrink-0 cursor-pointer transition-transform active:scale-95"
                  style={{
                    border:
                      userStories.length > 0
                        ? "2.5px solid var(--accent-color)"
                        : "2px solid transparent",
                  }}
                  aria-label="View profile picture"
                >
                  <Avatar
                    name={profile.full_name}
                    src={profile.avatar_url}
                    size="xl"
                    highlight
                  />
                </button>
                <div className="flex-1 grid grid-cols-3 text-center gap-2">
                  <div>
                    <div className="font-display font-bold text-lg">
                      {profile.posts_count}
                    </div>
                    <div className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
                      achievements
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openFollowModal("followers")}
                    className="cursor-pointer rounded-xl py-1 hover:opacity-80 transition-opacity"
                  >
                    <div className="font-display font-bold text-lg">
                      {profile.followers_count}
                    </div>
                    <div className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
                      followers
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => openFollowModal("following")}
                    className="cursor-pointer rounded-xl py-1 hover:opacity-80 transition-opacity"
                  >
                    <div className="font-display font-bold text-lg">
                      {profile.following_count}
                    </div>
                    <div className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
                      following
                    </div>
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <h1 className="font-display font-bold text-base uppercase tracking-tight">
                  {profile.full_name}
                </h1>
                {(profile.university || profile.major || profile.graduation_year) && (
                  <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                    {[
                      profile.major,
                      profile.university,
                      profile.graduation_year
                        ? `Class of ${profile.graduation_year}`
                        : "",
                    ]
                      .filter(Boolean)
                      .join(" • ")}
                  </p>
                )}
                {profile.bio && (
                  <p className="text-xs leading-relaxed pt-0.5" style={{ color: "var(--text-secondary)" }}>
                    {profile.bio}
                  </p>
                )}
                {profile.website_url && (
                  <a
                    href={profile.website_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold hover:underline pt-0.5 break-all"
                    style={{ color: "var(--accent-ink)" }}
                  >
                    <Link2 size={13} className="shrink-0" />
                    <span>{profile.website_url.replace(/^https?:\/\//i, "")}</span>
                    <ExternalLink size={11} className="shrink-0 opacity-75" />
                  </a>
                )}
              </div>

              <div className="flex items-center gap-2">
                {profile.is_self || profile.id === user?.id ? (
                  <button
                    type="button"
                    onClick={() => setEditing((v) => !v)}
                    className="w-full py-2.5 min-h-[42px] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer border"
                    style={{
                      backgroundColor: "var(--surface-elevated)",
                      borderColor: "var(--border)",
                      color: "var(--text-primary)",
                    }}
                  >
                    <Edit3 size={14} />
                    <span>{editing ? "Cancel" : "Edit Profile"}</span>
                  </button>
                ) : profile.is_blocked ? (
                  <button
                    type="button"
                    onClick={handleToggleBlock}
                    className="w-full py-2.5 min-h-[42px] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer border text-rose-500"
                    style={{
                      backgroundColor: "var(--surface-elevated)",
                      borderColor: "var(--border)",
                    }}
                  >
                    <Ban size={14} />
                    <span>Unblock @{profile.username}</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleToggleFollow}
                      className="cc-btn-accent flex-1 py-2.5 min-h-[42px] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {profile.is_following ? (
                        <>
                          <UserCheck size={14} />
                          <span>Unfollow</span>
                        </>
                      ) : (
                        <>
                          <UserPlus size={14} />
                          <span>Follow</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleMessage}
                      className="flex-1 py-2.5 min-h-[42px] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer border"
                      style={{
                        backgroundColor: "var(--surface-elevated)",
                        borderColor: "var(--border)",
                        color: "var(--text-primary)",
                      }}
                    >
                      <MessageCircle size={14} />
                      <span>Message</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleToggleBlock}
                      className="px-3.5 py-2.5 min-h-[42px] rounded-xl text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer border text-rose-500 shrink-0"
                      style={{
                        backgroundColor: "var(--surface-elevated)",
                        borderColor: "var(--border)",
                      }}
                      title="Block user"
                      aria-label="Block user"
                    >
                      <Ban size={14} />
                      <span>Block</span>
                    </button>
                  </>
                )}
              </div>
            </section>

            {/* Desktop Profile Header with Apollo Teal Cover */}
            <section className="hidden md:block cc-card overflow-hidden rounded-2xl">
              <div
                className="h-24 w-full relative"
                style={{
                  background: "linear-gradient(120deg, var(--brand-teal), var(--brand-teal-deep))",
                }}
              />
              <div className="px-8 pb-8 pt-4 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-start gap-6">
                <div className="flex justify-center sm:justify-start relative z-10 -mt-12">
                  <button
                    type="button"
                    onClick={openAvatarModal}
                    className="rounded-full p-1 shrink-0 cursor-pointer transition-transform hover:scale-[1.02] active:scale-95 shadow-md"
                    style={{
                      backgroundColor: "var(--surface)",
                      border:
                        userStories.length > 0
                          ? "2.5px solid var(--accent-color)"
                          : "2px solid var(--border)",
                    }}
                    aria-label="View profile picture"
                  >
                    <Avatar
                      name={profile.full_name}
                      src={profile.avatar_url}
                      size="xl"
                      highlight
                    />
                  </button>
                </div>

                <div className="flex-1 min-w-0 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 max-md:text-center">
                    <div>
                      <div
                        className="text-sm font-semibold"
                        style={{ color: "var(--accent-ink)" }}
                      >
                        @{profile.username}
                      </div>
                      <h1 className="font-display font-bold text-xl sm:text-2xl">
                        {profile.full_name}
                      </h1>
                    </div>

                    <div className="flex flex-wrap items-center justify-center sm:justify-end gap-2">
                      {profile.is_self || profile.id === user?.id ? (
                        <>
                          <button
                            type="button"
                            onClick={() => setEditing((v) => !v)}
                            className="px-4 py-2 max-md:min-h-[40px] rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer border"
                            style={{
                              backgroundColor: "var(--surface-elevated)",
                              borderColor: "var(--border)",
                              color: "var(--text-primary)",
                            }}
                          >
                            <Edit3 size={14} />
                            <span>{editing ? "Cancel" : "Edit Profile"}</span>
                          </button>
                          <Link
                            to="/settings"
                            className="md:hidden px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-semibold flex items-center gap-1.5 border"
                            style={{
                              backgroundColor: "var(--accent-soft)",
                              borderColor: "var(--accent-border)",
                              color: "var(--accent-ink)",
                            }}
                          >
                            <Settings size={14} />
                            <span>Settings</span>
                          </Link>
                        </>
                      ) : profile.is_blocked ? (
                        <button
                          type="button"
                          onClick={handleToggleBlock}
                          className="px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer border text-rose-500"
                          style={{
                            backgroundColor: "var(--surface-elevated)",
                            borderColor: "var(--border)",
                          }}
                        >
                          <Ban size={14} />
                          <span>Unblock</span>
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={handleToggleFollow}
                            className="cc-btn-accent px-4 py-2 max-md:min-h-[40px] rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                          >
                            {profile.is_following ? (
                              <>
                                <UserCheck size={14} />
                                <span>Unfollow</span>
                              </>
                            ) : (
                              <>
                                <UserPlus size={14} />
                                <span>Follow</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={handleMessage}
                            className="px-4 py-2 max-md:min-h-[40px] rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer border"
                            style={{
                              backgroundColor: "var(--surface-elevated)",
                              borderColor: "var(--border)",
                              color: "var(--text-primary)",
                            }}
                          >
                            <MessageCircle size={14} />
                            <span>Message</span>
                          </button>

                          <button
                            type="button"
                            onClick={handleToggleBlock}
                            className="px-3.5 py-2 max-md:min-h-[40px] rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer border text-rose-500"
                            style={{
                              backgroundColor: "var(--surface-elevated)",
                              borderColor: "var(--border)",
                            }}
                          >
                            <Ban size={14} />
                            <span>Block</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Instagram-style Stats Row */}
                  <div
                    className="grid grid-cols-3 md:flex md:items-center gap-2 md:gap-6 text-sm max-md:p-3 max-md:rounded-2xl max-md:border max-md:text-center max-md:bg-[var(--surface-elevated)]"
                    style={{
                      borderColor: "var(--border)",
                    }}
                  >
                    <div>
                      <span className="font-display font-bold block md:inline">{profile.posts_count}</span>{" "}
                      <span className="text-xs md:text-sm" style={{ color: "var(--text-secondary)" }}>achievements</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => openFollowModal("followers")}
                      className="cursor-pointer hover:underline text-left max-md:text-center"
                    >
                      <span className="font-display font-bold block md:inline">{profile.followers_count}</span>{" "}
                      <span className="text-xs md:text-sm" style={{ color: "var(--text-secondary)" }}>followers</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openFollowModal("following")}
                      className="cursor-pointer hover:underline text-left max-md:text-center"
                    >
                      <span className="font-display font-bold block md:inline">{profile.following_count}</span>{" "}
                      <span className="text-xs md:text-sm" style={{ color: "var(--text-secondary)" }}>following</span>
                    </button>
                  </div>

                  {(profile.university || profile.major || profile.graduation_year) && (
                    <div
                      className="text-xs flex items-center gap-1.5"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      <GraduationCap size={14} />
                      <span>
                        {[
                          profile.major,
                          profile.university,
                          profile.graduation_year
                            ? `Class of ${profile.graduation_year}`
                            : "",
                        ]
                          .filter(Boolean)
                          .join(" • ")}
                      </span>
                    </div>
                  )}

                  {profile.bio && (
                    <p
                      className="text-sm leading-relaxed"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {profile.bio}
                    </p>
                  )}
                  {profile.website_url && (
                    <a
                      href={profile.website_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold hover:underline break-all"
                      style={{ color: "var(--accent-ink)" }}
                    >
                      <Link2 size={14} className="shrink-0" />
                      <span>{profile.website_url.replace(/^https?:\/\//i, "")}</span>
                      <ExternalLink size={12} className="shrink-0 opacity-75" />
                    </a>
                  )}
                </div>
              </div>
              </div>
            </section>

            {editing && (
              <form onSubmit={handleSaveProfile} className="cc-card p-4 sm:p-6 rounded-2xl space-y-4">
                <h2 className="font-display font-bold text-base">
                  Edit Student Profile
                </h2>

                {profileError && (
                  <div className="p-3 rounded-xl text-xs font-medium bg-rose-500/10 border border-rose-500/30 text-rose-500">
                    {profileError}
                  </div>
                )}

                {/* Profile Picture Upload */}
                <div
                  className="p-3.5 rounded-2xl border flex flex-wrap items-center gap-4"
                  style={{
                    backgroundColor: "var(--surface-elevated)",
                    borderColor: "var(--border)",
                  }}
                >
                  <Avatar
                    name={form.full_name || profile.full_name}
                    src={avatarPreview || form.avatar_url}
                    size="lg"
                    highlight
                  />
                  <div className="flex-1 min-w-[180px] space-y-2">
                    <div className="text-xs font-semibold">Profile Picture</div>
                    <p className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
                      JPG, JPEG, PNG, or WebP (max 10 MB)
                    </p>
                    <input
                      ref={avatarInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleSelectAvatar}
                      className="hidden"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={savingProfile}
                        onClick={() => avatarInputRef.current?.click()}
                        className="px-3 py-1.5 min-h-[36px] rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 border cursor-pointer"
                        style={{
                          backgroundColor: "var(--surface)",
                          borderColor: "var(--border)",
                          color: "var(--text-primary)",
                        }}
                      >
                        <Camera size={13} />
                        <span>
                          {avatarPreview || form.avatar_url ? "Change Photo" : "Upload Photo"}
                        </span>
                      </button>
                      {(avatarPreview || form.avatar_url) && (
                        <button
                          type="button"
                          disabled={savingProfile}
                          onClick={handleRemoveAvatar}
                          className="px-3 py-1.5 min-h-[36px] rounded-xl text-xs font-semibold inline-flex items-center gap-1 border cursor-pointer text-rose-500"
                          style={{
                            backgroundColor: "var(--surface)",
                            borderColor: "var(--border)",
                          }}
                        >
                          <Trash2 size={13} />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>
                    {savingProfile && avatarFile && (
                      <div className="text-[11px]" style={{ color: "var(--accent-ink)" }}>
                        Uploading photo... {avatarProgress}%
                      </div>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold" style={{ color: "var(--text-secondary)" }}>
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={form.full_name}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, full_name: e.target.value }))
                      }
                      placeholder="Full Name"
                      className="cc-input w-full px-3.5 py-2 text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold" style={{ color: "var(--text-secondary)" }}>
                      Username
                    </label>
                    <input
                      type="text"
                      required
                      minLength={3}
                      maxLength={32}
                      value={form.username}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, username: e.target.value }))
                      }
                      placeholder="username"
                      className="cc-input w-full px-3.5 py-2 text-sm"
                    />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <label className="text-[11px] font-semibold" style={{ color: "var(--text-secondary)" }}>
                      Website / Link in Bio
                    </label>
                    <div className="relative">
                      <Link2
                        size={14}
                        className="absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        style={{ color: "var(--text-muted)" }}
                      />
                      <input
                        type="text"
                        value={form.website_url}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, website_url: e.target.value }))
                        }
                        placeholder="Website URL"
                        className="cc-input w-full pl-9 pr-3.5 py-2 text-sm"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold" style={{ color: "var(--text-secondary)" }}>
                      University
                    </label>
                    <input
                      type="text"
                      value={form.university}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, university: e.target.value }))
                      }
                      placeholder="University"
                      className="cc-input w-full px-3.5 py-2 text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold" style={{ color: "var(--text-secondary)" }}>
                      Major
                    </label>
                    <input
                      type="text"
                      value={form.major}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, major: e.target.value }))
                      }
                      placeholder="Major"
                      className="cc-input w-full px-3.5 py-2 text-sm"
                    />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <label className="text-[11px] font-semibold" style={{ color: "var(--text-secondary)" }}>
                      Graduation Year
                    </label>
                    <input
                      type="number"
                      min={1990}
                      max={2040}
                      value={form.graduation_year}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, graduation_year: e.target.value }))
                      }
                      placeholder="Graduation Year"
                      className="cc-input w-full px-3.5 py-2 text-sm"
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold" style={{ color: "var(--text-secondary)" }}>
                    Bio
                  </label>
                  <textarea
                    rows={3}
                    value={form.bio}
                    onChange={(e) => setForm((p) => ({ ...p, bio: e.target.value }))}
                    placeholder="Tell classmates about your interests and projects..."
                    className="cc-input w-full px-3.5 py-2 text-sm"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    disabled={savingProfile}
                    onClick={() => setEditing(false)}
                    className="px-4 py-2 min-h-[40px] rounded-xl text-xs font-semibold cursor-pointer border"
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
                    disabled={savingProfile}
                    className="cc-btn-accent px-5 py-2 min-h-[40px] rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {savingProfile && <Loader2 size={13} className="animate-spin" />}
                    <span>{savingProfile ? "Saving..." : "Save Changes"}</span>
                  </button>
                </div>
              </form>
            )}
              </>
            )}

            {/* Reference Image 3 Profile Tabs */}
            <section className="space-y-5">
              {!isAchievementsView && (
              <div
                className="max-md:border-b md:border-t grid grid-cols-2 md:flex items-center justify-center md:gap-8"
                style={{ borderColor: "var(--border)" }}
              >
                <button
                  type="button"
                  onClick={() => setActiveTab("posts")}
                  className="py-3 max-md:min-h-[42px] text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-1.5 cursor-pointer max-md:border-b-2 md:border-t-2 max-md:-mb-px md:-mt-px transition-colors"
                  style={{
                    borderColor:
                      activeTab === "posts" ? "var(--accent-ink)" : "transparent",
                    color:
                      activeTab === "posts"
                        ? "var(--text-primary)"
                        : "var(--text-muted)",
                  }}
                >
                  <Grid size={14} className="hidden md:inline" />
                  <span>Achievements</span>
                </button>

                {(profile.is_self || profile.id === user?.id) && (
                  <button
                    type="button"
                    onClick={() => setActiveTab("saved")}
                    className="py-3 max-md:min-h-[42px] text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-1.5 cursor-pointer max-md:border-b-2 md:border-t-2 max-md:-mb-px md:-mt-px transition-colors"
                    style={{
                      borderColor:
                        activeTab === "saved" ? "var(--accent-ink)" : "transparent",
                      color:
                        activeTab === "saved"
                          ? "var(--text-primary)"
                          : "var(--text-muted)",
                    }}
                  >
                    <Bookmark size={14} className="hidden md:inline" />
                    <span>Saved</span>
                  </button>
                )}
              </div>
              )}

              {(isAchievementsView || activeTab === "posts") ? (
                (() => {
                  const visiblePosts = isAchievementsView && achFilter !== "All"
                    ? posts.filter((p) => (p.category || "").toLowerCase() === achFilter.toLowerCase())
                    : posts;
                  return visiblePosts.length === 0 ? (
                  <div
                    className="cc-card p-6 md:p-8 rounded-2xl text-center space-y-3"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    <p className="font-display font-semibold text-sm" style={{ color: "var(--text-primary)" }}>
                      No achievements posted yet
                    </p>
                    <p className="text-xs">
                      Share your first project, certification, or campus milestone!
                    </p>
                    {(profile.is_self || profile.id === user?.id) && (
                      <button
                        type="button"
                        onClick={() => setShowCreate(true)}
                        className="cc-btn-accent cc-pill-btn w-full sm:w-auto px-5 py-2.5 min-h-[42px] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Plus size={14} />
                        <span>Create a post</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 md:gap-4">
                    {visiblePosts.map((post) => (
                      <PostCard
                        key={post.id}
                        post={post}
                        onUpdated={(updated) =>
                          setPosts((prev) =>
                            prev.map((p) => (p.id === updated.id ? updated : p))
                          )
                        }
                        onDeleted={(id) =>
                          setPosts((prev) => prev.filter((p) => p.id !== id))
                        }
                      />
                    ))}
                  </div>
                );
                })()
              ) : savedPosts.length === 0 ? (
                <div
                  className="cc-card p-4 md:p-8 rounded-2xl text-center text-sm"
                  style={{ color: "var(--text-secondary)" }}
                >
                  No saved achievements yet.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 md:gap-4">
                  {savedPosts.map((post) => (
                    <PostCard
                      key={post.id}
                      post={post}
                      onUpdated={(updated) =>
                        setSavedPosts((prev) =>
                          updated.bookmarked_by_me
                            ? prev.map((p) => (p.id === updated.id ? updated : p))
                            : prev.filter((p) => p.id !== updated.id)
                        )
                      }
                      onDeleted={(id) =>
                        setSavedPosts((prev) => prev.filter((p) => p.id !== id))
                      }
                    />
                  ))}
                </div>
              )}
            </section>
          </>
        ) : null}
      </div>

      <CreatePostModal
        open={showCreate}
        onClose={() => setShowCreate(false)}
        onCreated={(created) => {
          if (created?.id) {
            setPosts((prev) =>
              prev.some((p) => p.id === created.id) ? prev : [created, ...prev]
            );
          }
          setProfile((prev) =>
            prev ? { ...prev, posts_count: (prev.posts_count || 0) + 1 } : prev
          );
          loadProfile();
        }}
      />

      <CreateStoryModal
        open={showCreateStory}
        onClose={() => setShowCreateStory(false)}
        onCreated={() => loadProfile()}
      />

      {showStoryViewer && userStories.length > 0 && profile && (
        <StoryViewerModal
          groups={[{ author: profile, stories: userStories }]}
          initialGroupIndex={0}
          onClose={() => setShowStoryViewer(false)}
          onDeleted={(deletedId) => {
            setUserStories((prev) => prev.filter((s) => s.id !== deletedId));
          }}
        />
      )}

      {/* Followers / Following Modal */}
      {followModalMode && (
        <div
          className="fixed inset-0 z-[65] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={followModalMode === "followers" ? "Followers" : "Following"}
        >
          <div className="cc-card cc-no-pop w-full max-w-md max-h-[80vh] flex flex-col overflow-hidden rounded-2xl">
            <div
              className="px-5 py-4 border-b flex items-center justify-between"
              style={{ borderColor: "var(--border)" }}
            >
              <h2 className="font-display font-bold text-base capitalize">
                {followModalMode}
              </h2>
              <button
                type="button"
                onClick={() => setFollowModalMode(null)}
                aria-label="Close"
                className="p-1.5 rounded-lg cursor-pointer"
                style={{ color: "var(--text-secondary)" }}
              >
                <X size={18} />
              </button>
            </div>

            <div className="px-4 py-2.5 border-b" style={{ borderColor: "var(--border)" }}>
              <div className="relative flex items-center">
                <Search
                  size={15}
                  className="absolute left-3 pointer-events-none"
                  style={{ color: "var(--text-secondary)" }}
                />
                <input
                  type="text"
                  value={followQuery}
                  onChange={(e) => setFollowQuery(e.target.value)}
                  placeholder={
                    followModalMode === "followers"
                      ? "Search followers by name or @username..."
                      : "Search following by name or @username..."
                  }
                  aria-label={
                    followModalMode === "followers"
                      ? "Search followers"
                      : "Search following"
                  }
                  className="w-full pl-9 pr-8 py-2 rounded-xl text-sm border focus:outline-none"
                  style={{
                    backgroundColor: "var(--surface-elevated)",
                    borderColor: "var(--border)",
                    color: "var(--text-primary)",
                  }}
                />
                {followQuery && (
                  <button
                    type="button"
                    onClick={() => setFollowQuery("")}
                    aria-label="Clear search"
                    className="absolute right-2.5 p-1 rounded-full cursor-pointer"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y" style={{ borderColor: "var(--border)" }}>
              {followLoading && followItems.length === 0 ? (
                <div className="p-6 text-center text-xs" style={{ color: "var(--text-secondary)" }}>
                  Loading {followModalMode}...
                </div>
              ) : followItems.length === 0 ? (
                <div className="p-8 text-center text-sm" style={{ color: "var(--text-secondary)" }}>
                  {followQuery.trim()
                    ? `No ${followModalMode} matching "${followQuery.trim()}".`
                    : followModalMode === "followers"
                      ? "No followers yet."
                      : "Not following anyone yet."}
                </div>
              ) : (
                followItems.map((item) => (
                  <div
                    key={item.id}
                    className="p-3.5 flex items-center justify-between gap-3"
                    style={{ borderColor: "var(--border)" }}
                  >
                    <Link
                      to={`/profile/${item.username}`}
                      onClick={() => setFollowModalMode(null)}
                      className="flex items-center gap-3 min-w-0 flex-1 group"
                    >
                      <Avatar name={item.full_name} src={item.avatar_url} size="sm" />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold truncate group-hover:underline">
                          {item.full_name}
                        </div>
                        <div className="text-xs truncate" style={{ color: "var(--text-secondary)" }}>
                          @{item.username}
                        </div>
                      </div>
                    </Link>

                    {followModalMode === "following" &&
                      (profile?.is_self || profile?.id === user?.id) && (
                        <button
                          type="button"
                          disabled={unfollowingId === item.id}
                          onClick={() => handleUnfollowFromModal(item.id)}
                          className="px-3 py-1.5 min-h-[34px] rounded-xl text-xs font-semibold border cursor-pointer shrink-0 disabled:opacity-50"
                          style={{
                            backgroundColor: "var(--surface-elevated)",
                            borderColor: "var(--border)",
                            color: "var(--text-primary)",
                          }}
                        >
                          {unfollowingId === item.id ? "..." : "Unfollow"}
                        </button>
                      )}
                  </div>
                ))
              )}

              {followHasMore && (
                <div className="p-3 text-center">
                  <button
                    type="button"
                    disabled={followLoading}
                    onClick={loadMoreFollows}
                    className="text-xs font-semibold cursor-pointer hover:underline"
                    style={{ color: "var(--accent-ink)" }}
                  >
                    {followLoading ? "Loading..." : "Load more"}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {/* Instagram-style Profile Picture Preview & Editor Modal */}
      {showAvatarModal && profile && (
        <div
          className="fixed inset-0 z-[70] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Profile picture preview"
          onClick={closeAvatarModal}
        >
          <div
            className="cc-card cc-no-pop w-full max-w-sm rounded-3xl p-5 sm:p-6 space-y-5 text-center shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="text-left min-w-0">
                <div
                  className="text-xs font-semibold truncate"
                  style={{ color: "var(--accent-ink)" }}
                >
                  @{profile.username}
                </div>
                <h2 className="font-display font-bold text-base truncate">
                  {modalAvatarPreview ? "Preview Profile Photo" : "Profile Photo"}
                </h2>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {userStories.length > 0 && !modalAvatarPreview && (
                  <button
                    type="button"
                    onClick={() => {
                      closeAvatarModal();
                      setShowStoryViewer(true);
                    }}
                    className="px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer border"
                    style={{
                      backgroundColor: "var(--accent-soft)",
                      borderColor: "var(--accent-border)",
                      color: "var(--accent-ink)",
                    }}
                  >
                    View Story
                  </button>
                )}
                <button
                  type="button"
                  onClick={closeAvatarModal}
                  disabled={modalAvatarSaving}
                  aria-label="Close"
                  className="p-1.5 rounded-full cursor-pointer disabled:opacity-50"
                  style={{ color: "var(--text-secondary)" }}
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="flex justify-center py-2">
              {modalAvatarPreview ? (
                <div
                  className="w-52 h-52 sm:w-60 sm:h-60 rounded-full overflow-hidden border-2 shadow-lg"
                  style={{ borderColor: "var(--accent-border)" }}
                >
                  <img
                    src={modalAvatarPreview}
                    alt="New profile preview"
                    className="w-full h-full object-cover"
                  />
                </div>
              ) : (
                <div
                  className="rounded-full p-1 shadow-lg"
                  style={{ border: "2px solid var(--accent-border)" }}
                >
                  <Avatar
                    name={profile.full_name}
                    src={profile.avatar_url}
                    size="2xl"
                    highlight
                  />
                </div>
              )}
            </div>

            {modalAvatarError && (
              <div className="text-xs text-rose-500 font-medium px-2">
                {modalAvatarError}
              </div>
            )}

            {modalAvatarSaving && (
              <div
                className="text-xs font-medium flex items-center justify-center gap-1.5"
                style={{ color: "var(--accent-ink)" }}
              >
                <Loader2 size={14} className="animate-spin" />
                <span>
                  {modalAvatarProgress > 0
                    ? `Uploading... ${modalAvatarProgress}%`
                    : "Saving profile photo..."}
                </span>
              </div>
            )}

            {(profile.is_self || profile.id === user?.id) && (
              <input
                ref={modalGalleryInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleModalSelectAvatar}
                className="hidden"
              />
            )}

            {showAvatarSourcePicker &&
              !modalAvatarPreview &&
              (profile.is_self || profile.id === user?.id) && (
                <div
                  className="grid grid-cols-2 gap-2 p-2.5 rounded-2xl border"
                  style={{
                    backgroundColor: "var(--surface-elevated)",
                    borderColor: "var(--border)",
                  }}
                >
                  <button
                    type="button"
                    onClick={() => modalGalleryInputRef.current?.click()}
                    className="py-2.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer border"
                    style={{
                      backgroundColor: "var(--surface-card)",
                      borderColor: "var(--border)",
                      color: "var(--text-primary)",
                    }}
                  >
                    <ImageIcon size={14} />
                    <span>Device</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAvatarSourcePicker(false);
                      setShowAvatarCamera(true);
                    }}
                    className="py-2.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer border"
                    style={{
                      backgroundColor: "var(--surface-card)",
                      borderColor: "var(--border)",
                      color: "var(--text-primary)",
                    }}
                  >
                    <Camera size={14} />
                    <span>Camera</span>
                  </button>
                </div>
              )}

            <div className="flex items-center gap-2.5 pt-1">
              {modalAvatarPreview ? (
                <>
                  <button
                    type="button"
                    onClick={handleModalCancelPreview}
                    disabled={modalAvatarSaving}
                    className="flex-1 py-2.5 min-h-[42px] rounded-xl text-xs font-semibold border cursor-pointer disabled:opacity-50"
                    style={{
                      backgroundColor: "var(--surface-elevated)",
                      borderColor: "var(--border)",
                      color: "var(--text-primary)",
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleModalSaveAvatar}
                    disabled={modalAvatarSaving}
                    className="cc-btn-accent flex-1 py-2.5 min-h-[42px] rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {modalAvatarSaving ? "Saving..." : "Save"}
                  </button>
                </>
              ) : profile.is_self || profile.id === user?.id ? (
                <>
                  <button
                    type="button"
                    onClick={() => setShowAvatarSourcePicker((v) => !v)}
                    className="cc-btn-accent flex-1 py-2.5 min-h-[42px] rounded-xl text-xs font-semibold cursor-pointer"
                  >
                    Change Profile
                  </button>
                  <button
                    type="button"
                    onClick={closeAvatarModal}
                    className="flex-1 py-2.5 min-h-[42px] rounded-xl text-xs font-semibold border cursor-pointer"
                    style={{
                      backgroundColor: "var(--surface-elevated)",
                      borderColor: "var(--border)",
                      color: "var(--text-primary)",
                    }}
                  >
                    Done
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={closeAvatarModal}
                  className="w-full py-2.5 min-h-[42px] rounded-xl text-xs font-semibold border cursor-pointer"
                  style={{
                    backgroundColor: "var(--surface-elevated)",
                    borderColor: "var(--border)",
                    color: "var(--text-primary)",
                  }}
                >
                  Done
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <CameraCaptureModal
        open={showAvatarCamera}
        onClose={() => setShowAvatarCamera(false)}
        onCapture={handleModalCameraCapture}
      />
    </Layout>
  );
}
