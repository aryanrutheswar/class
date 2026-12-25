import React, { useEffect, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  ChevronDown,
  GraduationCap,
  LogOut,
  Moon,
  Plus,
  Settings,
  ShieldCheck,
  Sun,
  User,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { apiFetch, getStoredToken } from "../utils/api";
import {
  notifyDeviceNewMessage,
  requestDeviceNotificationPermission,
} from "../utils/deviceNotifications";
import ApolloLogo from "./ApolloLogo";
import Avatar from "./Avatar";
import BellRingIcon from "./BellRingIcon";
import BookmarkCheckIcon from "./BookmarkCheckIcon";
import Menu01Icon from "./Menu01Icon";
import {
  AwardNavIcon,
  ChatNavIcon,
  CompassNavIcon,
  GearNavIcon,
  HomeNavIcon,
  SearchNavIcon,
  ShieldNavIcon,
  UserNavIcon,
  UsersNavIcon,
} from "./NavAnimatedIcons";
import RightSidebar from "./RightSidebar";
import StudentSearchBar from "./StudentSearchBar";

export default function Layout({
  children,
  showRightSidebar = true,
  onCreateClick,
  hideMobileChrome = false,
}) {
  const { user, logout } = useAuth();
  const { preferences, resolvedTheme, savePreferences } = useTheme();
  const navigate = useNavigate();

  const toggleDarkMode = () => {
    const nextMode = resolvedTheme === "dark" ? "light" : "dark";
    savePreferences({
      accent_color: preferences.accent_color,
      theme_mode: nextMode,
    });
  };
  const location = useLocation();
  const isFeedPage = location.pathname === "/";
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadMsgCount, setUnreadMsgCount] = useState(0);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(() => {
    try {
      return localStorage.getItem("cc_sidebar_open") === "true";
    } catch {
      return false;
    }
  });

  const toggleDesktopSidebar = () => {
    setSidebarOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("cc_sidebar_open", next ? "true" : "false");
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };
  const [myStats, setMyStats] = useState({
    posts_count: 0,
    followers_count: 0,
    following_count: 0,
  });

  const userRoles = Array.isArray(user?.roles) ? user.roles : ["STUDENT"];
  const hasAdminAccess = userRoles.some((r) => r && r !== "STUDENT");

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
      .catch(() => { });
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
          } else if (data.event === "new_post" && data.post) {
            window.dispatchEvent(new CustomEvent("unicrew:new-post", { detail: data.post }));
          } else if (data.event === "post_deleted" && data.post_id) {
            window.dispatchEvent(
              new CustomEvent("unicrew:post-deleted", { detail: data.post_id })
            );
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
    setProfileMenuOpen(false);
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

  const topNavItems = [
    { to: "/", label: "Home", icon: HomeNavIcon, end: true },
    { to: "/explore", label: "Explore", icon: CompassNavIcon },
    { to: "/messages", label: "Messages", icon: ChatNavIcon, badge: unreadMsgCount },
    { to: "/notifications", label: "Notifications", icon: BellRingIcon, badge: unreadCount },
    { to: "/bookmarks", label: "Bookmarks", icon: BookmarkCheckIcon },
    { to: user ? `/profile/${user.username}` : "/", label: "Profile", icon: UserNavIcon },
  ];

  const sideNavItems = [
    { to: "/", label: "Dashboard", icon: HomeNavIcon, end: true },
    { to: "/explore", label: "Explore", icon: CompassNavIcon },
    { to: "/explore?tab=users", label: "Search", icon: SearchNavIcon, exactFull: true },
    { to: "/messages", label: "Messages", icon: ChatNavIcon, badge: unreadMsgCount },
    { to: "/notifications", label: "Notifications", icon: BellRingIcon, badge: unreadCount },
    { to: "/bookmarks", label: "Bookmarks", icon: BookmarkCheckIcon },
    { to: "/explore?tab=communities", label: "Communities", icon: UsersNavIcon, exactFull: true },
    { to: user ? `/profile/${user.username}?tab=achievements` : "/", label: "Achievements", icon: AwardNavIcon, exactFull: true },
    { to: user ? `/profile/${user.username}` : "/", label: "Profile", icon: UserNavIcon, exactFull: true },
    { to: "/settings", label: "Settings", icon: GearNavIcon },
    ...(hasAdminAccess ? [{ to: "/admin", label: "Admin Panel", icon: ShieldNavIcon }] : []),
  ];

  const mobileNavItems = [
    { to: "/", label: "Home", icon: HomeNavIcon, end: true },
    { to: "/explore", label: "Explore", icon: CompassNavIcon },
    { to: "/messages", label: "Messages", icon: ChatNavIcon, badge: unreadMsgCount },
    { to: "/bookmarks", label: "Saved", icon: BookmarkCheckIcon },
    { to: user ? `/profile/${user.username}` : "/", label: "Profile", icon: UserNavIcon },
  ];

  return (
    <div
      className="min-h-screen flex flex-col theme-transition"
      style={{ backgroundColor: "var(--background)", color: "var(--text-primary)" }}
    >
      {/* Top White Navigation Bar */}
      <header
        className={`${hideMobileChrome || !isFeedPage ? "hidden md:block" : "block"
          } sticky top-0 z-40 border-b pt-[env(safe-area-inset-top)] shadow-xs theme-transition`}
        style={{ backgroundColor: "var(--surface)", borderColor: "var(--border)" }}
      >
        <div className="w-full px-3 sm:px-5 h-14 md:h-16 flex items-center justify-between gap-3">
          {/* Brand */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="group md:hidden w-9 h-9 rounded-full flex items-center justify-center border cursor-pointer shrink-0"
              style={{
                backgroundColor: "var(--surface-elevated)",
                borderColor: "var(--border)",
                color: "var(--brand-teal)",
              }}
              aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
              title="Menu"
            >
              <Menu01Icon size={18} isOpen={mobileMenuOpen} />
            </button>
            <Link to="/" className="flex items-center gap-2.5 shrink-0">
              <ApolloLogo className="h-8 md:h-9 w-auto border-0 px-0 py-0 rounded-lg" />
              <span className="h-6 w-px bg-[#D5E7EB] hidden sm:inline-block" />
              <span
                className="font-display font-bold text-lg md:text-xl tracking-tight"
                style={{ color: "var(--brand-teal)" }}
              >
                UniCrew
              </span>
            </Link>
          </div>

          {/* Center Desktop Navigation Pills */}
          <nav className="hidden lg:flex items-center gap-1">
            {topNavItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.label}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `group relative flex items-center gap-2 px-3.5 py-2 rounded-full text-sm font-semibold transition-all ${isActive ? "shadow-xs" : "hover:opacity-90"
                    }`
                  }
                  style={({ isActive }) => ({
                    backgroundColor: isActive ? "var(--accent-soft)" : "transparent",
                    color: isActive ? "var(--text-primary)" : "var(--text-secondary)",
                    border: isActive
                      ? "1px solid var(--accent-border)"
                      : "1px solid transparent",
                  })}
                >
                  <Icon size={16} strokeWidth={2.1} className={`cc-nav-icon ${item.iconClass || ""}`} />
                  <span>{item.label}</span>
                  {item.badge > 0 && (
                    <span className="ml-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                      {item.badge > 99 ? "99+" : item.badge}
                    </span>
                  )}
                </NavLink>
              );
            })}
          </nav>

          {/* Right Search + Actions */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="hidden md:block w-56 xl:w-64">
              <StudentSearchBar />
            </div>

            <button
              type="button"
              onClick={toggleDarkMode}
              title={resolvedTheme === "dark" ? "Switch to Default theme" : "Switch to Dark mode"}
              aria-label={resolvedTheme === "dark" ? "Switch to Default theme" : "Switch to Dark mode"}
              className="w-9 h-9 rounded-full flex items-center justify-center border cursor-pointer transition-transform hover:scale-105 shrink-0"
              style={{
                backgroundColor:
                  resolvedTheme === "dark" ? "var(--accent-soft)" : "var(--surface-elevated)",
                borderColor:
                  resolvedTheme === "dark" ? "var(--accent-border)" : "var(--border)",
                color: resolvedTheme === "dark" ? "var(--accent-color)" : "var(--brand-teal)",
              }}
            >
              {resolvedTheme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
            </button>

            {/* Mobile Header Quick Actions */}
            <div className="flex md:hidden items-center gap-2">
              <Link
                to="/notifications"
                className="group relative w-9 h-9 rounded-full flex items-center justify-center border"
                style={{
                  backgroundColor: "var(--surface-elevated)",
                  borderColor: "var(--border)",
                  color: "var(--brand-teal)",
                }}
                aria-label="Notifications"
              >
                <BellRingIcon size={17} />
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </Link>
              <button
                type="button"
                onClick={handleCreate}
                className="cc-btn-accent w-9 h-9 rounded-full flex items-center justify-center cursor-pointer"
                aria-label="Create a post"
              >
                <Plus size={18} strokeWidth={2.5} />
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="w-9 h-9 p-0.5 rounded-full border flex items-center justify-center cursor-pointer bg-white"
                style={{ borderColor: "var(--accent-color)" }}
                aria-label="Log out"
              >
                <img
                  src="/logout-icon.png"
                  alt="Logout"
                  className="w-full h-full rounded-full object-cover"
                />
              </button>
            </div>

            {/* Desktop Avatar Dropdown */}
            {user && (
              <div className="relative hidden md:block">
                <button
                  type="button"
                  onClick={() => setProfileMenuOpen((v) => !v)}
                  className="flex items-center gap-1.5 p-1 pr-2 rounded-full border transition-colors cursor-pointer"
                  style={{
                    backgroundColor: "var(--surface-elevated)",
                    borderColor: "var(--border)",
                  }}
                  aria-label="Account menu"
                >
                  <Avatar name={user.full_name} src={user.avatar_url} size="sm" highlight />
                  <ChevronDown size={14} style={{ color: "var(--text-secondary)" }} />
                </button>
                {profileMenuOpen && (
                  <div
                    className="absolute right-0 mt-2 w-52 rounded-2xl border shadow-xl py-1.5 z-50"
                    style={{
                      backgroundColor: "var(--surface)",
                      borderColor: "var(--border)",
                    }}
                  >
                    <div className="px-3.5 py-2 border-b" style={{ borderColor: "var(--border-subtle)" }}>
                      <div className="text-xs font-bold truncate">{user.full_name}</div>
                      <div className="text-[11px] truncate" style={{ color: "var(--text-secondary)" }}>
                        @{user.username}
                      </div>
                    </div>
                    <Link
                      to={`/profile/${user.username}`}
                      onClick={() => setProfileMenuOpen(false)}
                      className="flex items-center gap-2.5 px-3.5 py-2 text-xs font-semibold hover:bg-[#F4FAFB]"
                    >
                      <User size={14} style={{ color: "var(--brand-teal)" }} />
                      <span>View Profile</span>
                    </Link>
                    <Link
                      to="/settings"
                      onClick={() => setProfileMenuOpen(false)}
                      className="flex items-center gap-2.5 px-3.5 py-2 text-xs font-semibold hover:bg-[#F4FAFB]"
                    >
                      <Settings size={14} style={{ color: "var(--brand-teal)" }} />
                      <span>Settings</span>
                    </Link>
                    {hasAdminAccess && (
                      <Link
                        to="/admin"
                        onClick={() => setProfileMenuOpen(false)}
                        className="flex items-center gap-2.5 px-3.5 py-2 text-xs font-semibold hover:bg-[#F4FAFB]"
                      >
                        <ShieldCheck size={14} style={{ color: "var(--brand-teal)" }} />
                        <span>Admin Panel</span>
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      <LogOut size={14} />
                      <span>Sign Out</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
        <div
          className={`md:hidden grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            mobileMenuOpen
              ? "grid-rows-[1fr] opacity-100 border-t shadow-lg"
              : "grid-rows-[0fr] opacity-0 pointer-events-none"
          }`}
          style={{
            backgroundColor: "var(--surface)",
            borderColor: "var(--border)",
          }}
        >
          <div className="overflow-hidden">
            <div className="px-3 py-2.5 space-y-1">
              {sideNavItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={`mob-drawer-${item.label}`}
                    to={item.to}
                    end={item.end}
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold"
                    style={({ isActive }) => ({
                      backgroundColor: isActive ? "var(--accent-soft)" : "transparent",
                      color: isActive ? "var(--text-primary)" : "var(--text-secondary)",
                    })}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon size={16} style={{ color: "var(--brand-teal)" }} />
                      <span>{item.label}</span>
                    </span>
                    {item.badge > 0 && (
                      <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                        {item.badge > 99 ? "99+" : item.badge}
                      </span>
                    )}
                  </NavLink>
                );
              })}
            </div>
          </div>
        </div>
      </header>

      {/* Main Workspace Grid */}
      <div className="flex-1 w-full flex min-w-0">
        {/* Left Teal-Blue Sidebar (Expanded or Compact Icon Rail) */}
        <aside
          className={`hidden md:flex shrink-0 flex-col justify-between gap-3 overflow-hidden transition-[width,padding] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            sidebarOpen
              ? "md:w-20 lg:w-64 pt-2 px-3 pb-3 lg:pt-2.5 lg:px-4 lg:pb-4"
              : "md:w-20 pt-2 px-3 pb-3"
          }`}
          style={{ backgroundColor: "var(--brand-teal)" }}
        >
          <div className="space-y-2.5 sticky top-16">
            <div className={`flex ${sidebarOpen ? "justify-end" : "justify-center"}`}>
              <button
                type="button"
                onClick={toggleDesktopSidebar}
                className="group w-8 h-8 rounded-full flex items-center justify-center bg-white/15 hover:bg-white/25 text-white cursor-pointer transition-colors"
                aria-label={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
                title={sidebarOpen ? "Collapse menu" : "Expand menu"}
              >
                <Menu01Icon size={16} isOpen={sidebarOpen} />
              </button>
            </div>
            {/* Student Profile Card */}
            {user && (
              <div
                className={`hidden lg:grid transition-[grid-template-rows,opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  sidebarOpen
                    ? "grid-rows-[1fr] opacity-100 translate-y-0"
                    : "grid-rows-[0fr] opacity-0 -translate-y-1 pointer-events-none"
                }`}
              >
                <div className="overflow-hidden">
                  <div
                    className="rounded-2xl p-3.5 shadow-sm border theme-transition"
                    style={{
                      backgroundColor: "var(--surface)",
                      borderColor: "var(--border)",
                    }}
                  >
                    <div className="flex items-center gap-3">
                      <div className="relative shrink-0">
                        <Avatar name={user.full_name} src={user.avatar_url} size="md" highlight />
                        <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 border-2 border-white" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold truncate" style={{ color: "var(--text-primary)" }}>
                          {user.full_name}
                        </div>
                        <div className="text-[11px] truncate" style={{ color: "var(--text-secondary)" }}>
                          {[user.major, user.graduation_year ? `Class of ${user.graduation_year}` : ""]
                            .filter(Boolean)
                            .join(" • ") || `@${user.username}`}
                        </div>
                        <Link
                          to={`/profile/${user.username}`}
                          className="text-[11px] font-semibold inline-flex items-center gap-1 mt-0.5 hover:underline"
                          style={{ color: "var(--brand-teal)" }}
                        >
                          View Profile →
                        </Link>
                      </div>
                    </div>
                    <div
                      className="grid grid-cols-3 gap-1 mt-3 pt-2.5 border-t text-center"
                      style={{ borderColor: "var(--border-subtle)" }}
                    >
                      <Link to={`/profile/${user.username}`} className="hover:opacity-80">
                        <div className="text-xs font-bold">{myStats.posts_count}</div>
                        <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>Posts</div>
                      </Link>
                      <Link to={`/profile/${user.username}`} className="hover:opacity-80">
                        <div className="text-xs font-bold">{myStats.followers_count}</div>
                        <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>Followers</div>
                      </Link>
                      <Link to={`/profile/${user.username}`} className="hover:opacity-80">
                        <div className="text-xs font-bold">{myStats.following_count}</div>
                        <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>Following</div>
                      </Link>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Inner Navigation Card */}
            <nav
              className="rounded-2xl p-1.5 lg:p-2 shadow-sm space-y-0.5 theme-transition"
              style={{ backgroundColor: "var(--surface)" }}
            >
              {sideNavItems.map((item) => {
                const Icon = item.icon;
                const currentFull = `${location.pathname}${location.search}`;
                return (
                  <NavLink
                    key={item.label}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) => {
                      const active = item.exactFull
                        ? currentFull === item.to
                        : item.to === "/explore"
                          ? location.pathname === "/explore" && !location.search
                          : isActive;
                      return `group relative flex items-center justify-center lg:justify-between px-2.5 lg:px-3 py-2.5 rounded-xl text-xs lg:text-sm font-semibold transition-all ${active ? "shadow-xs" : "hover:opacity-90"
                        }`;
                    }}
                    style={({ isActive }) => {
                      const active = item.exactFull
                        ? currentFull === item.to
                        : item.to === "/explore"
                          ? location.pathname === "/explore" && !location.search
                          : isActive;
                      return {
                        backgroundColor: active ? "var(--accent-soft)" : "transparent",
                        color: active ? "var(--text-primary)" : "var(--text-secondary)",
                        borderLeft: active
                          ? "3px solid var(--accent-color)"
                          : "3px solid transparent",
                      };
                    }}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon size={17} style={{ color: "var(--brand-teal)" }} className={`shrink-0 cc-nav-icon ${item.iconClass || ""}`} />
                      <span
                        className={`hidden lg:inline-block truncate overflow-hidden transition-[max-width,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                          sidebarOpen ? "max-w-[160px] opacity-100" : "max-w-0 opacity-0"
                        }`}
                      >
                        {item.label}
                      </span>
                    </span>
                    {item.badge > 0 && sidebarOpen && (
                      <span className="hidden lg:flex min-w-[20px] h-5 px-1.5 rounded-full bg-rose-500 text-white text-[10px] font-bold items-center justify-center">
                        {item.badge > 99 ? "99+" : item.badge}
                      </span>
                    )}
                  </NavLink>
                );
              })}
            </nav>

            {/* Bottom Community CTA Card */}
            <div
              className={`hidden lg:grid transition-[grid-template-rows,opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                sidebarOpen
                  ? "grid-rows-[1fr] opacity-100 translate-y-0"
                  : "grid-rows-[0fr] opacity-0 translate-y-1 pointer-events-none"
              }`}
            >
              <div className="overflow-hidden">
                <div
                  className="rounded-2xl p-4 text-center space-y-2.5 shadow-sm theme-transition"
                  style={{ backgroundColor: "var(--surface)" }}
                >
                  <div
                    className="w-10 h-10 rounded-xl mx-auto flex items-center justify-center"
                    style={{ backgroundColor: "rgba(18, 126, 162, 0.12)", color: "var(--brand-teal)" }}
                  >
                    <GraduationCap size={20} />
                  </div>
                  <div>
                    <div className="text-xs font-bold" style={{ color: "var(--brand-teal-deep)" }}>
                      Build. Connect. Grow.
                    </div>
                    <div className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
                      Together at UniCrew
                    </div>
                  </div>
                  <Link
                    to="/explore"
                    className="cc-btn-accent w-full py-2 px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1"
                  >
                    <span>Join Communities →</span>
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </aside>

        {/* Center Main Content + Right Sidebar */}
        <div className="flex-1 min-w-0 flex flex-col">
          <div className="flex-1 flex flex-col xl:flex-row gap-5 px-3 sm:px-5 lg:px-6 py-4 md:py-5 pb-24 md:pb-6">
            <main className="flex-1 min-w-0">{children}</main>
            {showRightSidebar && (
              <div className="hidden xl:block w-80 shrink-0">
                <RightSidebar />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Mobile Bottom Navigation */}
      {!hideMobileChrome && (
        <nav
          className="md:hidden fixed bottom-0 inset-x-0 z-50 backdrop-blur-md border-t grid grid-cols-5 items-center h-16 px-1 pb-[env(safe-area-inset-bottom)] theme-transition"
          style={{
            backgroundColor: "var(--surface)",
            borderColor: "var(--border)",
          }}
          aria-label="Mobile navigation"
        >
          {mobileNavItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.label}
                to={item.to}
                end={item.end}
                className="flex flex-col items-center justify-center gap-0.5 py-1"
              >
                {({ isActive }) => (
                  <div
                    className="relative flex flex-col items-center justify-center px-3 py-1 rounded-xl transition-all"
                    style={{
                      backgroundColor: isActive ? "var(--accent-soft)" : "transparent",
                      color: isActive ? "var(--text-primary)" : "var(--text-secondary)",
                    }}
                  >
                    <Icon
                      size={19}
                      style={{ color: isActive ? "var(--brand-teal)" : "var(--text-secondary)" }}
                    />
                    <span className="text-[10px] font-semibold">{item.label}</span>
                    {item.badge > 0 && (
                      <span className="absolute -top-0.5 right-0.5 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center">
                        {item.badge > 99 ? "99+" : item.badge}
                      </span>
                    )}
                  </div>
                )}
              </NavLink>
            );
          })}
        </nav>
      )}
    </div>
  );
}
