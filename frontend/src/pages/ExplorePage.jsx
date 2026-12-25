import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowRight, Award, Check, MessageCircle, Plus, Search, User, Users, X } from "lucide-react";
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
  const [searchParams, setSearchParams] = useSearchParams();
  const [students, setStudents] = useState([]);
  const [posts, setPosts] = useState([]);
  const [communities, setCommunities] = useState([]);
  const [activeTab, setActiveTab] = useState(() => {
    const t = searchParams.get("tab");
    return t === "communities" || t === "users" ? t : "explore";
  });
  const [selectedCommunityId, setSelectedCommunityId] = useState(() => {
    const cid = searchParams.get("community");
    return cid ? Number(cid) : null;
  });
  const [showCreateComm, setShowCreateComm] = useState(false);
  const [commName, setCommName] = useState("");
  const [commDesc, setCommDesc] = useState("");
  const [commCat, setCommCat] = useState("Club");
  const [creatingComm, setCreatingComm] = useState(false);
  const [commError, setCommError] = useState("");
  const [category, setCategory] = useState("All");
  const [query, setQuery] = useState(() => searchParams.get("q") || "");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const latestPostIdRef = useRef(0);
  const pollingInFlightRef = useRef(false);
  const feedEpochRef = useRef(0);
  const scrollRestoreRef = useRef(null);

  useEffect(() => {
    const paramQ = searchParams.get("q");
    if (paramQ !== null) setQuery(paramQ);
    const t = searchParams.get("tab");
    setActiveTab(t === "communities" || t === "users" ? t : "explore");
    const cid = searchParams.get("community");
    setSelectedCommunityId(cid ? Number(cid) : null);
  }, [searchParams]);

  useEffect(() => {
    apiFetch("/api/communities")
      .then((list) => setCommunities(Array.isArray(list) ? list : []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    latestPostIdRef.current = posts.reduce(
      (maxId, p) => (p?.id && p.id > maxId ? p.id : maxId),
      0
    );
  }, [posts]);

  useLayoutEffect(() => {
    const snap = scrollRestoreRef.current;
    if (!snap) return;
    scrollRestoreRef.current = null;
    const delta = document.documentElement.scrollHeight - snap.scrollHeight;
    if (delta > 0) {
      window.scrollTo(0, snap.scrollY + delta);
    }
  }, [posts]);

  useEffect(() => {
    let active = true;
    const epoch = ++feedEpochRef.current;
    const trimmed = query.trim();
    const timer = setTimeout(async () => {
      setLoading(true);
      setError("");
      try {
        const postQuery =
          category !== "All"
            ? category
            : trimmed
            ? trimmed
            : "";
        const params = new URLSearchParams({ tab: "all" });
        if (postQuery) params.set("q", postQuery);
        if (selectedCommunityId) params.set("community_id", String(selectedCommunityId));

        const [userList, postList] = await Promise.all([
          trimmed
            ? apiFetch(`/api/users?q=${encodeURIComponent(trimmed)}`)
            : activeTab === "users"
            ? apiFetch("/api/users/connections")
            : Promise.resolve([]),
          activeTab === "users"
            ? Promise.resolve([])
            : apiFetch(`/api/posts?${params.toString()}`),
        ]);
        if (active && epoch === feedEpochRef.current) {
          const safePosts = Array.isArray(postList) ? postList : [];
          latestPostIdRef.current = safePosts.reduce(
            (maxId, p) => (p?.id && p.id > maxId ? p.id : maxId),
            0
          );
          setStudents(Array.isArray(userList) ? userList : []);
          setPosts(safePosts);
        }
      } catch (err) {
        if (active && epoch === feedEpochRef.current) {
          setError(err.message || "Unable to load search results");
        }
      } finally {
        if (active && epoch === feedEpochRef.current) setLoading(false);
      }
    }, 220);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, category, selectedCommunityId, activeTab]);

  const pollNewPosts = useCallback(async () => {
    if (document.visibilityState !== "visible") return;
    if (activeTab !== "explore") return;
    if (query.trim()) return;
    if (pollingInFlightRef.current) return;

    const epoch = feedEpochRef.current;
    const afterId = latestPostIdRef.current;
    pollingInFlightRef.current = true;
    try {
      const params = new URLSearchParams({ tab: "all" });
      if (category !== "All") params.set("q", category);
      if (selectedCommunityId) params.set("community_id", String(selectedCommunityId));
      if (afterId > 0) params.set("after_id", String(afterId));

      const data = await apiFetch(`/api/posts?${params.toString()}`);
      if (epoch !== feedEpochRef.current || !Array.isArray(data) || data.length === 0) {
        return;
      }

      if (window.scrollY >= 40) {
        scrollRestoreRef.current = {
          scrollY: window.scrollY,
          scrollHeight: document.documentElement.scrollHeight,
        };
      }

      setPosts((prev) => {
        const existingIds = new Set(prev.map((p) => p.id));
        const fresh = data.filter((p) => p?.id && !existingIds.has(p.id));
        if (fresh.length === 0) {
          scrollRestoreRef.current = null;
          return prev;
        }
        return [...fresh, ...prev];
      });
    } catch {
      // Ignore transient background polling errors
    } finally {
      pollingInFlightRef.current = false;
    }
  }, [activeTab, query, category, selectedCommunityId]);

  useEffect(() => {
    if (activeTab !== "explore" || query.trim()) return undefined;

    const intervalId = setInterval(() => {
      if (document.visibilityState === "visible") {
        pollNewPosts();
      }
    }, 6000);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        pollNewPosts();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    window.addEventListener("focus", handleVisibilityOrFocus);
    window.addEventListener("online", handleVisibilityOrFocus);

    return () => {
      clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.removeEventListener("focus", handleVisibilityOrFocus);
      window.removeEventListener("online", handleVisibilityOrFocus);
    };
  }, [activeTab, query, pollNewPosts]);

  useEffect(() => {
    const handleNewPost = (ev) => {
      const incoming = ev.detail;
      if (!incoming?.id) return;
      if (query.trim()) return;
      if (category !== "All" && incoming.category !== category) return;
      if (selectedCommunityId && incoming.community_id !== selectedCommunityId) return;
      if (window.scrollY >= 40) {
        scrollRestoreRef.current = {
          scrollY: window.scrollY,
          scrollHeight: document.documentElement.scrollHeight,
        };
      }
      setPosts((prev) => {
        if (prev.some((p) => p.id === incoming.id)) {
          scrollRestoreRef.current = null;
          return prev;
        }
        return [incoming, ...prev];
      });
    };
    const handlePostDeleted = (ev) => {
      const postId = ev.detail;
      if (!postId) return;
      setPosts((prev) => prev.filter((p) => p.id !== postId));
    };
    window.addEventListener("unicrew:new-post", handleNewPost);
    window.addEventListener("unicrew:post-deleted", handlePostDeleted);
    return () => {
      window.removeEventListener("unicrew:new-post", handleNewPost);
      window.removeEventListener("unicrew:post-deleted", handlePostDeleted);
    };
  }, [query, category, selectedCommunityId, activeTab]);

  const handleToggleJoinCommunity = async (communityId) => {
    const res = await apiFetch(`/api/communities/${communityId}/join`, {
      method: "POST",
    });
    setCommunities((prev) =>
      prev.map((c) =>
        c.id === communityId
          ? { ...c, joined_by_me: res.joined, members_count: res.members_count }
          : c
      )
    );
  };

  const handleCreateCommunity = async (e) => {
    e.preventDefault();
    if (!commName.trim() || creatingComm) return;
    setCreatingComm(true);
    setCommError("");
    try {
      const created = await apiFetch("/api/communities", {
        method: "POST",
        body: JSON.stringify({
          name: commName.trim(),
          description: commDesc.trim(),
          category: commCat,
        }),
      });
      setCommunities((prev) => [...prev, created]);
      setShowCreateComm(false);
      setCommName("");
      setCommDesc("");
    } catch (err) {
      setCommError(err?.message || "Could not create community.");
    } finally {
      setCreatingComm(false);
    }
  };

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
      <div className="max-w-[760px] mx-auto space-y-3.5 md:space-y-6">
        {/* Mode Switch + Search Header */}
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex p-1 rounded-full border gap-1" style={{ backgroundColor: "var(--surface)", borderColor: "var(--border)" }}>
              <button
                type="button"
                onClick={() => setSearchParams({})}
                className="px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-colors"
                style={{
                  backgroundColor: activeTab === "explore" ? "var(--accent-color)" : "transparent",
                  color: activeTab === "explore" ? "var(--accent-fg)" : "var(--text-secondary)",
                }}
              >
                Explore
              </button>
              <button
                type="button"
                onClick={() => setSearchParams({ tab: "users" })}
                className="px-4 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                style={{
                  backgroundColor: activeTab === "users" ? "var(--accent-color)" : "transparent",
                  color: activeTab === "users" ? "var(--accent-fg)" : "var(--text-secondary)",
                }}
              >
                <User size={13} />
                <span>Search Users</span>
              </button>
              <button
                type="button"
                onClick={() => setSearchParams({ tab: "communities" })}
                className="px-4 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                style={{
                  backgroundColor: activeTab === "communities" ? "var(--accent-color)" : "transparent",
                  color: activeTab === "communities" ? "var(--accent-fg)" : "var(--text-secondary)",
                }}
              >
                <Users size={13} />
                <span>Communities ({communities.length})</span>
              </button>
            </div>
            {activeTab === "communities" && (
              <button
                type="button"
                onClick={() => setShowCreateComm(true)}
                className="cc-btn-accent px-3.5 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus size={14} />
                <span>New Community</span>
              </button>
            )}
          </div>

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

          {/* Category Filter Chips (single line on tablet/desktop) */}
          {activeTab === "explore" && (
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 py-1">
              {EXPLORE_CATEGORIES.map((cat) => {
                const active = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className="px-2.5 py-1.5 max-md:min-h-[36px] rounded-full text-[11px] sm:text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors"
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
          )}
        </div>

        {error && (
          <div className="p-3.5 rounded-2xl text-xs font-medium bg-rose-500/10 border border-rose-500/30 text-rose-500">
            {error}
          </div>
        )}

        {activeTab === "communities" && (
          <section className="space-y-3">
            {communities.length === 0 ? (
              <div
                className="cc-card p-6 rounded-2xl text-center space-y-3"
                style={{ color: "var(--text-secondary)" }}
              >
                <p className="text-sm">No communities yet.</p>
                <button
                  type="button"
                  onClick={() => setShowCreateComm(true)}
                  className="cc-btn-accent px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus size={14} />
                  <span>Create Community</span>
                </button>
              </div>
            ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {communities
                .filter((c) =>
                  !normQuery
                    ? true
                    : c.name.toLowerCase().includes(normQuery) ||
                      c.description.toLowerCase().includes(normQuery)
                )
                .map((c) => {
                  const isFiltered = selectedCommunityId === c.id;
                  return (
                    <div
                      key={c.id}
                      className="cc-card p-4 rounded-2xl flex flex-col justify-between gap-3"
                      style={{
                        borderColor: isFiltered ? "var(--brand-teal)" : undefined,
                      }}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="font-display font-bold text-sm">
                            {c.name}
                          </div>
                          <span
                            className="px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0"
                            style={{
                              backgroundColor: "var(--accent-soft)",
                              color: "var(--accent-ink)",
                            }}
                          >
                            {c.category}
                          </span>
                        </div>
                        {c.description && (
                          <p
                            className="text-xs leading-relaxed line-clamp-2"
                            style={{ color: "var(--text-secondary)" }}
                          >
                            {c.description}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span
                          className="text-[11px] font-medium"
                          style={{ color: "var(--text-muted)" }}
                        >
                          {c.members_count} {c.members_count === 1 ? "member" : "members"}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setSearchParams(
                                isFiltered
                                  ? { tab: "communities" }
                                  : { tab: "communities", community: String(c.id) }
                              )
                            }
                            className="px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border cursor-pointer"
                            style={{
                              backgroundColor: isFiltered
                                ? "var(--brand-teal)"
                                : "var(--surface-elevated)",
                              borderColor: isFiltered
                                ? "var(--brand-teal)"
                                : "var(--border)",
                              color: isFiltered ? "#FFFFFF" : "var(--text-primary)",
                            }}
                          >
                            {isFiltered ? "All Posts" : "View Posts"}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleJoinCommunity(c.id)}
                            className="px-3 py-1.5 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            style={{
                              backgroundColor: c.joined_by_me
                                ? "var(--surface-elevated)"
                                : "var(--accent-color)",
                              color: c.joined_by_me
                                ? "var(--text-primary)"
                                : "var(--accent-fg)",
                              border: c.joined_by_me
                                ? "1px solid var(--border)"
                                : "none",
                            }}
                          >
                            {c.joined_by_me && <Check size={12} />}
                            <span>{c.joined_by_me ? "Joined" : "Join"}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
            </div>
            )}
          </section>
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
                  {normQuery
                    ? "No matching student profiles found."
                    : "Enter a student's name or @username above to search."}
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
                          <Avatar name={s.full_name} src={s.avatar_url} size="md" highlight={exact} />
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
                                className="cc-btn-accent px-3.5 py-1.5 max-md:min-h-[38px] rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                              >
                                <MessageCircle size={13} />
                                Chat
                              </button>
                              <Link
                                to={`/profile/${s.username}`}
                                className="px-3 py-1.5 max-md:min-h-[38px] flex items-center justify-center rounded-full border text-xs font-semibold transition-colors"
                                style={{
                                  backgroundColor: "var(--surface-elevated)",
                                  borderColor: "var(--border)",
                                  color: "var(--text-primary)",
                                }}
                                title="View profile"
                                aria-label={`View ${s.full_name}'s profile`}
                              >
                                <span className="md:hidden">View</span>
                                <ArrowRight size={14} className="hidden md:inline" />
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
            {activeTab !== "users" && posts.length > 0 && (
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

      {showCreateComm && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateCommunity}
            className="cc-card cc-no-pop w-full max-w-md p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-base">Create Community</h2>
              <button
                type="button"
                onClick={() => setShowCreateComm(false)}
                className="p-1.5 rounded-lg cursor-pointer"
                style={{ color: "var(--text-secondary)" }}
              >
                <X size={16} />
              </button>
            </div>
            <div className="space-y-3">
              <input
                type="text"
                value={commName}
                onChange={(e) => setCommName(e.target.value)}
                required
                minLength={2}
                placeholder="Community name"
                className="cc-input w-full px-3 py-2 text-sm rounded-xl"
              />
              <select
                value={commCat}
                onChange={(e) => setCommCat(e.target.value)}
                className="cc-input w-full px-3 py-2 text-xs rounded-xl"
              >
                <option value="Club">Club</option>
                <option value="Department">Department</option>
                <option value="Academic">Academic</option>
                <option value="Sports">Sports</option>
              </select>
              <textarea
                rows={3}
                value={commDesc}
                onChange={(e) => setCommDesc(e.target.value)}
                placeholder="What is this community about?"
                className="cc-input w-full px-3 py-2 text-sm rounded-xl resize-none"
              />
            </div>
            {commError && (
              <div className="text-xs text-rose-500">{commError}</div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreateComm(false)}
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
                disabled={creatingComm}
                className="cc-btn-accent px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {creatingComm ? "Creating..." : "Create"}
              </button>
            </div>
          </form>
        </div>
      )}
    </Layout>
  );
}
