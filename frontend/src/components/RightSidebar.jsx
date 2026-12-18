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
  const [myStats, setMyStats] = useState({ posts_count: 0, followers_count: 0, following_count: 0 });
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

  useEffect(() => {
    if (!user?.username) return;
    apiFetch(`/api/users/${encodeURIComponent(user.username)}`)
      .then((prof) => {
        if (prof) {
          setMyStats({
            posts_count: prof.posts_count ?? 0,
            followers_count: prof.followers_count ?? 0,
            following_count: prof.following_count ?? 0,
          });
        }
      })
      .catch(() => {});
  }, [user?.username]);

  const handleStartChat = async (peerId) => {
    const conv = await apiFetch("/api/conversations", {
      method: "POST",
      body: JSON.stringify({ member_ids: [peerId], is_group: false }),
    });
    navigate(`/messages?conv=${conv.id}`);
  };

  return (
    <aside className="hidden xl:flex flex-col w-80 shrink-0 gap-4 sticky top-20 self-start">
      {/* Latest Campus Highlights */}
      <div className="cc-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold" style={{ color: "var(--brand-teal-deep)" }}>
            <span
              className="w-7 h-7 rounded-lg flex items-center justify-center"
              style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent-gold-ink)" }}
            >
              <TrendingUp size={14} />
            </span>
            <span>Latest Highlights</span>
          </div>
          <Link
            to="/explore"
            className="text-xs font-semibold hover:underline"
            style={{ color: "var(--brand-teal)" }}
          >
            View All →
          </Link>
        </div>

        {loading ? (
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            Loading highlights...
          </p>
        ) : trendingPosts.length === 0 ? (
          <div className="flex items-center gap-2 text-xs" style={{ color: "var(--text-secondary)" }}>
            <Sparkles size={14} style={{ color: "var(--brand-teal)" }} />
            <span>No achievements posted yet.</span>
          </div>
        ) : (
          <div className="space-y-2.5">
            {trendingPosts.map((post) => (
              <Link
                key={post.id}
                to={`/profile/${post.author.username}`}
                className="block p-2.5 rounded-xl border transition-colors hover:bg-[#F4FAFB]"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span
                    className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full"
                    style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent-gold-ink)" }}
                  >
                    <Award size={10} />
                    {post.category}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px]" style={{ color: "var(--text-muted)" }}>
                    <Heart size={10} />
                    {post.likes_count}
                  </span>
                </div>
                <div className="text-xs font-bold line-clamp-1">{post.title}</div>
                <div className="text-[11px] truncate mt-0.5" style={{ color: "var(--text-secondary)" }}>
                  by {post.author.full_name}
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      {/* Your Academic & Campus Stats */}
      {user && (
        <div className="cc-card p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold" style={{ color: "var(--brand-teal-deep)" }}>
            <span
              className="w-7 h-7 rounded-lg flex items-center justify-center"
              style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent-gold-ink)" }}
            >
              <Award size={14} />
            </span>
            <span>Your Campus Stats</span>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="p-2.5 rounded-xl" style={{ backgroundColor: "var(--surface-elevated)" }}>
              <div className="text-base font-display font-bold" style={{ color: "var(--brand-teal-deep)" }}>
                {myStats.posts_count}
              </div>
              <div className="text-[10px] font-medium" style={{ color: "var(--text-secondary)" }}>
                Posts
              </div>
            </div>
            <div className="p-2.5 rounded-xl" style={{ backgroundColor: "var(--surface-elevated)" }}>
              <div className="text-base font-display font-bold" style={{ color: "var(--brand-teal-deep)" }}>
                {myStats.followers_count}
              </div>
              <div className="text-[10px] font-medium" style={{ color: "var(--text-secondary)" }}>
                Followers
              </div>
            </div>
            <div className="p-2.5 rounded-xl" style={{ backgroundColor: "var(--surface-elevated)" }}>
              <div className="text-base font-display font-bold" style={{ color: "var(--brand-teal-deep)" }}>
                {myStats.following_count}
              </div>
              <div className="text-[10px] font-medium" style={{ color: "var(--text-secondary)" }}>
                Following
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Campus Connections */}
      <div className="cc-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold" style={{ color: "var(--brand-teal-deep)" }}>
            <Users size={15} style={{ color: "var(--brand-teal)" }} />
            <span>Campus Connections</span>
          </div>
          <Link
            to="/explore"
            className="text-xs font-semibold hover:underline"
            style={{ color: "var(--brand-teal)" }}
          >
            View All →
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
          <div className="space-y-2.5">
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
                    <div className="text-xs font-bold truncate group-hover:underline">
                      {peer.full_name}
                    </div>
                    <div className="text-[11px] truncate" style={{ color: "var(--text-secondary)" }}>
                      @{peer.username}
                      {peer.major ? ` • ${peer.major}` : ""}
                    </div>
                  </div>
                </Link>

                <button
                  type="button"
                  onClick={() => handleStartChat(peer.id)}
                  className="cc-btn-accent px-3 py-1 rounded-full text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <MessageCircle size={11} />
                  Chat
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
