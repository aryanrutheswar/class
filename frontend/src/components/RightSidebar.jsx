import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Award, Heart, MessageCircle, Sparkles, TrendingUp, Users } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { apiFetch } from "../utils/api";
import Avatar from "./Avatar";

export default function RightSidebar() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [classmates, setClassmates] = useState([]);
  const [trendingPosts, setTrendingPosts] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const loadSidebarData = async () => {
      setLoading(true);
      try {
        const [usersData, postsData] = await Promise.all([
          apiFetch("/api/users/connections").catch(() => []),
          apiFetch("/api/posts?tab=all").catch(() => []),
        ]);
        if (!active) return;

        const others = Array.isArray(usersData)
          ? usersData.filter((u) => u.id !== user?.id).slice(0, 5)
          : [];
        setClassmates(others);

        const sortedPosts = Array.isArray(postsData)
          ? [...postsData]
              .sort(
                (a, b) =>
                  b.likes_count + b.comments_count - (a.likes_count + a.comments_count)
              )
              .slice(0, 3)
          : [];
        setTrendingPosts(sortedPosts);
      } finally {
        if (active) setLoading(false);
      }
    };
    loadSidebarData();
    const handleFollowChanged = () => {
      apiFetch("/api/users/connections")
        .then((usersData) => {
          if (!active) return;
          const others = Array.isArray(usersData)
            ? usersData.filter((u) => u.id !== user?.id).slice(0, 5)
            : [];
          setClassmates(others);
        })
        .catch(() => {});
    };
    window.addEventListener("cc:follow-changed", handleFollowChanged);
    return () => {
      active = false;
      window.removeEventListener("cc:follow-changed", handleFollowChanged);
    };
  }, [user?.id]);

  const handleStartChat = async (peerId) => {
    const conv = await apiFetch("/api/conversations", {
      method: "POST",
      body: JSON.stringify({ member_ids: [peerId], is_group: false }),
    });
    navigate(`/messages?conv=${conv.id}`);
  };

  return (
    <aside className="hidden xl:flex flex-col w-80 shrink-0 gap-5 sticky top-24 self-start">
      {/* Current Student Mini Card */}
      {user && (
        <div className="cc-card p-4 flex items-center justify-between gap-3">
          <Link
            to={`/profile/${user.username}`}
            className="flex items-center gap-3 min-w-0 group"
          >
            <Avatar name={user.full_name} src={user.avatar_url} size="md" highlight />
            <div className="min-w-0">
              <div className="text-sm font-semibold truncate group-hover:underline">
                {user.full_name}
              </div>
              <div
                className="text-xs truncate"
                style={{ color: "var(--text-secondary)" }}
              >
                @{user.username}
              </div>
            </div>
          </Link>
          <Link
            to={`/profile/${user.username}`}
            className="text-xs font-semibold shrink-0 hover:underline"
            style={{ color: "var(--accent-ink)" }}
          >
            Profile
          </Link>
        </div>
      )}

      {/* Suggested Classmates (Real API Data) */}
      <div className="cc-card p-4 space-y-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider" style={{ color: "var(--text-secondary)" }}>
            <Users size={14} style={{ color: "var(--accent-ink)" }} />
            <span>Classmates</span>
          </div>
          <Link
            to="/explore"
            className="text-xs font-semibold hover:underline"
            style={{ color: "var(--accent-ink)" }}
          >
            See all
          </Link>
        </div>

        {loading ? (
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            Loading classmates...
          </p>
        ) : classmates.length === 0 ? (
          <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            Search by exact name or @username to find and follow classmates.
          </p>
        ) : (
          <div className="space-y-3">
            {classmates.map((peer) => (
              <div
                key={peer.id}
                className="flex items-center justify-between gap-2.5"
              >
                <Link
                  to={`/profile/${peer.username}`}
                  className="flex items-center gap-2.5 min-w-0 group"
                >
                  <Avatar name={peer.full_name} src={peer.avatar_url} size="sm" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate group-hover:underline">
                      {peer.full_name}
                    </div>
                    <div
                      className="text-[11px] truncate"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      @{peer.username}
                      {peer.major ? ` • ${peer.major}` : ""}
                    </div>
                  </div>
                </Link>

                <button
                  type="button"
                  onClick={() => handleStartChat(peer.id)}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer shrink-0 border transition-colors"
                  style={{
                    backgroundColor: "var(--accent-soft)",
                    color: "var(--accent-ink)",
                    borderColor: "var(--accent-border)",
                  }}
                >
                  <MessageCircle size={11} />
                  Chat
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Trending Campus Achievements (Real API Data) */}
      <div className="cc-card p-4 space-y-3.5">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider" style={{ color: "var(--text-secondary)" }}>
          <TrendingUp size={14} style={{ color: "var(--accent-ink)" }} />
          <span>Trending Campus</span>
        </div>

        {loading ? (
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            Loading highlights...
          </p>
        ) : trendingPosts.length === 0 ? (
          <div className="flex items-center gap-2 text-xs" style={{ color: "var(--text-secondary)" }}>
            <Sparkles size={14} style={{ color: "var(--accent-ink)" }} />
            <span>No achievements posted yet.</span>
          </div>
        ) : (
          <div className="space-y-3">
            {trendingPosts.map((post) => (
              <Link
                key={post.id}
                to={`/profile/${post.author.username}`}
                className="block p-2.5 rounded-xl border transition-colors"
                style={{
                  backgroundColor: "var(--surface-elevated)",
                  borderColor: "var(--border)",
                }}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span
                    className="inline-flex items-center gap-1 text-[10px] font-semibold"
                    style={{ color: "var(--accent-ink)" }}
                  >
                    <Award size={11} />
                    {post.category}
                  </span>
                  <span
                    className="inline-flex items-center gap-1 text-[10px]"
                    style={{ color: "var(--text-muted)" }}
                  >
                    <Heart size={10} />
                    {post.likes_count}
                  </span>
                </div>
                <div className="text-xs font-semibold line-clamp-1">
                  {post.title}
                </div>
                <div
                  className="text-[11px] truncate mt-0.5"
                  style={{ color: "var(--text-secondary)" }}
                >
                  by @{post.author.username}
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      <p className="text-[11px] px-2" style={{ color: "var(--text-muted)" }}>
        ClassConnect • The Apollo University
      </p>
    </aside>
  );
}
