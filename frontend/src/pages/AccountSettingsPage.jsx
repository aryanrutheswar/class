import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  ChevronRight,
  Eye,
  EyeOff,
  Loader2,
  PauseCircle,
  Trash2,
  User,
  X,
} from "lucide-react";
import Avatar from "../components/Avatar";
import Layout from "../components/Layout";
import { useAuth } from "../context/AuthContext";
import { apiFetch } from "../utils/api";

export default function AccountSettingsPage() {
  const { logout } = useAuth();
  const navigate = useNavigate();

  const [showDeactivateModal, setShowDeactivateModal] = useState(false);
  const [deactivating, setDeactivating] = useState(false);
  const [deactivateError, setDeactivateError] = useState("");

  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [showDeletePassword, setShowDeletePassword] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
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

  const handleDeactivateAccount = async () => {
    setDeactivateError("");
    setDeactivating(true);
    try {
      await apiFetch("/api/users/me/deactivate", { method: "POST" });
      setShowDeactivateModal(false);
      await logout();
      navigate("/login");
    } catch (err) {
      setDeactivateError(err?.message || "Could not deactivate account.");
    } finally {
      setDeactivating(false);
    }
  };

  const handleDeleteAccount = async (e) => {
    e.preventDefault();
    if (!deletePassword) {
      setDeleteError("Please enter your current password.");
      return;
    }
    setDeleteError("");
    setDeleting(true);
    try {
      await apiFetch("/api/users/me/delete", {
        method: "POST",
        body: JSON.stringify({ password: deletePassword }),
      });
      setShowDeleteModal(false);
      setDeletePassword("");
      await logout();
      navigate("/login");
    } catch (err) {
      setDeleteError(
        err?.message || "Incorrect password or unable to delete account."
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Layout showRightSidebar={false}>
      <div className="max-w-2xl mx-auto space-y-4">
        <Link
          to="/settings"
          className="inline-flex items-center gap-1.5 text-xs font-semibold hover:opacity-80"
          style={{ color: "var(--accent-ink)" }}
        >
          <ArrowLeft size={14} />
          <span>Back to Settings</span>
        </Link>

        {/* Header */}
        <div className="cc-card p-4 md:p-5 rounded-2xl flex items-center gap-3">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
            style={{
              backgroundColor: "var(--accent-soft)",
              color: "var(--accent-ink)",
            }}
          >
            <User size={19} />
          </div>
          <div>
            <h1 className="font-display font-bold text-lg md:text-xl">
              Account Settings
            </h1>
            <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
              Manage account deactivation or permanent deletion
            </p>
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
                      <div className="text-xs font-semibold truncate">
                        {b.full_name}
                      </div>
                      <div
                        className="text-[11px] truncate"
                        style={{ color: "var(--text-secondary)" }}
                      >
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

        {/* Deactivate Account Temporarily */}
        <button
          type="button"
          onClick={() => {
            setDeactivateError("");
            setShowDeactivateModal(true);
          }}
          className="cc-card w-full p-4 min-h-[56px] rounded-2xl flex items-center justify-between gap-3 text-left cursor-pointer transition-colors hover:opacity-85"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{
                backgroundColor: "var(--accent-soft)",
                color: "var(--accent-ink)",
              }}
            >
              <PauseCircle size={17} />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold">
                Deactivate Account Temporarily
              </div>
              <div className="text-xs truncate" style={{ color: "var(--text-secondary)" }}>
                Hide your profile and activity until you log back in
              </div>
            </div>
          </div>
          <ChevronRight size={17} style={{ color: "var(--text-muted)" }} />
        </button>

        {/* Delete Account Permanently */}
        <button
          type="button"
          onClick={() => {
            setDeletePassword("");
            setDeleteError("");
            setShowDeletePassword(false);
            setShowDeleteModal(true);
          }}
          className="cc-card w-full p-4 min-h-[56px] rounded-2xl flex items-center justify-between gap-3 text-left cursor-pointer transition-colors hover:opacity-85"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 bg-rose-500/12 text-rose-500">
              <Trash2 size={17} />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-rose-500">
                Delete Account Permanently
              </div>
              <div className="text-xs truncate" style={{ color: "var(--text-secondary)" }}>
                Permanently remove your account and all data from the database
              </div>
            </div>
          </div>
          <ChevronRight size={17} className="text-rose-400 shrink-0" />
        </button>
      </div>

      {/* Deactivate Account Modal */}
      {showDeactivateModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="cc-card w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: "var(--accent-soft)",
                    color: "var(--accent-ink)",
                  }}
                >
                  <PauseCircle size={18} />
                </div>
                <h2 className="font-display font-bold text-base">
                  Deactivate Account Temporarily?
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowDeactivateModal(false)}
                className="p-1.5 rounded-lg cursor-pointer"
                style={{ color: "var(--text-secondary)" }}
              >
                <X size={16} />
              </button>
            </div>

            <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              Your account will <strong>not</strong> be deleted. Your profile, posts, and stories will be hidden from everyone on UniCrew, and your account will automatically reactivate when you log in again.
            </p>

            {deactivateError && (
              <div className="p-2.5 rounded-xl text-xs bg-rose-500/10 text-rose-500 border border-rose-500/30">
                {deactivateError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deactivating}
                onClick={() => setShowDeactivateModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold border cursor-pointer"
                style={{
                  backgroundColor: "var(--surface-elevated)",
                  borderColor: "var(--border)",
                  color: "var(--text-primary)",
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deactivating}
                onClick={handleDeactivateAccount}
                className="cc-btn-accent px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {deactivating && <Loader2 size={13} className="animate-spin" />}
                <span>Deactivate Temporarily</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Permanent Delete Account Modal */}
      {showDeleteModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleDeleteAccount}
            className="cc-card w-full max-w-md p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 bg-rose-500/12 text-rose-500">
                  <AlertTriangle size={18} />
                </div>
                <h2 className="font-display font-bold text-base text-rose-500">
                  Delete Account Permanently
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowDeleteModal(false)}
                className="p-1.5 rounded-lg cursor-pointer"
                style={{ color: "var(--text-secondary)" }}
              >
                <X size={16} />
              </button>
            </div>

            <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              This action is permanent and cannot be undone. Your account, posts, messages, stories, followers, and saved items will be permanently deleted from the database.
            </p>

            <div className="space-y-1.5">
              <label
                htmlFor="delete-account-password"
                className="block text-xs font-semibold"
              >
                Enter your password to confirm
              </label>
              <div className="relative">
                <input
                  id="delete-account-password"
                  type={showDeletePassword ? "text" : "password"}
                  value={deletePassword}
                  onChange={(e) => {
                    setDeletePassword(e.target.value);
                    if (deleteError) setDeleteError("");
                  }}
                  placeholder="Current password"
                  autoComplete="current-password"
                  className="cc-input w-full pl-3.5 pr-10 py-2.5 text-sm rounded-xl"
                />
                <button
                  type="button"
                  onClick={() => setShowDeletePassword((v) => !v)}
                  aria-label={showDeletePassword ? "Hide password" : "Show password"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg cursor-pointer"
                  style={{ color: "var(--text-muted)" }}
                >
                  {showDeletePassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            {deleteError && (
              <div className="p-2.5 rounded-xl text-xs bg-rose-500/10 text-rose-500 border border-rose-500/30">
                {deleteError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setShowDeleteModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold border cursor-pointer"
                style={{
                  backgroundColor: "var(--surface-elevated)",
                  borderColor: "var(--border)",
                  color: "var(--text-primary)",
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={deleting || !deletePassword}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {deleting && <Loader2 size={13} className="animate-spin" />}
                <span>Delete Permanently</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </Layout>
  );
}
