import React, { useEffect, useState } from "react";
import { Bell, CheckCheck } from "lucide-react";
import Avatar from "../components/Avatar";
import Layout from "../components/Layout";
import { apiFetch } from "../utils/api";

export default function NotificationsPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const data = await apiFetch("/api/notifications");
      setItems(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const markRead = async (id) => {
    await apiFetch(`/api/notifications/${id}/read`, { method: "POST" });
    setItems((prev) =>
      prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
    );
  };

  const markAllRead = async () => {
    await apiFetch("/api/notifications/read-all", { method: "POST" });
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
  };

  return (
    <Layout>
      <div className="max-w-[630px] mx-auto space-y-6">
        <div className="cc-card p-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center"
              style={{
                backgroundColor: "var(--accent-soft)",
                color: "var(--accent-ink)",
              }}
            >
              <Bell size={19} />
            </div>
            <div>
              <h1 className="font-display font-bold text-xl">Notifications</h1>
              <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                Activity across your posts, followers, and messages
              </p>
            </div>
          </div>

          {items.some((n) => !n.is_read) && (
            <button
              type="button"
              onClick={markAllRead}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer border"
              style={{
                backgroundColor: "var(--accent-soft)",
                color: "var(--accent-ink)",
                borderColor: "var(--accent-border)",
              }}
            >
              <CheckCheck size={14} />
              Mark all read
            </button>
          )}
        </div>

        {loading ? (
          <div className="cc-card p-8 text-center text-sm" style={{ color: "var(--text-secondary)" }}>
            Loading notifications...
          </div>
        ) : items.length === 0 ? (
          <div className="cc-card p-10 text-center text-sm" style={{ color: "var(--text-secondary)" }}>
            You&apos;re all caught up!
          </div>
        ) : (
          <div className="cc-card divide-y" style={{ borderColor: "var(--border)" }}>
            {items.map((n) => (
              <div
                key={n.id}
                onClick={() => !n.is_read && markRead(n.id)}
                className="p-4 flex items-center justify-between gap-3 cursor-pointer transition-colors"
                style={{
                  backgroundColor: n.is_read
                    ? "transparent"
                    : "var(--accent-soft)",
                  borderColor: "var(--border)",
                }}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar name={n.actor.full_name} size="sm" highlight={!n.is_read} />
                  <div className="min-w-0">
                    <p className="text-sm">{n.message}</p>
                    <p className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
                      {new Date(n.created_at + "Z").toLocaleString()}
                    </p>
                  </div>
                </div>
                {!n.is_read && (
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: "var(--accent-color)" }}
                  />
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </Layout>
  );
}
