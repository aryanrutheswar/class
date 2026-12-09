import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { CheckCircle2, MailCheck, RefreshCw } from "lucide-react";
import { useAuth } from "../context/AuthContext";

export default function VerifyPage() {
  const { user, verificationHint, verifyAccount, resendVerification, logout } =
    useAuth();
  const navigate = useNavigate();
  const [code, setCode] = useState(verificationHint || "");
  const [error, setError] = useState("");
  const [statusMsg, setStatusMsg] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setStatusMsg("");
    setSubmitting(true);
    try {
      const updated = await verifyAccount(code);
      if (!updated.preferences?.onboarding_completed) {
        navigate("/onboarding");
      } else {
        navigate("/");
      }
    } catch (err) {
      setError(err.message || "Verification failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    setError("");
    try {
      const res = await resendVerification();
      if (res.verification_code_hint) {
        setCode(res.verification_code_hint);
      }
      setStatusMsg("A new 6-digit verification code has been generated.");
    } catch (err) {
      setError(err.message || "Unable to regenerate code");
    }
  };

  return (
    <div
      className="min-h-screen flex items-center justify-center p-4 theme-transition"
      style={{ backgroundColor: "var(--background)", color: "var(--text-primary)" }}
    >
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <div
            className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center"
            style={{
              backgroundColor: "var(--accent-soft)",
              color: "var(--accent-ink)",
              border: "1px solid var(--accent-border)",
            }}
          >
            <MailCheck size={22} />
          </div>
          <h1 className="font-display font-bold text-2xl tracking-tight">
            Verify your student account
          </h1>
          <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
            Enter the 6-digit verification code for{" "}
            <span className="font-semibold" style={{ color: "var(--text-primary)" }}>
              {user?.email}
            </span>
          </p>
        </div>

        <form onSubmit={handleSubmit} className="cc-card p-6 space-y-4">
          {verificationHint && (
            <div
              className="p-3 rounded-xl text-xs flex items-center justify-between"
              style={{
                backgroundColor: "var(--accent-soft)",
                border: "1px solid var(--accent-border)",
                color: "var(--accent-ink)",
              }}
            >
              <span>Local verification code:</span>
              <span className="font-mono font-bold text-sm tracking-widest">
                {verificationHint}
              </span>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl text-xs font-medium bg-rose-500/10 border border-rose-500/30 text-rose-400">
              {error}
            </div>
          )}

          {statusMsg && (
            <div
              className="p-3 rounded-xl text-xs font-medium"
              style={{
                backgroundColor: "var(--surface-elevated)",
                color: "var(--text-secondary)",
              }}
            >
              {statusMsg}
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="verify-code"
              className="text-xs font-semibold block"
              style={{ color: "var(--text-secondary)" }}
            >
              Verification Code
            </label>
            <input
              id="verify-code"
              type="text"
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="6-digit code"
              className="cc-input w-full px-4 py-3 text-center font-mono text-lg tracking-[0.35em]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="cc-btn-accent w-full py-2.5 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <CheckCircle2 size={16} />
            <span>{submitting ? "Verifying..." : "Verify & Continue"}</span>
          </button>

          <div className="flex items-center justify-between pt-2 text-xs">
            <button
              type="button"
              onClick={handleResend}
              className="inline-flex items-center gap-1.5 font-medium cursor-pointer hover:underline"
              style={{ color: "var(--accent-ink)" }}
            >
              <RefreshCw size={13} />
              Resend code
            </button>

            <button
              type="button"
              onClick={logout}
              className="cursor-pointer hover:underline"
              style={{ color: "var(--text-secondary)" }}
            >
              Use another account
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
