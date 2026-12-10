import React, { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowRight, Award, MessageCircle, Search } from "lucide-react";
import Avatar from "../components/Avatar";
import Layout from "../components/Layout";
import PostCard from "../components/PostCard";
import { useAuth } from "../context/AuthContext";
import { apiFetch } from "../utils/api";

const EXPLORE_CATEGORIES = [
  "All",
  "Achievement",
  "Project",
  "Hackathon",
  "Research",
  "Milestone",
  "Certification",
];

export default function ExplorePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [students, setStudents] = useState([]);
  const [posts, setPosts] = useState([]);
  const [category, setCategory] = useState("All");
  const [query, setQuery] = useState(() => searchParams.get("q") || "");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const paramQ = searchParams.get("q");
    if (paramQ !== null) setQuery(paramQ);
  }, [searchParams]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      setError("");
      try {
        const userParams = query.trim()
          ? `?q=${encodeURIComponent(query.trim())}`
          : "";
        const postQuery =
          category !== "All"
            ? category
            : query.trim()
            ? query.trim()
            : "";
        const postParams = postQuery
          ? `?tab=all&q=${encodeURIComponent(postQuery)}`
          : "?tab=all";

        const [userList, postList] = await Promise.all([
          apiFetch(`/api/users${userParams}`),
          apiFetch(`/api/posts${postParams}`),
        ]);
        if (active) {
          setStudents(Array.isArray(userList) ? userList : []);
          setPosts(Array.isArray(postList) ? postList : []);
        }
      } catch (err) {
        if (active) setError(err.message || "Unable to load search results");
      } finally {
        if (active) setLoading(false);
      }
    }, 150);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, category]);

  const handleMessage = async (peerId) => {
    const conv = await apiFetch("/api/conversations", {
      method: "POST",
      body: JSON.stringify({ member_ids: [peerId], is_group: false }),
    });
    navigate(`/messages?conv=${conv.id}`);
  };

  const normQuery = query.trim().replace(/^@/, "").toLowerCase();

  return (
    <Layout>
      <div className="max-w-[680px] mx-auto space-y-3.5 md:space-y-6">
        {/* Search Header */}
        <div className="space-y-4">
          <div className="relative">
            <Search
              size={17}
              className="absolute left-4 top-1/2 -translate-y-1/2"
              style={{ color: "var(--text-muted)" }}
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by name, @username, major, or university..."
              className="cc-input w-full pl-11 pr-4 py-3 text-sm rounded-full"
            />
          </div>

          {/* Reference Image 4 Horizontal Category Chips */}
          <div
            data-lenis-prevent
            className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1"
          >
            {EXPLORE_CATEGORIES.map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className="px-3.5 py-1.5 max-md:min-h-[40px] rounded-full text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
                  style={{
                    backgroundColor: active
                      ? "var(--accent-color)"
                      : "var(--surface)",
                    color: active ? "var(--accent-fg)" : "var(--text-secondary)",
                    border: active
                      ? "1px solid var(--accent-border)"
                      : "1px solid var(--border)",
                  }}
                >
                  {cat !== "All" && <Award size={11} />}
                  <span>{cat}</span>
                </button>
              );
            })}
          </div>
        </div>

        {error && (
          <div className="p-3.5 rounded-2xl text-xs font-medium bg-rose-500/10 border border-rose-500/30 text-rose-500">
            {error}
          </div>
        )}

        {loading ? (
          <div
            className="cc-card p-4 md:p-8 rounded-2xl text-center text-sm"
            style={{ color: "var(--text-secondary)" }}
          >
            Searching...
          </div>
        ) : (
          <div className="space-y-3.5 md:space-y-7">
            {/* Profiles Section */}
            <section className="space-y-3">
              <h2
                className="text-xs font-bold uppercase tracking-wider px-1"
                style={{ color: "var(--text-secondary)" }}
              >
                Profiles ({students.length})
              </h2>
              {students.length === 0 ? (
                <div
                  className="cc-card p-4 md:p-6 rounded-2xl text-center text-sm"
                  style={{ color: "var(--text-secondary)" }}
                >
                  No matching verified profiles found.
                </div>
              ) : (
                <div className="space-y-3.5 md:space-y-2.5">
                  {students.map((s) => {
                    const exact =
                      normQuery.length > 0 &&
                      (s.full_name.toLowerCase() === normQuery ||
                        s.username.toLowerCase() === normQuery);
                    return (
                      <div
                        key={s.id}
                        className="cc-card p-4 rounded-2xl flex items-center justify-between gap-3"
                      >
                        <Link
                          to={`/profile/${s.username}`}
                          className="flex items-center gap-3.5 min-w-0 group flex-1"
                        >
                          <Avatar name={s.full_name} size="md" highlight={exact} />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-semibold truncate group-hover:underline">
                                {s.full_name}
                              </span>
                              {exact && (
                                <span
                                  className="px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0"
                                  style={{
                                    backgroundColor: "var(--accent-color)",
                                    color: "var(--accent-fg)",
                                  }}
                                >
                                  Exact match
                                </span>
                              )}
                            </div>
                            <div
                              className="text-xs truncate"
                              style={{ color: "var(--text-secondary)" }}
                            >
                              @{s.username}
                              {s.major ? ` • ${s.major}` : ""}
                              {s.university ? ` • ${s.university}` : ""}
                            </div>
                          </div>
                        </Link>

                        <div className="flex items-center gap-2 shrink-0">
                          {s.id !== user?.id ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleMessage(s.id)}
                                className="px-3 py-1.5 max-md:min-h-[40px] rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer border"
                                style={{
                                  backgroundColor: "var(--accent-soft)",
                                  color: "var(--accent-ink)",
                                  borderColor: "var(--accent-border)",
                                }}
                              >
                                <MessageCircle size={13} />
                                Chat
                              </button>
                              <Link
                                to={`/profile/${s.username}`}
                                className="p-2 max-md:min-h-[40px] max-md:min-w-[40px] flex items-center justify-center rounded-xl border transition-colors"
                                style={{
                                  backgroundColor: "var(--surface-elevated)",
                                  borderColor: "var(--border)",
                                  color: "var(--text-primary)",
                                }}
                                title="View profile"
                                aria-label={`View ${s.full_name}'s profile`}
                              >
                                <ArrowRight size={14} />
                              </Link>
                            </>
                          ) : (
                            <span
                              className="text-[11px] px-3 py-1 rounded-full font-medium"
                              style={{
                                backgroundColor: "var(--surface-elevated)",
                                color: "var(--text-secondary)",
                              }}
                            >
                              You
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Matching Achievements Grid (Reference Image 4) */}
            {posts.length > 0 && (
              <section className="space-y-3">
                <h2
                  className="text-xs font-bold uppercase tracking-wider px-1"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Achievements ({posts.length})
                </h2>
                <div className="space-y-3.5 md:space-y-4">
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
              </section>
            )}
          </div>
        )}
      </div>
    </Layout>
  );
}
