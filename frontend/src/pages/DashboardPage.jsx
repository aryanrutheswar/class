import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import gsap from "gsap";
import { Award, Image as ImageIcon, Plus, Search, Sparkles, Video } from "lucide-react";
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
      <div className="max-w-[700px] mx-auto space-y-4 md:space-y-5">
        {/* Post Composer Card (Reference Image) */}
        <section className="cc-card cc-no-pop p-3.5 sm:p-4 rounded-2xl space-y-3">
          <div className="flex items-center gap-3">
            <Avatar name={user?.full_name || "You"} src={user?.avatar_url} size="md" highlight />
            <button
              type="button"
              onClick={() => setShowModal(true)}
              className="flex-1 text-left px-4 py-2.5 rounded-full text-xs sm:text-sm border cursor-pointer transition-colors hover:bg-[#E1F0F2]"
              style={{
                backgroundColor: "var(--surface-elevated)",
                borderColor: "var(--border)",
                color: "var(--text-secondary)",
              }}
            >
              What&apos;s on your mind, {(user?.full_name || "Student").split(" ")[0]}?
            </button>
          </div>
          <div
            className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <div className="flex items-center gap-1 sm:gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setShowModal(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold hover:bg-[#F4FAFB] cursor-pointer"
                style={{ color: "var(--text-primary)" }}
              >
                <ImageIcon size={15} style={{ color: "var(--brand-teal)" }} />
                <span>Photo</span>
              </button>
              <button
                type="button"
                onClick={() => setShowModal(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold hover:bg-[#F4FAFB] cursor-pointer"
                style={{ color: "var(--text-primary)" }}
              >
                <Video size={15} style={{ color: "var(--brand-teal)" }} />
                <span>Video</span>
              </button>
              <button
                type="button"
                onClick={() => setShowModal(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold hover:bg-[#F4FAFB] cursor-pointer"
                style={{ color: "var(--text-primary)" }}
              >
                <Award size={15} style={{ color: "var(--accent-color)" }} />
                <span>Achievement</span>
              </button>
              <button
                type="button"
                onClick={() => setShowStoryModal(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold hover:bg-[#F4FAFB] cursor-pointer"
                style={{ color: "var(--text-primary)" }}
              >
                <Plus size={15} style={{ color: "var(--brand-teal)" }} />
                <span>Story</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => setShowModal(true)}
              className="cc-btn-accent px-4 py-1.5 rounded-xl text-xs font-bold cursor-pointer"
            >
              Post
            </button>
          </div>
        </section>

        {/* Stories Cards Strip (Reference Image) */}
        <section className="space-y-2">
          <div
            data-lenis-prevent
            className="flex items-stretch gap-3 overflow-x-auto no-scrollbar py-1"
          >
            {/* Create Story Teal Card */}
            <button
              type="button"
              onClick={() => setShowStoryModal(true)}
              className="w-24 sm:w-28 h-32 rounded-2xl shrink-0 flex flex-col items-center justify-center gap-2 text-white shadow-sm cursor-pointer transition-transform hover:-translate-y-0.5"
              style={{
                background: "linear-gradient(160deg, var(--brand-teal), var(--brand-teal-deep))",
              }}
            >
              <span className="w-9 h-9 rounded-full bg-white flex items-center justify-center shadow-xs">
                <Plus size={18} strokeWidth={2.5} style={{ color: "var(--brand-teal)" }} />
              </span>
              <span className="text-xs font-bold leading-tight text-center px-2">
                Create<br />Story
              </span>
            </button>

            {/* Your Active Story Card (if any) */}
            {(() => {
              const myGroupIdx = storyGroups.findIndex(
                (g) => g.author?.id === user?.id
              );
              if (myGroupIdx === -1) return null;
              return (
                <button
                  type="button"
                  onClick={() => setViewerGroupIndex(myGroupIdx)}
                  className="w-24 sm:w-28 h-32 rounded-2xl shrink-0 p-2.5 flex flex-col items-center justify-between bg-white border shadow-sm cursor-pointer transition-transform hover:-translate-y-0.5"
                  style={{
                    borderColor: "var(--accent-color)",
                    background: "linear-gradient(180deg, #EAF5F6 0%, #FFFFFF 100%)",
                  }}
                >
                  <div className="p-0.5 rounded-full" style={{ border: "2.5px solid var(--accent-color)" }}>
                    <Avatar name={user?.full_name || "You"} src={user?.avatar_url} size="md" highlight />
                  </div>
                  <span className="text-[11px] font-bold truncate w-full text-center">
                    Your Story
                  </span>
                </button>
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
                  className="w-24 sm:w-28 h-32 rounded-2xl shrink-0 p-2.5 flex flex-col items-center justify-between bg-white border shadow-sm cursor-pointer transition-transform hover:-translate-y-0.5"
                  style={{
                    borderColor: "var(--border)",
                    background: "linear-gradient(180deg, #E1F0F2 0%, #0B566F 100%)",
                  }}
                >
                  <div className="p-0.5 rounded-full bg-white/90" style={{ border: "2.5px solid var(--accent-color)" }}>
                    <Avatar
                      name={grp.author.full_name}
                      src={grp.author.avatar_url}
                      size="md"
                    />
                  </div>
                  <span className="text-[11px] font-bold truncate w-full text-center text-white drop-shadow-xs">
                    {grp.author.full_name.split(" ")[0]}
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
                  className="w-24 sm:w-28 h-32 rounded-2xl shrink-0 p-2.5 flex flex-col items-center justify-between bg-white border shadow-sm transition-transform hover:-translate-y-0.5"
                  style={{ borderColor: "var(--border)" }}
                >
                  <div className="p-0.5 rounded-full" style={{ border: "2px solid var(--border)" }}>
                    <Avatar
                      name={peer.full_name}
                      src={peer.avatar_url}
                      size="md"
                    />
                  </div>
                  <span
                    className="text-[11px] font-semibold truncate w-full text-center"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {peer.full_name.split(" ")[0]}
                  </span>
                </Link>
              ))}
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
