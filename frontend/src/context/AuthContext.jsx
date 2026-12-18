import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiFetch, getStoredToken, setStoredToken } from "../utils/api";
import { useTheme } from "./ThemeContext";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const { hydrateFromServer, resetToDefaultLocal } = useTheme();
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [verificationHint, setVerificationHint] = useState(null);

  const syncUser = useCallback(
    (userData) => {
      setUser(userData);
      if (userData?.preferences) {
        hydrateFromServer(userData.preferences);
      }
    },
    [hydrateFromServer]
  );

  const refreshMe = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return null;
    }
    try {
      const me = await apiFetch("/api/auth/me");
      syncUser(me);
      return me;
    } catch {
      setStoredToken(null);
      setUser(null);
      resetToDefaultLocal();
      return null;
    } finally {
      setLoading(false);
    }
  }, [resetToDefaultLocal, syncUser]);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  const register = useCallback(
    async (payload) => {
      const res = await apiFetch("/api/auth/register", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setStoredToken(res.access_token);
      setVerificationHint(res.verification_code_hint || null);
      syncUser(res.user);
      return res;
    },
    [syncUser]
  );

  const login = useCallback(
    async (identifier, password) => {
      const res = await apiFetch("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ identifier, password }),
      });
      setStoredToken(res.access_token);
      setVerificationHint(res.verification_code_hint || null);
      syncUser(res.user);
      return res;
    },
    [syncUser]
  );

  const startMicrosoftLogin = useCallback(async () => {
    const res = await apiFetch("/api/auth/microsoft/login");
    if (res?.authorize_url) {
      window.location.assign(res.authorize_url);
    }
    return res;
  }, []);

  const completeMicrosoftLogin = useCallback(
    async (code, state) => {
      const res = await apiFetch("/api/auth/microsoft/callback", {
        method: "POST",
        body: JSON.stringify({ code, state }),
      });
      setStoredToken(res.access_token);
      setVerificationHint(null);
      syncUser(res.user);
      return res;
    },
    [syncUser]
  );

  const verifyAccount = useCallback(
    async (code) => {
      const updated = await apiFetch("/api/auth/verify", {
        method: "POST",
        body: JSON.stringify({ code }),
      });
      setVerificationHint(null);
      syncUser(updated);
      return updated;
    },
    [syncUser]
  );

  const resendVerification = useCallback(async () => {
    const res = await apiFetch("/api/auth/resend-verification", {
      method: "POST",
    });
    setVerificationHint(res.verification_code_hint || null);
    return res;
  }, []);

  const logout = useCallback(async () => {
    try {
      if (getStoredToken()) {
        await apiFetch("/api/auth/logout", { method: "POST" });
      }
    } catch {
      // Best-effort server logout
    }
    setStoredToken(null);
    setUser(null);
    setVerificationHint(null);
    resetToDefaultLocal();
  }, [resetToDefaultLocal]);

  const markOnboardingDoneInUser = useCallback((savedPrefs) => {
    setUser((prev) =>
      prev
        ? {
            ...prev,
            preferences: savedPrefs,
          }
        : prev
    );
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        verificationHint,
        register,
        login,
        startMicrosoftLogin,
        completeMicrosoftLogin,
        verifyAccount,
        resendVerification,
        logout,
        refreshMe,
        syncUser,
        markOnboardingDoneInUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
