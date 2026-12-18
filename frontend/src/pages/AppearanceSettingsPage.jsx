import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  CheckCircle2,
  ChevronRight,
  Loader2,
  Palette,
  RotateCcw,
  Save,
} from "lucide-react";
import AccentColorPicker from "../components/AccentColorPicker";
import AppearanceSelector from "../components/AppearanceSelector";
import Layout from "../components/Layout";
import LiveThemePreview from "../components/LiveThemePreview";
import SaveIcon from "../components/SaveIcon";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import {
  DEFAULT_PREFERENCES,
  isValidHexColor,
  normalizeHex,
} from "../utils/theme";

export default function AppearanceSettingsPage() {
  const { user, markOnboardingDoneInUser } = useAuth();
  const {
    preferences,
    setLivePreview,
    clearLivePreview,
    savePreferences,
    restoreDefaults,
  } = useTheme();

  const [accentColor, setAccentColor] = useState(preferences.accent_color);
  const [themeMode, setThemeMode] = useState(
    preferences.theme_mode === "dark" ? "dark" : "light"
  );
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    setAccentColor(preferences.accent_color);
    setThemeMode(preferences.theme_mode === "dark" ? "dark" : "light");
  }, [preferences.accent_color, preferences.theme_mode]);

  const handleSelectMode = async (nextMode) => {
    const normalized = nextMode === "dark" ? "dark" : "light";
    setThemeMode(normalized);
    setFeedback("");
    setError("");
    try {
      const saved = await savePreferences({
        accent_color: normalizeHex(accentColor),
        theme_mode: normalized,
      });
      markOnboardingDoneInUser(saved);
      setFeedback(
        normalized === "dark"
          ? "Dark theme applied across ClassConnect."
          : "Default theme applied across ClassConnect."
      );
    } catch (err) {
      setError(err.message || "Could not apply theme.");
    }
  };

  useEffect(() => {
    setLivePreview({ accent_color: accentColor, theme_mode: themeMode });
  }, [accentColor, themeMode, setLivePreview]);

  useEffect(() => {
    return () => clearLivePreview();
  }, [clearLivePreview]);

  const handleSave = async () => {
    setError("");
    setFeedback("");
    if (!isValidHexColor(accentColor)) {
      setError("Please enter a valid 6-digit HEX colour.");
      return;
    }
    setSaving(true);
    try {
      const saved = await savePreferences({
        accent_color: normalizeHex(accentColor),
        theme_mode: themeMode,
      });
      markOnboardingDoneInUser(saved);
      setFeedback("Appearance preferences saved to your account.");
    } catch (err) {
      setError(err.message || "Could not save preferences.");
    } finally {
      setSaving(false);
    }
  };

  const handleRestoreDefaults = async () => {
    setError("");
    setFeedback("");
    setResetting(true);
    try {
      const saved = await restoreDefaults();
      setAccentColor(DEFAULT_PREFERENCES.accent_color);
      setThemeMode(DEFAULT_PREFERENCES.theme_mode);
      markOnboardingDoneInUser(saved);
      setFeedback("Restored Default Apollo theme.");
    } catch (err) {
      setError(err.message || "Could not restore defaults.");
    } finally {
      setResetting(false);
    }
  };

  return (
    <Layout>
      <div className="max-w-6xl mx-auto space-y-3.5 md:space-y-7">
        {/* Breadcrumb: Profile -> Settings -> Appearance */}
        <div className="cc-card p-4 md:p-5 rounded-2xl space-y-3">
          <div
            className="flex items-center gap-1.5 text-xs font-medium"
            style={{ color: "var(--text-secondary)" }}
          >
            <Link
              to={user ? `/profile/${user.username}` : "/"}
              className="hover:underline"
            >
              Profile
            </Link>
            <ChevronRight size={13} />
            <span>Settings</span>
            <ChevronRight size={13} />
            <span style={{ color: "var(--accent-ink)" }}>Appearance</span>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center"
                style={{
                  backgroundColor: "var(--accent-soft)",
                  color: "var(--accent-ink)",
                }}
              >
                <Palette size={20} />
              </div>
              <div>
                <h1 className="font-display font-bold text-xl">
                  Appearance Settings
                </h1>
                <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  Switch between Default and Dark theme across the entire app
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={resetting || saving}
                onClick={handleRestoreDefaults}
                className="px-4 py-2 max-md:min-h-[40px] rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer border disabled:opacity-60"
                style={{
                  backgroundColor: "var(--surface-elevated)",
                  borderColor: "var(--border)",
                  color: "var(--text-primary)",
                }}
              >
                <RotateCcw size={14} />
                <span>{resetting ? "Restoring..." : "Restore Default"}</span>
              </button>

              <button
                type="button"
                disabled={saving || resetting}
                onClick={handleSave}
                className="group cc-btn-accent px-5 py-2 max-md:min-h-[40px] rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {saving ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <SaveIcon size={14} />
                )}
                <span>{saving ? "Saving..." : "Save Changes"}</span>
              </button>
            </div>
          </div>

          {feedback && (
            <div
              className="p-3 rounded-xl text-xs font-medium flex items-center gap-2"
              style={{
                backgroundColor: "var(--accent-soft)",
                border: "1px solid var(--accent-border)",
                color: "var(--accent-ink)",
              }}
            >
              <CheckCircle2 size={15} />
              <span>{feedback}</span>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl text-xs font-medium bg-rose-500/10 border border-rose-500/30 text-rose-400">
              {error}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 md:gap-6 items-start">
          <div className="lg:col-span-7 space-y-3.5 md:space-y-6">
            <section className="cc-card p-5 space-y-4">
              <div>
                <h2 className="font-display font-bold text-base">Theme</h2>
                <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  Choose Default or Dark theme — applies immediately to the whole web app
                </p>
              </div>
              <AppearanceSelector
                value={themeMode}
                accentColor={accentColor}
                onChange={handleSelectMode}
              />
            </section>
          </div>

          <aside className="lg:col-span-5 cc-pop-front rounded-2xl space-y-3">
            <div className="px-1">
              <h2 className="font-display font-bold text-sm">Instant Preview</h2>
              <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                Changes preview immediately before you save
              </p>
            </div>
            <LiveThemePreview
              accentColor={accentColor}
              themeMode={themeMode}
              studentName={user?.full_name || "Student"}
              studentHandle={user?.username || "student"}
              studentMajor={user?.major || "ClassConnect Member"}
            />
          </aside>
        </div>
      </div>
    </Layout>
  );
}
