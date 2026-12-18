import React, { useState } from "react";
import {
  Award,
  Building2,
  ClipboardList,
  Eye,
  FileSearch,
  GraduationCap,
  LayoutDashboard,
  Lock,
  Settings,
  ShieldCheck,
  UserCog,
  Users,
} from "lucide-react";
import Layout from "../components/Layout";
import { useAuth } from "../context/AuthContext";

const ADMIN_SECTIONS = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "students", label: "Student Management", icon: GraduationCap },
  { id: "teachers", label: "Teacher Management", icon: Users },
  { id: "departments", label: "Department Management", icon: Building2 },
  { id: "achievements", label: "Achievements", icon: Award },
  { id: "follows", label: "Followers & Following", icon: Users },
  { id: "oversight", label: "Message Oversight", icon: Eye },
  { id: "investigations", label: "Investigation Requests", icon: FileSearch },
  { id: "authority", label: "Authority Management", icon: UserCog },
  { id: "audit", label: "Audit Logs", icon: ClipboardList },
  { id: "settings", label: "Settings", icon: Settings },
];

export default function AdminPanelPage() {
  const { user } = useAuth();
  const [activeSection, setActiveSection] = useState("dashboard");

  const userRoles = Array.isArray(user?.roles) ? user.roles : ["STUDENT"];
  const hasAdminAccess = userRoles.some((r) => r && r !== "STUDENT");

  if (!hasAdminAccess) {
    return (
      <Layout showRightSidebar={false}>
        <div className="max-w-xl mx-auto cc-card p-8 rounded-2xl text-center space-y-3">
          <div
            className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center"
            style={{ backgroundColor: "var(--accent-soft)", color: "var(--brand-teal)" }}
          >
            <Lock size={22} />
          </div>
          <h1 className="font-display font-bold text-xl">Administrator Access Required</h1>
          <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
            Your current role ({userRoles.join(", ")}) does not have permission to access the
            University Administration Panel.
          </p>
        </div>
      </Layout>
    );
  }

  const activeMeta = ADMIN_SECTIONS.find((s) => s.id === activeSection) || ADMIN_SECTIONS[0];

  return (
    <Layout showRightSidebar={false}>
      <div className="max-w-6xl mx-auto space-y-4">
        <div className="cc-card p-5 rounded-2xl flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className="w-11 h-11 rounded-2xl flex items-center justify-center text-white"
              style={{ backgroundColor: "var(--brand-teal)" }}
            >
              <ShieldCheck size={22} />
            </div>
            <div>
              <h1 className="font-display font-bold text-lg sm:text-xl">
                Apollo University Administration
              </h1>
              <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                Active Roles: {userRoles.join(", ")} • Backend RBAC Enforced
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
          <aside className="cc-card p-2.5 rounded-2xl space-y-1 h-fit">
            {ADMIN_SECTIONS.map((sec) => {
              const Icon = sec.icon;
              const active = sec.id === activeSection;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => setActiveSection(sec.id)}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold text-left cursor-pointer transition-colors"
                  style={{
                    backgroundColor: active ? "var(--accent-soft)" : "transparent",
                    color: active ? "#263238" : "var(--text-secondary)",
                    borderLeft: active ? "3px solid var(--accent-color)" : "3px solid transparent",
                  }}
                >
                  <Icon size={15} style={{ color: "var(--brand-teal)" }} />
                  <span>{sec.label}</span>
                </button>
              );
            })}
          </aside>

          <section className="lg:col-span-3 cc-card p-6 rounded-2xl space-y-4">
            <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: "var(--border-subtle)" }}>
              <h2 className="font-display font-bold text-lg" style={{ color: "var(--brand-teal-deep)" }}>
                {activeMeta.label}
              </h2>
              <span
                className="px-2.5 py-1 rounded-full text-[11px] font-bold"
                style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent-gold-ink)" }}
              >
                RBAC Protected
              </span>
            </div>

            {activeSection === "oversight" ? (
              <div className="p-4 rounded-xl border space-y-2" style={{ backgroundColor: "var(--surface-elevated)", borderColor: "var(--border)" }}>
                <div className="text-sm font-bold">Strictly Read-Only Case-Based Oversight</div>
                <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                  Private student messages remain private by default. Access requires an approved
                  investigation grant, independent reviewer sign-off, fresh individual investigator
                  authorization, and immutable audit logging.
                </p>
              </div>
            ) : (
              <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
                {activeMeta.label} module is styled and ready to connect to the Phase 4+ RBAC
                endpoints once database migration 0003 and role assignments are active.
              </p>
            )}
          </section>
        </div>
      </div>
    </Layout>
  );
}
