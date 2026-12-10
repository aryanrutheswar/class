import React, { useEffect, useState } from "react";
import { Award, Bookmark, Sparkles } from "lucide-react";
import CreatePostModal from "../components/CreatePostModal";
import Layout from "../components/Layout";
import PostCard from "../components/PostCard";
import { apiFetch } from "../utils/api";

const SAVED_CATEGORIES = [
  "All",
  "Academics",
  "Research",
  "Hackathons",
  "Sports",
  "Arts",
];

function matchesSavedCategory(postCategory, selected) {
  if (selected === "All") return true;
  const c = (postCategory || "").toLowerCase();
  if (selected === "Academics") {
    return ["achievement", "academics", "certification", "milestone"].includes(c);
  }
  if (selected === "Research") {
    return ["research", "project"].includes(c);
  }
  if (selected === "Hackathons") {
    return ["hackathon", "hackathons"].includes(c);
  }
  if (selected === "Sports") {
    return ["sports", "sport"].includes(c);
  }
  if (selected === "Arts") {
    return ["arts", "art"].includes(c);
  }
  return c === selected.toLowerCase();
}

export default function BookmarksPage() {
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState("All");
  const [showCreate, setShowCreate] = useState(false);

  useEffect(() => {
    apiFetch("/api/posts?tab=bookmarks")
      .then(setPosts)
      .finally(() => setLoading(false));
  }, []);

  const filteredPosts = posts.filter((p) =>
    matchesSavedCategory(p.category, category)
  );

  return (
    <Layout onCreateClick={() => setShowCreate(true)}>
      <div className="max-w-[630px] mx-auto space-y-3.5 md:space-y-6">
        <div className="cc-card p-4 md:p-5 rounded-2xl flex items-center gap-3">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
            style={{
              backgroundColor: "var(--accent-soft)",
              color: "var(--accent-ink)",
            }}
          >
            <Bookmark size={19} />
          </div>
          <div>
            <h1 className="font-display font-bold text-lg md:text-xl">
              Saved Achievements
            </h1>
            <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
              Posts and accolades you bookmarked for inspiration and reference
            </p>
          </div>
        </div>

        {/* Category Filter Pills */}
        <div
          data-lenis-prevent
          className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5"
        >
          {SAVED_CATEGORIES.map((cat) => {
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

        {loading ? (
          <div
            className="cc-card p-4 md:p-8 rounded-2xl text-center text-sm"
            style={{ color: "var(--text-secondary)" }}
          >
            Loading bookmarks...
          </div>
        ) : filteredPosts.length === 0 ? (
          <div className="cc-card p-6 md:p-10 rounded-2xl text-center space-y-2.5">
            <div
              className="w-11 h-11 rounded-2xl mx-auto flex items-center justify-center"
              style={{
                backgroundColor: "var(--accent-soft)",
                color: "var(--accent-ink)",
              }}
            >
              <Bookmark size={20} />
            </div>
            <p className="font-display font-semibold text-sm">
              {posts.length === 0
                ? "You haven't saved any achievements yet."
                : `No saved posts in ${category}.`}
            </p>
            {posts.length > 0 && category !== "All" && (
              <button
                type="button"
                onClick={() => setCategory("All")}
                className="cc-btn-accent cc-pill-btn px-4 py-1.5 min-h-[38px] text-xs font-semibold cursor-pointer"
              >
                Show all saved
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-3.5 md:space-y-4">
            {filteredPosts.map((post) => (
              <PostCard
                key={post.id}
                post={post}
                onUpdated={(updated) =>
                  setPosts((prev) =>
                    updated.bookmarked_by_me
                      ? prev.map((p) => (p.id === updated.id ? updated : p))
                      : prev.filter((p) => p.id !== updated.id)
                  )
                }
                onDeleted={(id) =>
                  setPosts((prev) => prev.filter((p) => p.id !== id))
                }
              />
            ))}
          </div>
        )}

        {/* Bottom Share CTA Banner */}
        <div
          className="cc-card cc-no-pop p-4 md:p-5 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          style={{
            backgroundColor: "var(--accent-soft)",
            borderColor: "var(--accent-border)",
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{
                backgroundColor: "var(--surface)",
                color: "var(--accent-ink)",
              }}
            >
              <Sparkles size={17} />
            </div>
            <div className="min-w-0">
              <div className="font-display font-bold text-sm">
                Have an achievement to share?
              </div>
              <div className="text-xs" style={{ color: "var(--text-secondary)" }}>
                Celebrate a hackathon win, paper, or milestone with Apollo peers.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="cc-btn-accent cc-pill-btn px-4 py-2 min-h-[40px] text-xs font-semibold cursor-pointer shrink-0"
          >
            Post Your Achievement
          </button>
        </div>
      </div>

      <CreatePostModal
        open={showCreate}
        onClose={() => setShowCreate(false)}
        onCreated={() => setShowCreate(false)}
      />
    </Layout>
  );
}
