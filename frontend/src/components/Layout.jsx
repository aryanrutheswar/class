import React, { useEffect, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  Bell,
  Bookmark,
  Home,
  MessageCircle,
  Plus,
  Search,
  Settings,
  User,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { apiFetch, getStoredToken } from "../utils/api";
import {
  notifyDeviceNewMessage,
  requestDeviceNotificationPermission,
} from "../utils/deviceNotifications";
import ApolloLogo from "./ApolloLogo";
import Avatar from "./Avatar";
import RightSidebar from "./RightSidebar";
import StudentSearchBar from "./StudentSearchBar";

export default function Layout({
  children,
  showRightSidebar = true,
  onCreateClick,
  hideMobileChrome = false,
}) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const isFeedPage = location.pathname === "/";
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadMsgCount, setUnreadMsgCount] = useState(0);
  const [myStats, setMyStats] = useState({
    posts_count: 0,
    followers_count: 0,
    following_count: 0,
  });

  useEffect(() => {
    let active = true;
    const loadUnread = async () => {
      try {
        const notifs = await apiFetch("/api/notifications");
        if (active && Array.isArray(notifs)) {
          const unread = notifs.filter((n) => !n.is_read && n.type !== "message");
          setUnreadCount(unread.length);
        }
      } catch {
        // Ignore transient fetch errors
      }
    };
    loadUnread();
    const timer = setInterval(loadUnread, 25000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (!user?.username) return;
    let active = true;
    apiFetch(`/api/users/${encodeURIComponent(user.username)}`)
      .then((prof) => {
        if (active && prof) {
          setMyStats({
            posts_count: prof.posts_count ?? 0,
            followers_count: prof.followers_count ?? 0,
            following_count: prof.following_count ?? 0,
          });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user?.username]);

  useEffect(() => {
    const handleFollowChanged = (event) => {
      const detail = event?.detail;
      if (!detail || typeof detail.myFollowingCount !== "number") return;
      setMyStats((prev) => ({
        ...prev,
        following_count: detail.myFollowingCount,
      }));
    };
    window.addEventListener("cc:follow-changed", handleFollowChanged);
    return () => {
      window.removeEventListener("cc:follow-changed", handleFollowChanged);
    };
  }, []);

  // Request browser/device notification permission on first user gesture
  useEffect(() => {
    if (!user?.id) return;
    const onFirstGesture = () => {
      requestDeviceNotificationPermission();
    };
    window.addEventListener("pointerdown", onFirstGesture, { once: true, passive: true });
    return () => {
      window.removeEventListener("pointerdown", onFirstGesture);
    };
  }, [user?.id]);

  // Listen for incoming chat messages while outside /messages and notify to device
  useEffect(() => {
    if (location.pathname === "/messages") {
      setUnreadMsgCount(0);
      return;
    }
    const token = getStoredToken();
    if (!token || !user?.id) return;

    let disposed = false;
    let ws = null;
    let reconnectTimer = null;
    let heartbeatTimer = null;

    const connect = () => {
      if (disposed) return;
      const protocol = window.location.protocol === "https:" ? "wss" : "ws";
      const envWsBase = (import.meta.env.VITE_WS_BASE_URL || "").trim().replace(/\/$/, "");
      const wsBase = envWsBase
        ? envWsBase.replace(/^https:/i, "wss:").replace(/^http:/i, "ws:")
        : `${protocol}://${window.location.host}`;
      ws = new WebSocket(`${wsBase}/ws/chat?token=${encodeURIComponent(token)}`);

      ws.onopen = () => {
        clearInterval(heartbeatTimer);
        heartbeatTimer = setInterval(() => {
          if (ws?.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ event: "ping" }));
          }
        }, 25000);
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.event === "new_message" && data.message) {
            const msg = data.message;
            if (msg.sender_id !== user.id) {
              setUnreadMsgCount((c) => c + 1);
              notifyDeviceNewMessage(msg, {
                onClick: () => navigate(`/messages?conv=${msg.conversation_id}`),
              });
            }
          }
        } catch {
          // Ignore malformed packets
        }
      };

      ws.onclose = () => {
        clearInterval(heartbeatTimer);
        if (!disposed) {
          reconnectTimer = setTimeout(connect, 5000);
        }
      };
    };

    connect();
    return () => {
      disposed = true;
      clearTimeout(reconnectTimer);
      clearInterval(heartbeatTimer);
      if (ws) ws.close();
    };
  }, [location.pathname, user?.id, navigate]);

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  const handleCreate = () => {
    if (onCreateClick) {
      onCreateClick();
    } else {
      navigate("/?compose=1");
    }
  };

  const navItems = [
    { to: "/", label: "Feed", icon: Home, end: true },
    { to: "/explore", label: "Search", icon: Search },
    { to: "/messages", label: "Messages", icon: MessageCircle },
    {
      to: "/notifications",
      label: "Notifications",
      icon: Bell,
      badge: unreadCount,
    },
    { to: "/bookmarks", label: "Bookmarks", icon: Bookmark },
    {
      to: user ? `/profile/${user.username}` : "/",
      label: "Profile",
      icon: User,
    },
  ];

  return (
    <div
      className="min-h-screen flex theme-transition"
      style={{ backgroundColor: "var(--background)", color: "var(--text-primary)" }}
    >
      {/* Left Sidebar (Reference Image 1 & 2 layout) */}
      <aside
        className="hidden md:flex md:fixed md:inset-y-0 md:left-0 md:w-20 lg:w-64 flex-col justify-between border-r px-3 lg:px-5 py-5 z-30 overflow-y-auto theme-transition"
        style={{
          backgroundColor: "var(--surface)",
          borderColor: "var(--border)",
        }}
      >
        <div className="space-y-5">
          <Link
            to="/"
            className="flex items-center justify-center lg:justify-start px-1 group"
          >
            <ApolloLogo
              variant="icon"
              className="lg:hidden transition-transform group-hover:scale-105"
            />
            <ApolloLogo className="hidden lg:block h-9 transition-transform group-hover:scale-[1.03]" />
          </Link>

          {/* Centered Profile Summary (as in Reference Image 1 & 2) */}
          {user && (
            <div
              className="hidden lg:flex flex-col items-center text-center pt-2 pb-4 border-b space-y-2.5"
              style={{ borderColor: "var(--border)" }}
            >
              <Link
                to={`/profile/${user.username}`}
                className="p-0.5 rounded-full transition-transform hover:scale-105"
                style={{
                  border: "2px solid var(--accent-color)",
                }}
              >
                <Avatar name={user.full_name} src={user.avatar_url} size="lg" highlight />
              </Link>
              <div className="min-w-0 w-full">
                <Link
                  to={`/profile/${user.username}`}
                  className="text-sm font-bold truncate block hover:underline"
                >
                  {user.full_name}
                </Link>
                <div
                  className="text-xs truncate"
                  style={{ color: "var(--text-secondary)" }}
                >
                  @{user.username}
                </div>
              </div>

              <div className="w-full grid grid-cols-3 gap-1 pt-1 text-center">
                <div>
                  <div className="font-display font-bold text-sm">
                    {myStats.posts_count}
                  </div>
                  <div
                    className="text-[10px]"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Posts
                  </div>
                </div>
                <div
                  className="border-x"
                  style={{ borderColor: "var(--border)" }}
                >
                  <div className="font-display font-bold text-sm">
                    {myStats.followers_count}
                  </div>
                  <div
                    className="text-[10px]"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Followers
                  </div>
                </div>
                <div>
                  <div className="font-display font-bold text-sm">
                    {myStats.following_count}
                  </div>
                  <div
                    className="text-[10px]"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Following
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Navigation Links */}
          <nav className="space-y-1" aria-label="Main navigation">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  title={item.label}
                  className="flex items-center justify-center lg:justify-between px-3 py-2.5 rounded-xl text-sm font-medium transition-all hover:translate-x-0.5"
                  style={({ isActive }) => ({
                    backgroundColor: isActive ? "var(--accent-soft)" : "transparent",
                    color: isActive ? "var(--accent-ink)" : "var(--text-secondary)",
                    border: isActive
                      ? "1px solid var(--accent-border)"
                      : "1px solid transparent",
                  })}
                >
                  <span className="flex items-center gap-3.5 relative">
                    <Icon size={19} />
                    <span className="hidden lg:inline">{item.label}</span>
                    {item.badge > 0 && (
                      <span
                        className="lg:hidden absolute -top-1 -right-1.5 min-w-[16px] h-[16px] px-1 rounded-full text-[9px] font-bold flex items-center justify-center"
                        style={{
                          backgroundColor: "var(--accent-color)",
                          color: "var(--accent-fg)",
                        }}
                      >
                        {item.badge}
                      </span>
                    )}
                  </span>
                  {item.badge > 0 && (
                    <span
                      className="hidden lg:flex px-2 py-0.5 rounded-full text-[11px] font-bold"
                      style={{
                        backgroundColor: "var(--accent-color)",
                        color: "var(--accent-fg)",
                      }}
                    >
                      {item.badge}
                    </span>
                  )}
                </NavLink>
              );
            })}
          </nav>
        </div>

        {/* Bottom Logout */}
        <div
          className="pt-4 border-t"
          style={{ borderColor: "var(--border)" }}
        >
          <button
            type="button"
            onClick={handleLogout}
            title="Log out"
            aria-label="Log out"
            className="w-full flex items-center justify-center lg:justify-start gap-3 px-3 py-2 rounded-xl text-sm font-semibold cursor-pointer transition-transform hover:scale-[1.02]"
            style={{ color: "var(--text-primary)" }}
          >
            <img
              src="/logout-icon.png"
              alt="Logout"
              className="w-7 h-7 rounded-full object-cover shrink-0"
            />
            <span className="hidden lg:inline">Logout</span>
          </button>
        </div>
      </aside>

      {/* Center + Right Column Wrapper */}
      <div className="flex-1 min-w-0 md:pl-20 lg:pl-64 flex flex-col min-h-screen">
        {/* Top Bar (Search Pill + Bell + Messages + Create a post Pill CTA) */}
        <header
          className={`${
            hideMobileChrome || !isFeedPage ? "hidden md:block" : "block"
          } sticky top-0 z-40 backdrop-blur-md border-b theme-transition pt-[env(safe-area-inset-top)]`}
          style={{
            backgroundColor: "color-mix(in srgb, var(--background) 96%, transparent)",
            borderColor: "var(--border)",
          }}
        >
          <div className="w-full px-4 sm:px-8 lg:px-10 h-14 md:h-16 flex items-center justify-between gap-2 md:gap-3">
            <Link to="/" className="flex md:hidden items-center shrink-0">
              <ApolloLogo className="h-8 w-auto" />
            </Link>

            <div className="hidden md:flex flex-1 min-w-0 justify-center lg:justify-start">
              <StudentSearchBar />
            </div>

            <div className="flex items-center gap-2 md:gap-2.5 shrink-0">
              <Link
                to="/notifications"
                className="relative w-9 h-9 md:w-auto md:h-auto md:p-2 rounded-full flex items-center justify-center transition-colors shrink-0"
                style={{
                  backgroundColor: "var(--surface)",
                  color: "var(--text-primary)",
                  border: "1px solid var(--border)",
                }}
                aria-label="Notifications"
                title="Notifications"
              >
                <Bell size={18} />
                {unreadCount > 0 && (
                  <span
                    className="absolute -top-0.5 -right-0.5 min-w-[16px] h-[16px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center"
                    style={{
                      backgroundColor: "var(--accent-color)",
                      color: "var(--accent-fg)",
                    }}
                  >
                    {unreadCount}
                  </span>
                )}
              </Link>

              <Link
                to="/messages"
                className="hidden sm:flex p-2 rounded-full transition-colors"
                style={{
                  backgroundColor: "var(--surface)",
                  color: "var(--text-primary)",
                  border: "1px solid var(--border)",
                }}
                aria-label="Messages"
                title="Messages"
              >
                <MessageCircle size={18} />
              </Link>

              <button
                type="button"
                onClick={handleCreate}
                className="cc-btn-accent cc-pill-btn w-9 h-9 md:w-auto md:h-auto md:px-5 md:py-2 text-xs font-semibold cursor-pointer shrink-0"
                aria-label="Create a post"
                title="Create a post"
              >
                <Plus size={17} strokeWidth={2.5} />
                <span className="hidden md:inline">Create a post</span>
              </button>

              <button
                type="button"
                onClick={handleLogout}
                className="w-9 h-9 p-0.5 rounded-full cursor-pointer md:hidden border flex items-center justify-center shrink-0 transition-transform active:scale-95"
                style={{
                  backgroundColor: "var(--surface)",
                  borderColor: "var(--accent-color)",
                }}
                title="Log out"
                aria-label="Log out"
              >
                <img
                  src="/logout-icon.png"
                  alt="Logout"
                  className="w-full h-full rounded-full object-cover"
                />
              </button>
            </div>
          </div>
        </header>

        {/* Three-Column Body */}
        <div
          className={`flex-1 w-full ${
            hideMobileChrome
              ? "max-md:p-0 md:px-8 lg:px-10 md:py-7 md:pb-12"
              : "px-3.5 sm:px-8 lg:px-10 py-3.5 md:py-7 pb-[calc(5.25rem+env(safe-area-inset-bottom))] md:pb-12"
          }`}
        >
          <div className="max-w-6xl mx-auto flex justify-center gap-8 lg:gap-10 items-start">
            <main className="flex-1 min-w-0">{children}</main>
            {showRightSidebar && <RightSidebar />}
          </div>
        </div>
      </div>

      {/* Mobile Bottom Navigation */}
      {!hideMobileChrome && (
        <nav
          className="md:hidden fixed bottom-0 inset-x-0 z-50 border-t px-1 pt-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] grid grid-cols-5 items-center backdrop-blur-md"
          style={{
            backgroundColor: "color-mix(in srgb, var(--surface) 96%, transparent)",
            borderColor: "var(--border)",
          }}
          aria-label="Mobile navigation"
        >
          {[
            { to: "/", label: "Feed", icon: Home, end: true },
            { to: "/explore", label: "Search", icon: Search },
            {
              to: "/messages",
              label: "Messages",
              icon: MessageCircle,
              badge: unreadMsgCount,
            },
            { to: "/bookmarks", label: "Saved", icon: Bookmark },
            {
              to: user ? `/profile/${user.username}` : "/",
              label: "Profile",
              icon: User,
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className="relative flex flex-col items-center justify-center gap-0.5 py-1.5 px-2 mx-0.5 rounded-xl text-[11px] font-semibold min-h-[44px] transition-all active:scale-95"
                style={({ isActive }) => ({
                  color: isActive ? "var(--accent-ink)" : "var(--text-secondary)",
                  backgroundColor: isActive ? "var(--accent-soft)" : "transparent",
                })}
              >
                <span className="relative">
                  <Icon size={18} />
                  {item.badge > 0 && (
                    <span
                      className="absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] px-1 rounded-full text-[9px] font-bold flex items-center justify-center"
                      style={{
                        backgroundColor: "var(--accent-color)",
                        color: "var(--accent-fg)",
                      }}
                    >
                      {item.badge > 9 ? "9+" : item.badge}
                    </span>
                  )}
                </span>
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      )}
    </div>
  );
}
