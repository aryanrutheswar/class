import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, User } from "lucide-react";
import ApolloLogo from "../components/ApolloLogo";
import AuthEditorialPanel from "../components/AuthEditorialPanel";
import PasswordInput from "../components/PasswordInput";
import { useAuth } from "../context/AuthContext";
import { apiFetch } from "../utils/api";

export default function LoginPage() {
  const { login, startMicrosoftLogin } = useAuth();
  const navigate = useNavigate();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [msLoading, setMsLoading] = useState(false);
  const [authConfig, setAuthConfig] = useState({
    microsoft_enabled: false,
    legacy_login_enabled: true,
    registration_enabled: true,
  });

  useEffect(() => {
    apiFetch("/api/auth/config")
      .then((cfg) => {
        if (cfg) setAuthConfig(cfg);
      })
      .catch(() => {});
  }, []);

  const handleMicrosoftSignIn = async () => {
    setError("");
    setMsLoading(true);
    try {
      await startMicrosoftLogin();
    } catch (err) {
      setError(
        err.message ||
          "Microsoft Entra ID is not configured yet. Please configure university credentials first."
      );
      setMsLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await login(identifier, password);
      navigate("/");
    } catch (err) {
      setError(err.message || "Unable to sign in");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="min-h-screen flex items-center justify-center p-4 sm:p-6 theme-transition"
      style={{ backgroundColor: "var(--background)", color: "var(--text-primary)" }}
    >
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-2 gap-8 items-center">
        <AuthEditorialPanel mode="login" />

        <div className="w-full max-w-md mx-auto space-y-6">
          <div className="text-center lg:text-left space-y-2">
            <div className="lg:hidden flex justify-center">
              <ApolloLogo className="h-12" />
            </div>
            <span className="cc-label-line justify-center lg:justify-start">
              Sign In
            </span>
            <h1 className="font-display font-bold text-2xl sm:text-3xl tracking-tight">
              Welcome back to ClassConnect
            </h1>
            <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
              Sign in with your student email or username
            </p>
          </div>

        <form onSubmit={handleSubmit} className="cc-card p-5 sm:p-7 rounded-2xl space-y-4">
          {error && (
            <div className="p-3 rounded-xl text-xs font-medium bg-rose-500/10 border border-rose-500/30 text-rose-400">
              {error}
            </div>
          )}

          <button
            type="button"
            onClick={handleMicrosoftSignIn}
            disabled={msLoading}
            className="w-full py-2.5 min-h-[44px] rounded-xl text-sm font-semibold border flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60"
            style={{
              backgroundColor: "var(--surface-elevated)",
              borderColor: "var(--border)",
              color: "var(--text-primary)",
            }}
          >
            <svg width="16" height="16" viewBox="0 0 21 21" aria-hidden="true">
              <rect x="1" y="1" width="9" height="9" fill="#F25022" />
              <rect x="11" y="1" width="9" height="9" fill="#7FBA00" />
              <rect x="1" y="11" width="9" height="9" fill="#00A4EF" />
              <rect x="11" y="11" width="9" height="9" fill="#FFB900" />
            </svg>
            <span>
              {msLoading
                ? "Redirecting to Microsoft..."
                : authConfig.microsoft_enabled
                  ? "Sign in with Apollo Microsoft Account"
                  : "Sign in with Microsoft (Pending Config)"}
            </span>
          </button>

          {authConfig.legacy_login_enabled && (
            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t" style={{ borderColor: "var(--border)" }} />
              <span className="px-3 text-[11px]" style={{ color: "var(--text-muted)" }}>
                or continue with existing account
              </span>
              <div className="flex-grow border-t" style={{ borderColor: "var(--border)" }} />
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="login-identifier"
              className="text-xs font-semibold block"
              style={{ color: "var(--text-secondary)" }}
            >
              Email or Username
            </label>
            <div className="relative">
              <User
                size={16}
                className="absolute left-3.5 top-1/2 -translate-y-1/2"
                style={{ color: "var(--text-muted)" }}
              />
              <input
                id="login-identifier"
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="Email or username"
                className="cc-input w-full pl-10 pr-4 py-2.5 text-sm"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="login-password"
              className="text-xs font-semibold block"
              style={{ color: "var(--text-secondary)" }}
            >
              Password
            </label>
            <PasswordInput
              id="login-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              autoComplete="current-password"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="cc-btn-accent cc-pill-btn w-full py-2.5 min-h-[44px] text-sm font-semibold cursor-pointer disabled:opacity-60"
          >
            <span>{submitting ? "Signing in..." : "Sign in"}</span>
            <ArrowRight size={16} className="cc-pill-arrow" />
          </button>

          <p
            className="text-center text-xs pt-2"
            style={{ color: "var(--text-secondary)" }}
          >
            New to ClassConnect?{" "}
            <Link
              to="/register"
              className="font-semibold hover:underline"
              style={{ color: "var(--accent-ink)" }}
            >
              Create a student account
            </Link>
          </p>
        </form>
        </div>
      </div>
    </div>
  );
}
