import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  Bookmark,
  Edit3,
  GraduationCap,
  Grid,
  MessageCircle,
  Plus,
  Settings,
  UserCheck,
  UserPlus,
} from "lucide-react";
import Avatar from "../components/Avatar";
import CreatePostModal from "../components/CreatePostModal";
import Layout from "../components/Layout";
import PostCard from "../components/PostCard";
import { useAuth } from "../context/AuthContext";
import { apiFetch } from "../utils/api";

export default function ProfilePage() {
  const { username } = useParams();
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
  const [form, setForm] = useState({
    full_name: "",
    bio: "",
    university: "",
    major: "",
    graduation_year: "",
  });
  const [savingProfile, setSavingProfile] = useState(false);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [prof, userPosts] = await Promise.all([
        apiFetch(`/api/users/${encodeURIComponent(username)}`),
        apiFetch(`/api/posts?tab=user&username=${encodeURIComponent(username)}`),
      ]);
      setProfile(prof);
      setPosts(userPosts);
      if (prof.is_self || prof.id === user?.id) {
        apiFetch("/api/posts?tab=bookmarks")
          .then(setSavedPosts)
          .catch(() => setSavedPosts([]));
      }
      setForm({
        full_name: prof.full_name || "",
        bio: prof.bio || "",
        university: prof.university || "",
        major: prof.major || "",
        graduation_year: prof.graduation_year ? String(prof.graduation_year) : "",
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
    const res = await apiFetch(`/api/users/${profile.id}/follow`, {
      method: "POST",
    });
    setProfile((prev) => ({
      ...prev,
      is_following: res.following,
      followers_count: res.followers_count,
    }));
  };

  const handleMessage = async () => {
    if (!profile) return;
    const conv = await apiFetch("/api/conversations", {
      method: "POST",
      body: JSON.stringify({ member_ids: [profile.id], is_group: false }),
    });
    navigate(`/messages?conv=${conv.id}`);
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await apiFetch("/api/users/me", {
        method: "PUT",
        body: JSON.stringify({
          full_name: form.full_name,
          bio: form.bio,
          university: form.university,
          major: form.major,
          graduation_year: form.graduation_year
            ? parseInt(form.graduation_year, 10)
            : null,
        }),
      });
      await Promise.all([loadProfile(), refreshMe()]);
      setEditing(false);
    } finally {
      setSavingProfile(false);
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
                <Avatar name={profile.full_name} size="xl" highlight />
                <div className="flex-1 grid grid-cols-3 text-center gap-2">
                  <div>
                    <div className="font-display font-bold text-lg">
                      {profile.posts_count}
                    </div>
                    <div className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
                      achievements
                    </div>
                  </div>
                  <div>
                    <div className="font-display font-bold text-lg">
                      {profile.followers_count}
                    </div>
                    <div className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
                      followers
                    </div>
                  </div>
                  <div>
                    <div className="font-display font-bold text-lg">
                      {profile.following_count}
                    </div>
                    <div className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
                      following
                    </div>
                  </div>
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
                          <span>Following</span>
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
                  </>
                )}
              </div>
            </section>

            {/* Desktop Profile Header (unchanged) */}
            <section className="hidden md:block cc-card p-8 rounded-2xl space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center gap-6">
                <div className="flex justify-center sm:justify-start">
                  <Avatar name={profile.full_name} size="xl" highlight />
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
                                <span>Following</span>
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
                    <div>
                      <span className="font-display font-bold block md:inline">{profile.followers_count}</span>{" "}
                      <span className="text-xs md:text-sm" style={{ color: "var(--text-secondary)" }}>followers</span>
                    </div>
                    <div>
                      <span className="font-display font-bold block md:inline">{profile.following_count}</span>{" "}
                      <span className="text-xs md:text-sm" style={{ color: "var(--text-secondary)" }}>following</span>
                    </div>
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
                </div>
              </div>
            </section>

            {editing && (
              <form onSubmit={handleSaveProfile} className="cc-card p-5 space-y-4">
                <h2 className="font-display font-bold text-base">
                  Edit Student Profile
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    value={form.full_name}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, full_name: e.target.value }))
                    }
                    placeholder="Full Name"
                    className="cc-input px-3.5 py-2 text-sm"
                  />
                  <input
                    type="text"
                    value={form.university}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, university: e.target.value }))
                    }
                    placeholder="University"
                    className="cc-input px-3.5 py-2 text-sm"
                  />
                  <input
                    type="text"
                    value={form.major}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, major: e.target.value }))
                    }
                    placeholder="Major"
                    className="cc-input px-3.5 py-2 text-sm"
                  />
                  <input
                    type="number"
                    min={1990}
                    max={2040}
                    value={form.graduation_year}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, graduation_year: e.target.value }))
                    }
                    placeholder="Graduation Year"
                    className="cc-input px-3.5 py-2 text-sm"
                  />
                </div>
                <textarea
                  rows={3}
                  value={form.bio}
                  onChange={(e) => setForm((p) => ({ ...p, bio: e.target.value }))}
                  placeholder="Tell classmates about your interests and projects..."
                  className="cc-input w-full px-3.5 py-2 text-sm"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="cc-btn-accent px-5 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                  >
                    {savingProfile ? "Saving..." : "Save Profile"}
                  </button>
                </div>
              </form>
            )}

            {/* Reference Image 3 Profile Tabs */}
            <section className="space-y-5">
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

              {activeTab === "posts" ? (
                posts.length === 0 ? (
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
                    {posts.map((post) => (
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
                )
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
          setPosts((prev) => [created, ...prev]);
          setProfile((prev) =>
            prev ? { ...prev, posts_count: (prev.posts_count || 0) + 1 } : prev
          );
        }}
      />
    </Layout>
  );
}
