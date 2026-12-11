import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Ban,
  ChevronRight,
  Palette,
  Settings as SettingsIcon,
  Shield,
  User,
} from "lucide-react";
import Avatar from "../components/Avatar";
import Layout from "../components/Layout";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { apiFetch } from "../utils/api";

export default function SettingsPage() {
  const { user, logout } = useAuth();
  const { preferences } = useTheme();
  const navigate = useNavigate();
  const [blockedUsers, setBlockedUsers] = useState([]);

  useEffect(() => {
    apiFetch("/api/users/blocked")
      .then((list) => setBlockedUsers(Array.isArray(list) ? list : []))
      .catch(() => {});
  }, []);

  const handleUnblock = async (targetId) => {
    const res = await apiFetch(`/api/users/${targetId}/block`, {
      method: "POST",
    });
    if (!res.blocked) {
      setBlockedUsers((prev) => prev.filter((u) => u.id !== targetId));
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  return (
    <Layout showRightSidebar={false}>
      <div className="max-w-2xl mx-auto space-y-3.5 md:space-y-5">
        <div className="cc-card p-4 md:p-5 rounded-2xl flex items-center gap-3">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
            style={{
              backgroundColor: "var(--accent-soft)",
              color: "var(--accent-ink)",
            }}
          >
            <SettingsIcon size={19} />
          </div>
          <div>
            <h1 className="font-display font-bold text-lg md:text-xl">Settings</h1>
            <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
              Manage your Apollo University account, appearance, and privacy
            </p>
          </div>
        </div>

        {/* Account Summary */}
        {user && (
          <Link
            to={`/profile/${user.username}`}
            className="cc-card p-4 rounded-2xl flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 min-w-0">
              <Avatar name={user.full_name} src={user.avatar_url} size="md" highlight />
              <div className="min-w-0">
                <div className="text-sm font-bold truncate">{user.full_name}</div>
                <div className="text-xs truncate" style={{ color: "var(--text-secondary)" }}>
                  @{user.username} • {user.email}
                </div>
              </div>
            </div>
            <ChevronRight size={17} style={{ color: "var(--text-muted)" }} />
          </Link>
        )}

        {/* Settings List */}
        <div className="cc-card rounded-2xl overflow-hidden divide-y" style={{ borderColor: "var(--border)" }}>
          <Link
            to={user ? `/profile/${user.username}` : "/"}
            className="p-4 min-h-[56px] flex items-center justify-between gap-3 transition-colors"
            style={{ borderColor: "var(--border)" }}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: "var(--accent-soft)",
                  color: "var(--accent-ink)",
                }}
              >
                <User size={17} />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold">Account Settings</div>
                <div className="text-xs truncate" style={{ color: "var(--text-secondary)" }}>
                  Edit name, bio, major, university, and graduation year
                </div>
              </div>
            </div>
            <ChevronRight size={17} style={{ color: "var(--text-muted)" }} />
          </Link>

          <Link
            to="/settings/appearance"
            className="p-4 min-h-[56px] flex items-center justify-between gap-3 transition-colors"
            style={{ borderColor: "var(--border)" }}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: "var(--accent-soft)",
                  color: "var(--accent-ink)",
                }}
              >
                <Palette size={17} />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold">Appearance</div>
                <div className="text-xs truncate" style={{ color: "var(--text-secondary)" }}>
                  Accent {preferences.accent_color} • Mode {preferences.theme_mode}
                </div>
              </div>
            </div>
            <ChevronRight size={17} style={{ color: "var(--text-muted)" }} />
          </Link>

          <div
            className="p-4 min-h-[56px] flex items-center justify-between gap-3"
            style={{ borderColor: "var(--border)" }}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: "var(--accent-soft)",
                  color: "var(--accent-ink)",
                }}
              >
                <Shield size={17} />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold">Privacy & Security</div>
                <div className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  Private chat media is restricted to conversation members via signed JWT auth.
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Blocked Accounts */}
        <div className="cc-card p-4 rounded-2xl space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Ban size={16} className="text-rose-500" />
            <span>Blocked Accounts ({blockedUsers.length})</span>
          </div>
          {blockedUsers.length === 0 ? (
            <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
              You haven&apos;t blocked anyone.
            </p>
          ) : (
            <div className="divide-y" style={{ borderColor: "var(--border)" }}>
              {blockedUsers.map((b) => (
                <div
                  key={b.id}
                  className="py-2.5 flex items-center justify-between gap-3"
                  style={{ borderColor: "var(--border)" }}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar name={b.full_name} src={b.avatar_url} size="sm" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{b.full_name}</div>
                      <div className="text-[11px] truncate" style={{ color: "var(--text-secondary)" }}>
                        @{b.username}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleUnblock(b.id)}
                    className="px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer shrink-0"
                    style={{
                      backgroundColor: "var(--surface-elevated)",
                      borderColor: "var(--border)",
                      color: "var(--text-primary)",
                    }}
                  >
                    Unblock
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Logout Card */}
        <button
          type="button"
          onClick={handleLogout}
          className="cc-card w-full p-4 min-h-[52px] rounded-2xl flex items-center justify-center gap-3 font-semibold text-sm cursor-pointer transition-transform active:scale-[0.99]"
          style={{ color: "var(--text-primary)" }}
        >
          <img
            src="/logout-icon.png"
            alt="Logout"
            className="w-7 h-7 rounded-full object-cover shrink-0"
          />
          <span>Log out of ClassConnect</span>
        </button>
      </div>
    </Layout>
  );
}
