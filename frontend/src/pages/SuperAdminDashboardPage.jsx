import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Activity,
  FolderLock,
  KeyRound,
  LayoutDashboard,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Trash2,
  UserCog,
  Users,
} from "lucide-react";
import { saFetch } from "../utils/superAdminApi";

const NAV_ITEMS = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "users", label: "Users", icon: Users },
  { id: "roles", label: "Roles", icon: UserCog },
  { id: "permissions", label: "Permissions", icon: KeyRound },
  { id: "categories", label: "Internal Categories", icon: FolderLock },
  { id: "configs", label: "System Config", icon: Settings2 },
  { id: "admin-logs", label: "Admin Logs", icon: Activity },
  { id: "security-logs", label: "Security Audit", icon: ShieldCheck },
];

export default function SuperAdminDashboardPage() {
  const navigate = useNavigate();
  const [session, setSession] = useState(null);
  const [checking, setChecking] = useState(true);
  const [activeTab, setActiveTab] = useState("overview");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [overview, setOverview] = useState(null);
  const [users, setUsers] = useState([]);
  const [userQuery, setUserQuery] = useState("");
  const [roles, setRoles] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [categories, setCategories] = useState([]);
  const [configs, setConfigs] = useState([]);
  const [adminLogs, setAdminLogs] = useState([]);
  const [securityLogs, setSecurityLogs] = useState([]);

  // Forms
  const [newRole, setNewRole] = useState({ name: "", hierarchy_level: 20, description: "" });
  const [newPerm, setNewPerm] = useState({ code: "", description: "" });
  const [newCat, setNewCat] = useState({ slug: "", name: "", description: "", is_active: true });
  const [newCfg, setNewCfg] = useState({
    config_key: "",
    value: "",
    description: "",
    is_sensitive: false,
  });

  const flash = (msg) => {
    setNotice(msg);
    setTimeout(() => setNotice(""), 3000);
  };

  useEffect(() => {
    let active = true;
    saFetch("/api/super-admin/auth/me")
      .then((res) => {
        if (active) setSession(res);
      })
      .catch(() => {
        if (active) navigate("/super-admin/login", { replace: true });
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [navigate]);

  const loadSection = useCallback(async (tab) => {
    setError("");
    try {
      if (tab === "overview") {
        setOverview(await saFetch("/api/super-admin/overview"));
      } else if (tab === "users") {
        const q = userQuery.trim() ? `?q=${encodeURIComponent(userQuery.trim())}` : "";
        const [uRes, rRes] = await Promise.all([
          saFetch(`/api/super-admin/users${q}`),
          saFetch("/api/super-admin/roles"),
        ]);
        setUsers(uRes?.items || []);
        setRoles(Array.isArray(rRes) ? rRes : []);
      } else if (tab === "roles") {
        const [rRes, pRes] = await Promise.all([
          saFetch("/api/super-admin/roles"),
          saFetch("/api/super-admin/permissions"),
        ]);
        setRoles(Array.isArray(rRes) ? rRes : []);
        setPermissions(Array.isArray(pRes) ? pRes : []);
      } else if (tab === "permissions") {
        const pRes = await saFetch("/api/super-admin/permissions");
        setPermissions(Array.isArray(pRes) ? pRes : []);
      } else if (tab === "categories") {
        const cRes = await saFetch("/api/super-admin/internal-categories");
        setCategories(Array.isArray(cRes) ? cRes : []);
      } else if (tab === "configs") {
        const cfgRes = await saFetch("/api/super-admin/system-configs");
        setConfigs(Array.isArray(cfgRes) ? cfgRes : []);
      } else if (tab === "admin-logs") {
        const lRes = await saFetch("/api/super-admin/audit-logs/admin");
        setAdminLogs(lRes?.items || []);
      } else if (tab === "security-logs") {
        const sRes = await saFetch("/api/super-admin/audit-logs/security");
        setSecurityLogs(sRes?.items || []);
      }
    } catch (err) {
      if (err?.status === 401) {
        navigate("/super-admin/login", { replace: true });
        return;
      }
      setError(err?.message || "Failed to load data");
    }
  }, [userQuery, navigate]);

  useEffect(() => {
    if (session) loadSection(activeTab);
  }, [session, activeTab, loadSection]);

  const handleLogout = async () => {
    try {
      await saFetch("/api/super-admin/auth/logout", { method: "POST" });
    } finally {
      navigate("/super-admin/login", { replace: true });
    }
  };

  if (checking || !session) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#071419] text-slate-300">
        <Loader2 size={22} className="animate-spin text-[#EBBA27]" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#071419] text-slate-100 flex flex-col md:flex-row">
      {/* Sidebar */}
      <aside className="w-full md:w-60 bg-[#0B1B22] border-b md:border-b-0 md:border-r border-slate-800 p-4 flex flex-col gap-4 shrink-0">
        <div className="flex items-center gap-2.5 px-2">
          <div className="w-9 h-9 rounded-xl bg-[#127EA2] flex items-center justify-center text-[#EBBA27]">
            <ShieldCheck size={18} />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold text-white truncate">Super Admin</div>
            <div className="text-[11px] text-slate-400 truncate">{session.email}</div>
          </div>
        </div>

        <nav className="flex md:flex-col gap-1 overflow-x-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? "bg-[#EBBA27]/15 text-[#EBBA27] border border-[#EBBA27]/30"
                    : "text-slate-300 hover:bg-slate-800/70 border border-transparent"
                }`}
              >
                <Icon size={15} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={handleLogout}
          className="md:mt-auto flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 text-xs font-semibold cursor-pointer"
        >
          <LogOut size={14} />
          <span>Sign Out</span>
        </button>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-5 md:p-7 space-y-5 overflow-x-auto">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-xl font-bold text-white">
            {NAV_ITEMS.find((n) => n.id === activeTab)?.label}
          </h1>
          <button
            type="button"
            onClick={() => loadSection(activeTab)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-700 bg-[#0D1E26] text-xs font-semibold text-slate-200 hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw size={13} />
            Refresh
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
            {error}
          </div>
        )}
        {notice && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300">
            {notice}
          </div>
        )}

        {activeTab === "overview" && overview && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            {[
              ["Users", overview.users_count],
              ["Roles", overview.roles_count],
              ["Permissions", overview.permissions_count],
              ["Internal Categories", overview.internal_categories_count],
              ["System Configs", overview.system_configs_count],
              ["Admin Logs", overview.admin_logs_count],
              ["Security Events", overview.security_logs_count],
            ].map(([label, val]) => (
              <div
                key={label}
                className="rounded-2xl border border-slate-800 bg-[#0D1E26] p-4"
              >
                <div className="text-xs text-slate-400">{label}</div>
                <div className="text-2xl font-bold text-white mt-1">{val}</div>
              </div>
            ))}
          </div>
        )}

        {activeTab === "users" && (
          <div className="space-y-4">
            <div className="flex gap-2">
              <input
                type="text"
                value={userQuery}
                onChange={(e) => setUserQuery(e.target.value)}
                placeholder="Search users by name, username, or email..."
                className="flex-1 rounded-xl border border-slate-700 bg-[#0D1E26] px-3.5 py-2 text-xs text-white outline-none focus:border-[#127EA2]"
              />
              <button
                type="button"
                onClick={() => loadSection("users")}
                className="px-4 py-2 rounded-xl bg-[#127EA2] text-white text-xs font-semibold cursor-pointer"
              >
                Search
              </button>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-[#0D1E26] overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="p-3">User</th>
                    <th className="p-3">Email</th>
                    <th className="p-3">Status</th>
                    <th className="p-3">Roles</th>
                    <th className="p-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="p-3 font-semibold text-white">
                        {u.full_name} <span className="text-slate-400 font-normal">@{u.username}</span>
                      </td>
                      <td className="p-3 text-slate-300">{u.email}</td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded-full bg-slate-800 text-[10px] font-semibold">
                          {u.account_status}
                        </span>
                      </td>
                      <td className="p-3 space-x-1">
                        {(u.roles || []).map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            onClick={async () => {
                              await saFetch(`/api/super-admin/users/${u.id}/roles/${r.id}`, {
                                method: "DELETE",
                              });
                              flash(`Revoked ${r.name}`);
                              loadSection("users");
                            }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#127EA2]/20 text-[#86dcf4] text-[10px] cursor-pointer"
                            title="Click to revoke"
                          >
                            {r.name} ×
                          </button>
                        ))}
                        {roles.length > 0 && (
                          <select
                            defaultValue=""
                            onChange={async (e) => {
                              const rid = Number(e.target.value);
                              if (!rid) return;
                              e.target.value = "";
                              await saFetch(`/api/super-admin/users/${u.id}/roles`, {
                                method: "POST",
                                body: JSON.stringify({ role_id: rid }),
                              });
                              flash("Role assigned");
                              loadSection("users");
                            }}
                            className="bg-[#08151B] border border-slate-700 rounded-lg px-1.5 py-0.5 text-[10px] text-slate-200"
                          >
                            <option value="">+ Role</option>
                            {roles.map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.name}
                              </option>
                            ))}
                          </select>
                        )}
                      </td>
                      <td className="p-3 space-x-2">
                        <button
                          type="button"
                          onClick={async () => {
                            const next = u.account_status === "suspended" ? "active" : "suspended";
                            await saFetch(`/api/super-admin/users/${u.id}`, {
                              method: "PATCH",
                              body: JSON.stringify({ account_status: next }),
                            });
                            flash(`User set to ${next}`);
                            loadSection("users");
                          }}
                          className="px-2.5 py-1 rounded-lg border border-slate-700 hover:bg-slate-800 text-[11px] cursor-pointer"
                        >
                          {u.account_status === "suspended" ? "Reactivate" : "Suspend"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === "roles" && (
          <div className="space-y-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await saFetch("/api/super-admin/roles", {
                  method: "POST",
                  body: JSON.stringify({
                    ...newRole,
                    hierarchy_level: Number(newRole.hierarchy_level),
                  }),
                });
                setNewRole({ name: "", hierarchy_level: 20, description: "" });
                flash("Role created");
                loadSection("roles");
              }}
              className="rounded-2xl border border-slate-800 bg-[#0D1E26] p-4 flex flex-wrap gap-2"
            >
              <input
                required
                placeholder="Role name (e.g. MODERATOR)"
                value={newRole.name}
                onChange={(e) => setNewRole((s) => ({ ...s, name: e.target.value }))}
                className="flex-1 min-w-[160px] rounded-xl border border-slate-700 bg-[#08151B] px-3 py-2 text-xs text-white"
              />
              <input
                type="number"
                min={1}
                max={100}
                value={newRole.hierarchy_level}
                onChange={(e) => setNewRole((s) => ({ ...s, hierarchy_level: e.target.value }))}
                className="w-24 rounded-xl border border-slate-700 bg-[#08151B] px-3 py-2 text-xs text-white"
              />
              <input
                placeholder="Description"
                value={newRole.description}
                onChange={(e) => setNewRole((s) => ({ ...s, description: e.target.value }))}
                className="flex-1 min-w-[180px] rounded-xl border border-slate-700 bg-[#08151B] px-3 py-2 text-xs text-white"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-[#EBBA27] text-[#0B232B] text-xs font-bold cursor-pointer"
              >
                <Plus size={14} /> Add Role
              </button>
            </form>

            <div className="space-y-3">
              {roles.map((r) => (
                <div
                  key={r.id}
                  className="rounded-2xl border border-slate-800 bg-[#0D1E26] p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="font-bold text-white text-sm">{r.name}</span>
                      <span className="ml-2 text-[11px] text-slate-400">
                        Level {r.hierarchy_level} {r.description ? `• ${r.description}` : ""}
                      </span>
                    </div>
                    {!["STUDENT", "TEACHER"].includes(r.name) && (
                      <button
                        type="button"
                        onClick={async () => {
                          await saFetch(`/api/super-admin/roles/${r.id}`, { method: "DELETE" });
                          flash("Role deleted");
                          loadSection("roles");
                        }}
                        className="text-rose-400 hover:text-rose-300 cursor-pointer"
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5 items-center">
                    {(r.permissions || []).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={async () => {
                          await saFetch(`/api/super-admin/roles/${r.id}/permissions/${p.id}`, {
                            method: "DELETE",
                          });
                          loadSection("roles");
                        }}
                        className="px-2 py-0.5 rounded-full bg-slate-800 text-[11px] text-slate-200 cursor-pointer"
                      >
                        {p.code} ×
                      </button>
                    ))}
                    {permissions.length > 0 && (
                      <select
                        defaultValue=""
                        onChange={async (e) => {
                          const pid = Number(e.target.value);
                          if (!pid) return;
                          e.target.value = "";
                          await saFetch(`/api/super-admin/roles/${r.id}/permissions`, {
                            method: "POST",
                            body: JSON.stringify({ permission_id: pid }),
                          });
                          loadSection("roles");
                        }}
                        className="bg-[#08151B] border border-slate-700 rounded-lg px-2 py-0.5 text-[11px] text-slate-200"
                      >
                        <option value="">+ Permission</option>
                        {permissions.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.code}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === "permissions" && (
          <div className="space-y-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await saFetch("/api/super-admin/permissions", {
                  method: "POST",
                  body: JSON.stringify(newPerm),
                });
                setNewPerm({ code: "", description: "" });
                flash("Permission created");
                loadSection("permissions");
              }}
              className="rounded-2xl border border-slate-800 bg-[#0D1E26] p-4 flex flex-wrap gap-2"
            >
              <input
                required
                placeholder="code (e.g. audit.read)"
                value={newPerm.code}
                onChange={(e) => setNewPerm((s) => ({ ...s, code: e.target.value }))}
                className="flex-1 min-w-[180px] rounded-xl border border-slate-700 bg-[#08151B] px-3 py-2 text-xs text-white"
              />
              <input
                placeholder="Description"
                value={newPerm.description}
                onChange={(e) => setNewPerm((s) => ({ ...s, description: e.target.value }))}
                className="flex-1 min-w-[200px] rounded-xl border border-slate-700 bg-[#08151B] px-3 py-2 text-xs text-white"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#EBBA27] text-[#0B232B] text-xs font-bold cursor-pointer"
              >
                Add Permission
              </button>
            </form>
            <div className="rounded-2xl border border-slate-800 bg-[#0D1E26] divide-y divide-slate-800">
              {permissions.map((p) => (
                <div key={p.id} className="p-3.5 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-mono font-semibold text-[#86dcf4]">{p.code}</span>
                    {p.description && <span className="ml-2 text-slate-400">{p.description}</span>}
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await saFetch(`/api/super-admin/permissions/${p.id}`, { method: "DELETE" });
                      flash("Permission deleted");
                      loadSection("permissions");
                    }}
                    className="text-rose-400 cursor-pointer"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === "categories" && (
          <div className="space-y-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await saFetch("/api/super-admin/internal-categories", {
                  method: "POST",
                  body: JSON.stringify(newCat),
                });
                setNewCat({ slug: "", name: "", description: "", is_active: true });
                flash("Internal category created");
                loadSection("categories");
              }}
              className="rounded-2xl border border-slate-800 bg-[#0D1E26] p-4 flex flex-wrap gap-2"
            >
              <input
                required
                placeholder="slug (e.g. compliance-review)"
                value={newCat.slug}
                onChange={(e) => setNewCat((s) => ({ ...s, slug: e.target.value }))}
                className="flex-1 min-w-[150px] rounded-xl border border-slate-700 bg-[#08151B] px-3 py-2 text-xs text-white"
              />
              <input
                required
                placeholder="Display Name"
                value={newCat.name}
                onChange={(e) => setNewCat((s) => ({ ...s, name: e.target.value }))}
                className="flex-1 min-w-[150px] rounded-xl border border-slate-700 bg-[#08151B] px-3 py-2 text-xs text-white"
              />
              <input
                placeholder="Description"
                value={newCat.description}
                onChange={(e) => setNewCat((s) => ({ ...s, description: e.target.value }))}
                className="flex-1 min-w-[180px] rounded-xl border border-slate-700 bg-[#08151B] px-3 py-2 text-xs text-white"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#EBBA27] text-[#0B232B] text-xs font-bold cursor-pointer"
              >
                Add Category
              </button>
            </form>
            <div className="rounded-2xl border border-slate-800 bg-[#0D1E26] divide-y divide-slate-800">
              {categories.map((c) => (
                <div key={c.id} className="p-3.5 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-semibold text-white">{c.name}</span>
                    <span className="ml-2 font-mono text-slate-400">({c.slug})</span>
                    {c.description && <p className="text-slate-400 mt-0.5">{c.description}</p>}
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await saFetch(`/api/super-admin/internal-categories/${c.id}`, {
                        method: "DELETE",
                      });
                      flash("Category deleted");
                      loadSection("categories");
                    }}
                    className="text-rose-400 cursor-pointer"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === "configs" && (
          <div className="space-y-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                let parsed = newCfg.value;
                try {
                  parsed = JSON.parse(newCfg.value);
                } catch {
                  // Keep string value
                }
                await saFetch("/api/super-admin/system-configs", {
                  method: "PUT",
                  body: JSON.stringify({
                    config_key: newCfg.config_key,
                    value: parsed,
                    description: newCfg.description,
                    is_sensitive: newCfg.is_sensitive,
                  }),
                });
                setNewCfg({ config_key: "", value: "", description: "", is_sensitive: false });
                flash("Configuration saved");
                loadSection("configs");
              }}
              className="rounded-2xl border border-slate-800 bg-[#0D1E26] p-4 flex flex-wrap items-center gap-2"
            >
              <input
                required
                placeholder="config.key"
                value={newCfg.config_key}
                onChange={(e) => setNewCfg((s) => ({ ...s, config_key: e.target.value }))}
                className="flex-1 min-w-[150px] rounded-xl border border-slate-700 bg-[#08151B] px-3 py-2 text-xs text-white"
              />
              <input
                required
                placeholder="Value (JSON or text)"
                value={newCfg.value}
                onChange={(e) => setNewCfg((s) => ({ ...s, value: e.target.value }))}
                className="flex-1 min-w-[150px] rounded-xl border border-slate-700 bg-[#08151B] px-3 py-2 text-xs text-white"
              />
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 px-2">
                <input
                  type="checkbox"
                  checked={newCfg.is_sensitive}
                  onChange={(e) => setNewCfg((s) => ({ ...s, is_sensitive: e.target.checked }))}
                />
                Sensitive
              </label>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#EBBA27] text-[#0B232B] text-xs font-bold cursor-pointer"
              >
                Save Config
              </button>
            </form>
            <div className="rounded-2xl border border-slate-800 bg-[#0D1E26] divide-y divide-slate-800">
              {configs.map((cfg) => (
                <div key={cfg.id} className="p-3.5 flex items-center justify-between text-xs gap-3">
                  <div className="min-w-0">
                    <span className="font-mono font-semibold text-[#86dcf4]">{cfg.config_key}</span>
                    <span className="ml-2 text-slate-200">
                      {cfg.is_sensitive ? cfg.value : JSON.stringify(cfg.value)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await saFetch(`/api/super-admin/system-configs/${cfg.id}`, {
                        method: "DELETE",
                      });
                      flash("Config deleted");
                      loadSection("configs");
                    }}
                    className="text-rose-400 cursor-pointer"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === "admin-logs" && (
          <div className="rounded-2xl border border-slate-800 bg-[#0D1E26] overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="p-3">Time</th>
                  <th className="p-3">Action</th>
                  <th className="p-3">Target</th>
                  <th className="p-3">IP</th>
                  <th className="p-3">Metadata</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {adminLogs.map((l) => (
                  <tr key={l.id}>
                    <td className="p-3 text-slate-400 whitespace-nowrap">{l.created_at}</td>
                    <td className="p-3 font-mono text-[#EBBA27]">{l.action}</td>
                    <td className="p-3 text-slate-300">{l.target_type}:{l.target_id}</td>
                    <td className="p-3 text-slate-400">{l.ip_address}</td>
                    <td className="p-3 font-mono text-[11px] text-slate-300">{l.metadata_json}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === "security-logs" && (
          <div className="rounded-2xl border border-slate-800 bg-[#0D1E26] overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="p-3">Time</th>
                  <th className="p-3">Event</th>
                  <th className="p-3">Actor</th>
                  <th className="p-3">Target</th>
                  <th className="p-3">IP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {securityLogs.map((l) => (
                  <tr key={l.id}>
                    <td className="p-3 text-slate-400 whitespace-nowrap">{l.created_at}</td>
                    <td className="p-3 font-mono text-[#86dcf4]">{l.event_type}</td>
                    <td className="p-3 text-slate-300">{l.actor_type} {l.actor_email || ""}</td>
                    <td className="p-3 text-slate-300">{l.target_type}:{l.target_id}</td>
                    <td className="p-3 text-slate-400">{l.ip_address}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  );
}
