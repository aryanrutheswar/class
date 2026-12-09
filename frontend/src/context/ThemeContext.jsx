import React, { createContext, useCallback, useContext, useEffect } from "react";
import {
  DEFAULT_PREFERENCES,
  applyThemeToDocument,
  clearThemeCache,
} from "../utils/theme";

const ThemeContext = createContext(null);

export function ThemeProvider({ children }) {
  useEffect(() => {
    clearThemeCache();
    applyThemeToDocument(DEFAULT_PREFERENCES, { cache: false });
  }, []);

  const noop = useCallback(async () => DEFAULT_PREFERENCES, []);

  return (
    <ThemeContext.Provider
      value={{
        preferences: DEFAULT_PREFERENCES,
        activePreferences: DEFAULT_PREFERENCES,
        resolvedTheme: "light",
        hydrateFromServer: noop,
        resetToDefaultLocal: noop,
        setLivePreview: noop,
        clearLivePreview: noop,
        savePreferences: noop,
        completeOnboarding: noop,
        restoreDefaults: noop,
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
