import React, { useEffect, useState } from "react";
import { Bookmark } from "lucide-react";
import Layout from "../components/Layout";
import PostCard from "../components/PostCard";
import { apiFetch } from "../utils/api";

export default function BookmarksPage() {
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch("/api/posts?tab=bookmarks")
      .then(setPosts)
      .finally(() => setLoading(false));
  }, []);

  return (
    <Layout>
      <div className="max-w-[630px] mx-auto space-y-3.5 md:space-y-6">
        <div className="cc-card p-4 md:p-5 rounded-2xl flex items-center gap-3">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center"
            style={{
              backgroundColor: "var(--accent-soft)",
              color: "var(--accent-ink)",
            }}
          >
            <Bookmark size={19} />
          </div>
          <div>
            <h1 className="font-display font-bold text-xl">Saved Achievements</h1>
            <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
              Posts you bookmarked for inspiration and reference
            </p>
          </div>
        </div>

        {loading ? (
          <div className="cc-card p-4 md:p-8 rounded-2xl text-center text-sm" style={{ color: "var(--text-secondary)" }}>
            Loading bookmarks...
          </div>
        ) : posts.length === 0 ? (
          <div className="cc-card p-4 md:p-10 rounded-2xl text-center text-sm" style={{ color: "var(--text-secondary)" }}>
            You haven&apos;t saved any achievements yet.
          </div>
        ) : (
          <div className="space-y-3.5 md:space-y-4">
            {posts.map((post) => (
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
      </div>
    </Layout>
  );
}
