import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import gsap from "gsap";
import { Plus, Search, Sparkles } from "lucide-react";
import Avatar from "../components/Avatar";
import CreatePostModal from "../components/CreatePostModal";
import CreateStoryModal from "../components/CreateStoryModal";
import Layout from "../components/Layout";
import PostCard from "../components/PostCard";
import StoryViewerModal from "../components/StoryViewerModal";
import { useAuth } from "../context/AuthContext";
import { apiFetch } from "../utils/api";
import { prefersReducedMotion } from "../utils/theme";

export default function DashboardPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [posts, setPosts] = useState([]);
  const [peers, setPeers] = useState([]);
  const [storyGroups, setStoryGroups] = useState([]);
  const [showStoryModal, setShowStoryModal] = useState(false);
  const [viewerGroupIndex, setViewerGroupIndex] = useState(null);
  const [tab, setTab] = useState("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(() => searchParams.get("compose") === "1");
  const feedRef = useRef(null);

  useEffect(() => {
    if (searchParams.get("compose") === "1") {
      setShowModal(true);
    }
  }, [searchParams]);

  const closeModal = () => {
    setShowModal(false);
    if (searchParams.get("compose")) {
      searchParams.delete("compose");
      setSearchParams(searchParams, { replace: true });
    }
  };

  const loadStories = useCallback(async () => {
    try {
      const list = await apiFetch("/api/stories");
      if (Array.isArray(list)) setStoryGroups(list);
    } catch {
      // Ignore transient story fetch errors
    }
  }, []);

  useEffect(() => {
    const loadConnections = () => {
      apiFetch("/api/users/connections")
        .then((list) => {
          if (Array.isArray(list)) {
            setPeers(list.filter((u) => u.id !== user?.id).slice(0, 10));
          }
        })
        .catch(() => {});
    };
    loadConnections();
    loadStories();

    const handleFollowChanged = () => {
      loadConnections();
      loadStories();
    };
    window.addEventListener("cc:follow-changed", handleFollowChanged);
    return () => {
      window.removeEventListener("cc:follow-changed", handleFollowChanged);
    };
  }, [user?.id, loadStories]);

  const fetchPosts = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ tab });
      if (search.trim()) params.set("q", search.trim());
      const data = await apiFetch(`/api/posts?${params.toString()}`);
      setPosts(data);
    } finally {
      setLoading(false);
    }
  }, [tab, search]);

  useEffect(() => {
    const timer = setTimeout(fetchPosts, 150);
    return () => clearTimeout(timer);
  }, [fetchPosts]);

  useEffect(() => {
    if (loading || posts.length === 0 || prefersReducedMotion() || !feedRef.current) {
      return;
    }
    const ctx = gsap.context(() => {
      gsap.fromTo(
        ".cc-feed-item",
        { y: 20, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.5, stagger: 0.06, ease: "power3.out" }
      );
    }, feedRef);
    return () => ctx.revert();
  }, [loading, posts.length]);

  return (
    <Layout onCreateClick={() => setShowModal(true)}>
      <div className="max-w-[630px] mx-auto space-y-4 md:space-y-6">
        {/* Campus Circle Ring Strip (Reference Phone 1) */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between px-0.5">
            <h2 className="font-display font-bold text-sm md:text-base">Campus Circle</h2>
            <Link
              to="/explore"
              className="hidden md:inline text-xs font-semibold hover:underline"
              style={{ color: "var(--accent-ink)" }}
            >
              View all
            </Link>
          </div>

          <div
            data-lenis-prevent
            className="md:cc-card cc-no-pop md:p-3.5 md:rounded-2xl flex items-center gap-3.5 md:gap-4 overflow-x-auto no-scrollbar py-1"
          >
            {/* Your Story ring */}
            {(() => {
              const myGroupIdx = storyGroups.findIndex(
                (g) => g.author?.id === user?.id
              );
              const hasOwnStory = myGroupIdx !== -1;
              return (
                <div className="flex flex-col items-center gap-1.5 shrink-0 relative">
                  <button
                    type="button"
                    onClick={() =>
                      hasOwnStory
                        ? setViewerGroupIndex(myGroupIdx)
                        : setShowStoryModal(true)
                    }
                    className="relative p-0.5 rounded-full cursor-pointer group"
                    style={{
                      border: hasOwnStory
                        ? "2px solid var(--accent-color)"
                        : "2px dashed var(--accent-color)",
                    }}
                    aria-label={hasOwnStory ? "View your story" : "Add to your story"}
                  >
                    <Avatar
                      name={user?.full_name || "You"}
                      src={user?.avatar_url}
                      size="md"
                    />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowStoryModal(true);
                    }}
                    aria-label="Create story"
                    title="Add to your story"
                    className="absolute bottom-5 -right-0.5 w-5 h-5 rounded-full flex items-center justify-center border-2 cursor-pointer"
                    style={{
                      backgroundColor: "var(--accent-color)",
                      color: "var(--accent-fg)",
                      borderColor: "var(--surface)",
                    }}
                  >
                    <Plus size={11} strokeWidth={3} />
                  </button>
                  <span className="text-[11px] font-medium max-w-[64px] truncate">
                    Your Story
                  </span>
                </div>
              );
            })()}

            {/* Active Story Groups from Peers */}
            {storyGroups
              .map((grp, idx) => ({ grp, idx }))
              .filter(({ grp }) => grp.author?.id !== user?.id)
              .map(({ grp, idx }) => (
                <button
                  key={`story-${grp.author.id}`}
                  type="button"
                  onClick={() => setViewerGroupIndex(idx)}
                  className="flex flex-col items-center gap-1.5 shrink-0 cursor-pointer group"
                >
                  <div
                    className="p-0.5 rounded-full transition-transform group-hover:scale-105"
                    style={{ border: "2px solid var(--accent-color)" }}
                  >
                    <Avatar
                      name={grp.author.full_name}
                      src={grp.author.avatar_url}
                      size="md"
                    />
                  </div>
                  <span
                    className="text-[11px] font-medium max-w-[64px] truncate"
                    style={{ color: "var(--text-primary)" }}
                  >
                    @{grp.author.username}
                  </span>
                </button>
              ))}

            {/* Connected Peers without Active Stories */}
            {peers
              .filter(
                (peer) => !storyGroups.some((g) => g.author?.id === peer.id)
              )
              .map((peer) => (
                <Link
                  key={peer.id}
                  to={`/profile/${peer.username}`}
                  className="flex flex-col items-center gap-1.5 shrink-0 group"
                >
                  <div
                    className="p-0.5 rounded-full transition-transform group-hover:scale-105"
                    style={{ border: "1px solid var(--border)" }}
                  >
                    <Avatar
                      name={peer.full_name}
                      src={peer.avatar_url}
                      size="md"
                    />
                  </div>
                  <span
                    className="text-[11px] max-w-[64px] truncate"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {peer.full_name.split(" ")[0]}
                  </span>
                </Link>
              ))}

            <Link
              to="/explore"
              className="md:hidden flex flex-col items-center justify-center gap-1.5 shrink-0"
            >
              <div
                className="w-11 h-11 rounded-full border flex items-center justify-center text-[11px] font-semibold"
                style={{
                  borderColor: "var(--border)",
                  backgroundColor: "var(--surface-elevated)",
                  color: "var(--text-secondary)",
                }}
              >
                All
              </div>
              <span
                className="text-[11px]"
                style={{ color: "var(--text-secondary)" }}
              >
                View all
              </span>
            </Link>
          </div>
        </section>

        {/* Feed Heading + Tabs + Filter */}
        <div className="space-y-2.5 md:space-y-0 md:flex md:flex-row md:gap-3 md:items-center md:justify-between">
          <div className="flex items-center justify-between md:justify-start gap-3">
            <h1 className="font-display font-bold text-base md:text-lg">Feed</h1>
            <div
              className="inline-flex p-0.5 md:p-1 rounded-full border"
              style={{
                backgroundColor: "var(--surface)",
                borderColor: "var(--border)",
              }}
            >
              {[
                { id: "all", label: "All Campus" },
                { id: "following", label: "Following" },
              ].map((item) => {
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className="px-3 md:px-3.5 py-1 rounded-full text-xs font-semibold cursor-pointer transition-colors"
                    style={{
                      backgroundColor: active
                        ? "var(--accent-color)"
                        : "transparent",
                      color: active ? "var(--accent-fg)" : "var(--text-secondary)",
                    }}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="relative w-full md:flex-1 md:max-w-[220px]">
            <Search
              size={14}
              className="absolute left-3.5 top-1/2 -translate-y-1/2"
              style={{ color: "var(--text-muted)" }}
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter feed..."
              className="cc-input w-full pl-9 pr-3.5 py-2 text-xs rounded-full"
            />
          </div>
        </div>

        {/* Feed Stream */}
        {loading ? (
          <div
            className="cc-card p-4 md:p-8 rounded-2xl text-center text-sm"
            style={{ color: "var(--text-secondary)" }}
          >
            Loading campus feed...
          </div>
        ) : posts.length === 0 ? (
          <div className="cc-card p-4 md:p-10 rounded-2xl text-center space-y-3">
            <div
              className="w-11 h-11 rounded-2xl mx-auto flex items-center justify-center"
              style={{
                backgroundColor: "var(--accent-soft)",
                color: "var(--accent-ink)",
              }}
            >
              <Sparkles size={20} />
            </div>
            <p className="font-display font-semibold text-base">
              No achievements posted yet
            </p>
            <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
              Share your first project, certification, or campus milestone!
            </p>
            <button
              type="button"
              onClick={() => setShowModal(true)}
              className="cc-btn-accent cc-pill-btn px-5 py-2 max-md:min-h-[40px] text-xs font-semibold cursor-pointer"
            >
              Create a post
            </button>
          </div>
        ) : (
          <div ref={feedRef} className="space-y-3.5 md:space-y-5">
            {posts.map((post) => (
              <div key={post.id} className="cc-feed-item">
                <PostCard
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
              </div>
            ))}
          </div>
        )}
      </div>

      <CreatePostModal
        open={showModal}
        onClose={closeModal}
        onCreated={(created) => {
          setPosts((prev) => [created, ...prev]);
          loadStories();
        }}
      />

      <CreateStoryModal
        open={showStoryModal}
        onClose={() => setShowStoryModal(false)}
        onCreated={() => loadStories()}
      />

      {viewerGroupIndex !== null && storyGroups.length > 0 && (
        <StoryViewerModal
          groups={storyGroups}
          initialGroupIndex={viewerGroupIndex}
          onClose={() => setViewerGroupIndex(null)}
          onDeleted={() => loadStories()}
        />
      )}
    </Layout>
  );
}
