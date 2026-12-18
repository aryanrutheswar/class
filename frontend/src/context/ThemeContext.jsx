import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiFetch, getStoredToken } from "../utils/api";
import { DEFAULT_PREFERENCES } from "../utils/theme";

const ThemeContext = createContext(null);
const LOCAL_THEME_MODE_KEY = "cc_theme_mode";

function normalizeMode(mode) {
  return mode === "dark" ? "dark" : "light";
}

function applyModeToDocument(mode) {
  if (typeof document === "undefined") return;
  const resolved = normalizeMode(mode);
  document.documentElement.setAttribute("data-theme", resolved);
  try {
    localStorage.setItem(LOCAL_THEME_MODE_KEY, resolved);
  } catch {
    // Ignore storage errors
  }
}

export function ThemeProvider({ children }) {
  const [preferences, setPreferences] = useState(() => {
    let savedMode = DEFAULT_PREFERENCES.theme_mode;
    try {
      const stored = localStorage.getItem(LOCAL_THEME_MODE_KEY);
      if (stored === "dark" || stored === "light") {
        savedMode = stored;
      }
    } catch {
      // Ignore storage errors
    }
    return { ...DEFAULT_PREFERENCES, theme_mode: savedMode };
  });

  const [preview, setPreview] = useState(null);
  const activePreferences = preview || preferences;
  const resolvedTheme = normalizeMode(activePreferences.theme_mode);

  useEffect(() => {
    applyModeToDocument(resolvedTheme);
  }, [resolvedTheme]);

  const hydrateFromServer = useCallback((serverPrefs) => {
    if (!serverPrefs) return;
    const nextMode = normalizeMode(serverPrefs.theme_mode);
    setPreferences({
      ...DEFAULT_PREFERENCES,
      ...serverPrefs,
      theme_mode: nextMode,
    });
    applyModeToDocument(nextMode);
  }, []);

  const resetToDefaultLocal = useCallback(() => {
    setPreview(null);
    setPreferences(DEFAULT_PREFERENCES);
    applyModeToDocument(DEFAULT_PREFERENCES.theme_mode);
  }, []);

  const setLivePreview = useCallback((nextPrefs) => {
    if (!nextPrefs) return;
    setPreview((prev) => ({
      ...DEFAULT_PREFERENCES,
      ...(prev || {}),
      ...nextPrefs,
      theme_mode: normalizeMode(nextPrefs.theme_mode),
    }));
  }, []);

  const clearLivePreview = useCallback(() => {
    setPreview(null);
  }, []);

  const savePreferences = useCallback(async (nextPrefs) => {
    const nextMode = normalizeMode(nextPrefs?.theme_mode);
    const optimistic = {
      ...DEFAULT_PREFERENCES,
      ...nextPrefs,
      theme_mode: nextMode,
    };
    setPreview(null);
    setPreferences(optimistic);
    applyModeToDocument(nextMode);

    if (getStoredToken()) {
      try {
        const saved = await apiFetch("/api/preferences", {
          method: "PUT",
          body: JSON.stringify({
            accent_color: optimistic.accent_color,
            theme_mode: nextMode,
          }),
        });
        if (saved) {
          setPreferences(saved);
          applyModeToDocument(saved.theme_mode);
          return saved;
        }
      } catch {
        // Keep local theme active even if network fails
      }
    }
    return optimistic;
  }, []);

  const restoreDefaults = useCallback(async () => {
    return savePreferences(DEFAULT_PREFERENCES);
  }, [savePreferences]);

  return (
    <ThemeContext.Provider
      value={{
        preferences,
        activePreferences,
        resolvedTheme,
        hydrateFromServer,
        resetToDefaultLocal,
        setLivePreview,
        clearLivePreview,
        savePreferences,
        completeOnboarding: savePreferences,
        restoreDefaults,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside ThemeProvider");
  return ctx;
}
