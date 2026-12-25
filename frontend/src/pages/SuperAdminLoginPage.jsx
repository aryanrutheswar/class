import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Eye, EyeOff, Loader2, Lock, ShieldAlert } from "lucide-react";
import { saFetch } from "../utils/superAdminApi";

export default function SuperAdminLoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    saFetch("/api/super-admin/auth/me")
      .then((res) => {
        if (active && res?.authenticated) {
          navigate("/super-admin", { replace: true });
        }
      })
      .catch(() => {
        // Not authenticated
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setError("");
    setSubmitting(true);
    try {
      await saFetch("/api/super-admin/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: email.trim(), password }),
      });
      setPassword("");
      navigate("/super-admin", { replace: true });
    } catch (err) {
      setError(err?.message || "Authentication failed.");
    } finally {
      setSubmitting(false);
    }
  };

  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#071419] text-slate-300">
        <Loader2 size={22} className="animate-spin text-[#EBBA27]" />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#071419] p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#0D1E26] p-7 shadow-2xl space-y-6">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#127EA2]/20 border border-[#127EA2]/40 flex items-center justify-center text-[#EBBA27]">
            <Lock size={20} />
          </div>
          <div>
            <h1 className="text-lg font-bold text-white tracking-tight">
              Restricted Console
            </h1>
            <p className="text-xs text-slate-400">
              Super Admin authentication required
            </p>
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
            <ShieldAlert size={15} className="shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4" autoComplete="off">
          <div className="space-y-1.5">
            <label htmlFor="sa-email" className="text-xs font-medium text-slate-300">
              Administrator Email
            </label>
            <input
              id="sa-email"
              type="email"
              required
              autoComplete="off"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-[#08151B] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#127EA2]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="sa-password" className="text-xs font-medium text-slate-300">
              Password
            </label>
            <div className="relative">
              <input
                id="sa-password"
                type={showPassword ? "text" : "password"}
                required
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-[#08151B] px-3.5 py-2.5 pr-10 text-sm text-white outline-none focus:border-[#127EA2]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer"
                aria-label="Toggle password visibility"
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-[#EBBA27] hover:bg-[#dcae20] text-[#0B232B] font-bold text-sm py-2.5 flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
          >
            {submitting && <Loader2 size={15} className="animate-spin" />}
            <span>Sign In</span>
          </button>
        </form>
      </div>
    </div>
  );
}
