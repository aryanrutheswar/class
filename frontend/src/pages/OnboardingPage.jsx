import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import anime from "animejs";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Loader2,
  Palette,
  Sparkles,
  SunMoon,
} from "lucide-react";
import AccentColorPicker from "../components/AccentColorPicker";
import AppearanceSelector from "../components/AppearanceSelector";
import LiveThemePreview from "../components/LiveThemePreview";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import {
  DEFAULT_PREFERENCES,
  isValidHexColor,
  normalizeHex,
  prefersReducedMotion,
} from "../utils/theme";

const STEPS = [
  { id: 1, title: "Accent Colour", icon: Palette },
  { id: 2, title: "Appearance", icon: SunMoon },
  { id: 3, title: "Review & Finish", icon: Sparkles },
];

export default function OnboardingPage() {
  const { user, markOnboardingDoneInUser } = useAuth();
  const { setLivePreview, clearLivePreview, completeOnboarding } = useTheme();
  const navigate = useNavigate();

  const [step, setStep] = useState(1);
  const [accentColor, setAccentColor] = useState(
    user?.preferences?.accent_color || DEFAULT_PREFERENCES.accent_color
  );
  const [themeMode, setThemeMode] = useState(
    user?.preferences?.theme_mode || DEFAULT_PREFERENCES.theme_mode
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const containerRef = useRef(null);
  const stepBodyRef = useRef(null);

  // Page entrance animation
  useEffect(() => {
    if (prefersReducedMotion() || !containerRef.current) return;
    anime({
      targets: containerRef.current,
      opacity: [0, 1],
      translateY: [18, 0],
      duration: 550,
      easing: "easeOutCubic",
    });
  }, []);

  // Step transition animation
  useEffect(() => {
    if (prefersReducedMotion() || !stepBodyRef.current) return;
    anime({
      targets: stepBodyRef.current,
      opacity: [0, 1],
      translateX: [14, 0],
      duration: 320,
      easing: "easeOutCubic",
    });
  }, [step]);

  // Apply live preview globally while onboarding
  useEffect(() => {
    setLivePreview({ accent_color: accentColor, theme_mode: themeMode });
  }, [accentColor, themeMode, setLivePreview]);

  useEffect(() => {
    return () => clearLivePreview();
  }, [clearLivePreview]);

  const handleFinish = async () => {
    setError("");
    if (!isValidHexColor(accentColor)) {
      setError("Please select a valid 6-digit HEX accent colour.");
      return;
    }
    if (!["dark", "light", "system"].includes(themeMode)) {
      setError("Please choose Dark, Light, or System appearance.");
      return;
    }

    setSaving(true);
    try {
      const saved = await completeOnboarding({
        accent_color: normalizeHex(accentColor),
        theme_mode: themeMode,
      });
      markOnboardingDoneInUser(saved);
      navigate("/", { replace: true });
    } catch (err) {
      setError(err.message || "Failed to save your preferences.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="min-h-screen py-10 sm:py-14 px-5 sm:px-10 lg:px-14 theme-transition"
      style={{ backgroundColor: "var(--background)", color: "var(--text-primary)" }}
    >
      <div ref={containerRef} className="max-w-7xl mx-auto space-y-10">
        {/* Header */}
        <header className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <span className="cc-label-line">
              Welcome{user ? `, ${user.full_name.split(" ")[0]}` : ""}
            </span>
            <h1 className="font-display font-extrabold text-3xl sm:text-4xl tracking-tight">
              Make ClassConnect <em className="cc-editorial-em">yours.</em>
            </h1>
            <p className="text-sm sm:text-base" style={{ color: "var(--text-secondary)" }}>
              Customize your experience. You can change these preferences anytime in
              settings.
            </p>
          </div>

          {/* Step Pills */}
          <nav
            aria-label="Onboarding steps"
            className="flex items-center gap-2 overflow-x-auto pb-1"
          >
            {STEPS.map((s) => {
              const Icon = s.icon;
              const active = step === s.id;
              const completed = step > s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStep(s.id)}
                  className="cc-pop-front px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 shrink-0 cursor-pointer cc-ring-focus"
                  style={{
                    backgroundColor: active
                      ? "var(--accent-color)"
                      : completed
                      ? "var(--accent-soft)"
                      : "var(--surface)",
                    color: active
                      ? "var(--accent-fg)"
                      : completed
                      ? "var(--accent-ink)"
                      : "var(--text-secondary)",
                    border: active
                      ? "1px solid var(--accent-border)"
                      : "1px solid var(--border)",
                  }}
                >
                  {completed ? <Check size={13} /> : <Icon size={13} />}
                  <span>
                    Step {s.id}: {s.title}
                  </span>
                </button>
              );
            })}
          </nav>
        </header>

        {error && (
          <div className="p-3.5 rounded-xl text-xs font-medium bg-rose-500/10 border border-rose-500/30 text-rose-400">
            {error}
          </div>
        )}

        {/* Main Split Layout: Controls + Step 3 Live Preview */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          {/* Left: Interactive Steps */}
          <section className="lg:col-span-7 cc-card cc-pop-front p-5 sm:p-7 space-y-6">
            <div ref={stepBodyRef} className="space-y-6">
              {step === 1 && (
                <div className="space-y-4">
                  <div>
                    <div
                      className="text-xs font-semibold uppercase tracking-wider mb-1"
                      style={{ color: "var(--accent-ink)" }}
                    >
                      Step 1 – Choose Your Accent Colour
                    </div>
                    <h2 className="font-display font-bold text-xl">
                      Pick your signature highlight
                    </h2>
                    <p
                      className="text-xs sm:text-sm mt-1"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      Emerald Green (#10B981) is selected by default. Tap any preset
                      or pick your own custom HEX colour.
                    </p>
                  </div>

                  <AccentColorPicker
                    value={accentColor}
                    onChange={setAccentColor}
                    animateEntrance
                  />
                </div>
              )}

              {step === 2 && (
                <div className="space-y-4">
                  <div>
                    <div
                      className="text-xs font-semibold uppercase tracking-wider mb-1"
                      style={{ color: "var(--accent-ink)" }}
                    >
                      Step 2 – Choose Appearance
                    </div>
                    <h2 className="font-display font-bold text-xl">
                      Select Dark, Light, or System
                    </h2>
                    <p
                      className="text-xs sm:text-sm mt-1"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      Dark mode with black-and-white surfaces is selected by default.
                      System automatically tracks your OS theme.
                    </p>
                  </div>

                  <AppearanceSelector
                    value={themeMode}
                    accentColor={accentColor}
                    onChange={setThemeMode}
                  />
                </div>
              )}

              {step === 3 && (
                <div className="space-y-5">
                  <div>
                    <div
                      className="text-xs font-semibold uppercase tracking-wider mb-1"
                      style={{ color: "var(--accent-ink)" }}
                    >
                      Step 4 – Finish Setup
                    </div>
                    <h2 className="font-display font-bold text-xl">
                      Your personalized ClassConnect is ready
                    </h2>
                    <p
                      className="text-xs sm:text-sm mt-1"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      These preferences will be saved directly to your student account
                      and synced across every device.
                    </p>
                  </div>

                  <div
                    className="rounded-xl p-4 border grid grid-cols-1 sm:grid-cols-2 gap-4"
                    style={{
                      backgroundColor: "var(--surface-elevated)",
                      borderColor: "var(--border)",
                    }}
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className="w-9 h-9 rounded-full border shrink-0"
                        style={{
                          backgroundColor: accentColor,
                          borderColor: "var(--border)",
                        }}
                      />
                      <div>
                        <div
                          className="text-xs"
                          style={{ color: "var(--text-secondary)" }}
                        >
                          Accent Colour
                        </div>
                        <div className="text-sm font-semibold font-mono">
                          {normalizeHex(accentColor)}
                        </div>
                      </div>
                    </div>

                    <div>
                      <div
                        className="text-xs"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        Appearance Mode
                      </div>
                      <div className="text-sm font-semibold capitalize">
                        {themeMode}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Step Navigation + Continue to ClassConnect */}
            <div
              className="pt-5 border-t flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3"
              style={{ borderColor: "var(--border)" }}
            >
              <div className="flex items-center gap-2">
                {step > 1 && (
                  <button
                    type="button"
                    onClick={() => setStep((s) => Math.max(1, s - 1))}
                    className="px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer border transition-colors"
                    style={{
                      backgroundColor: "var(--surface-elevated)",
                      borderColor: "var(--border)",
                      color: "var(--text-primary)",
                    }}
                  >
                    <ArrowLeft size={15} />
                    Back
                  </button>
                )}

                {step < 3 && (
                  <button
                    type="button"
                    onClick={() => setStep((s) => Math.min(3, s + 1))}
                    className="px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer border transition-colors"
                    style={{
                      backgroundColor: "var(--accent-soft)",
                      borderColor: "var(--accent-border)",
                      color: "var(--accent-ink)",
                    }}
                  >
                    Next Step
                    <ArrowRight size={15} />
                  </button>
                )}
              </div>

              <button
                type="button"
                disabled={saving}
                onClick={handleFinish}
                className="cc-btn-accent cc-pill-btn px-6 py-3 text-sm font-bold cursor-pointer disabled:opacity-60"
              >
                {saving ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    <span>Saving your workspace...</span>
                  </>
                ) : (
                  <>
                    <span>Continue to ClassConnect</span>
                    <ArrowRight size={16} className="cc-pill-arrow" />
                  </>
                )}
              </button>
            </div>
          </section>

          {/* Right: Step 3 – Live Preview */}
          <aside className="lg:col-span-5 cc-pop-front rounded-2xl space-y-3">
            <div className="flex items-center justify-between px-1">
              <div>
                <div
                  className="text-xs font-semibold uppercase tracking-wider"
                  style={{ color: "var(--accent-ink)" }}
                >
                  Step 3 – Live Preview
                </div>
                <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  Updates instantly as you customize
                </p>
              </div>
              <span
                className="text-[11px] font-mono px-2.5 py-1 rounded-full border"
                style={{
                  backgroundColor: "var(--surface)",
                  borderColor: "var(--border)",
                  color: "var(--text-secondary)",
                }}
              >
                {themeMode} • {normalizeHex(accentColor)}
              </span>
            </div>

            <LiveThemePreview
              accentColor={accentColor}
              themeMode={themeMode}
              studentName={user?.full_name || "Your Name"}
              studentHandle={user?.username || "username"}
              studentMajor={
                [user?.major, user?.graduation_year ? `'${String(user.graduation_year).slice(-2)}` : ""]
                  .filter(Boolean)
                  .join(" • ") || "Student Profile"
              }
            />
          </aside>
        </div>
      </div>
    </div>
  );
}
