import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import ApolloLogo from "../components/ApolloLogo";

export default function MicrosoftCallbackPage() {
  const [searchParams] = useSearchParams();
  const { completeMicrosoftLogin } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const ranRef = useRef(false);

  useEffect(() => {
    if (ranRef.current) return;
    ranRef.current = true;

    const errDesc = searchParams.get("error_description") || searchParams.get("error");
    if (errDesc) {
      setError(errDesc);
      return;
    }

    const code = searchParams.get("code");
    const state = searchParams.get("state");
    if (!code || !state) {
      setError("Missing Microsoft authorization code or state.");
      return;
    }

    completeMicrosoftLogin(code, state)
      .then(() => navigate("/", { replace: true }))
      .catch((err) => {
        setError(err.message || "Microsoft sign-in failed.");
      });
  }, [searchParams, completeMicrosoftLogin, navigate]);

  return (
    <div
      className="min-h-screen flex items-center justify-center p-4"
      style={{ backgroundColor: "var(--background)", color: "var(--text-primary)" }}
    >
      <div className="cc-card w-full max-w-md p-6 rounded-2xl text-center space-y-4">
        <div className="flex justify-center">
          <ApolloLogo className="h-11" />
        </div>
        {error ? (
          <>
            <h1 className="font-display font-bold text-lg">Sign-in Failed</h1>
            <p className="text-sm text-rose-500">{error}</p>
            <Link
              to="/login"
              className="cc-btn-accent inline-flex items-center justify-center px-5 py-2.5 rounded-xl text-sm font-semibold"
            >
              Back to Sign In
            </Link>
          </>
        ) : (
          <>
            <h1 className="font-display font-bold text-lg">Verifying Microsoft Account...</h1>
            <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
              Validating your Apollo University Microsoft Entra ID session.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
