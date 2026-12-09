export const ACCENT_PRESETS = [
  { name: "Emerald", hex: "#10B981" },
  { name: "White", hex: "#FFFFFF" },
  { name: "Ocean Blue", hex: "#3B82F6" },
  { name: "Purple", hex: "#A855F7" },
  { name: "Rose", hex: "#F43F5E" },
  { name: "Copper", hex: "#C47A48" },
  { name: "Gold", hex: "#D4AF37" },
  { name: "Cyan", hex: "#06B6D4" },
  { name: "Orange", hex: "#F97316" },
  { name: "Pink", hex: "#EC4899" },
];

export const DEFAULT_PREFERENCES = {
  accent_color: "#D4AF37",
  theme_mode: "light",
  onboarding_completed: true,
};

export const THEME_CACHE_KEY = "cc_theme_cache";

export function isValidHexColor(value) {
  return typeof value === "string" && /^#[0-9A-Fa-f]{6}$/.test(value.trim());
}

export function normalizeHex(value) {
  if (!isValidHexColor(value)) return DEFAULT_PREFERENCES.accent_color;
  return value.trim().toUpperCase();
}

export function hexToRgb(hex) {
  const clean = normalizeHex(hex).slice(1);
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

export function getRelativeLuminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  const toLinear = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function getContrastColor(hex) {
  return getRelativeLuminance(hex) > 0.45 ? "#09090B" : "#FFFFFF";
}

export function getSafeAccentInk(hex, resolvedTheme) {
  const normalized = normalizeHex(hex);
  if (resolvedTheme === "light" && normalized === "#D4AF37") {
    return "#A1780A";
  }
  const lum = getRelativeLuminance(hex);
  if (resolvedTheme === "light" && lum > 0.78) {
    return "#18181B";
  }
  if (resolvedTheme === "dark" && lum < 0.05) {
    return "#E4E4E7";
  }
  return normalized;
}

export function resolveThemeMode(mode) {
  if (mode === "light" || mode === "dark") return mode;
  if (typeof window !== "undefined" && window.matchMedia) {
    return window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  }
  return "dark";
}

export function buildAccentTokens(accentColor, resolvedTheme) {
  const hex = normalizeHex(accentColor);
  const { r, g, b } = hexToRgb(hex);
  const ink = getSafeAccentInk(hex, resolvedTheme);
  const fg = getContrastColor(hex);
  const isLightWhite = resolvedTheme === "light" && getRelativeLuminance(hex) > 0.85;

  return {
    accentColor: hex,
    accentFg: fg,
    accentInk: ink,
    accentSoft: isLightWhite
      ? "rgba(24, 24, 27, 0.08)"
      : `rgba(${r}, ${g}, ${b}, ${resolvedTheme === "light" ? 0.12 : 0.15})`,
    accentBorder: isLightWhite
      ? "rgba(24, 24, 27, 0.25)"
      : `rgba(${r}, ${g}, ${b}, 0.38)`,
  };
}

export function applyThemeToDocument({ accent_color, theme_mode }, { cache = true } = {}) {
  const resolved = resolveThemeMode(theme_mode);
  const tokens = buildAccentTokens(accent_color, resolved);
  const root = document.documentElement;

  root.setAttribute("data-theme", resolved);
  root.style.setProperty("--accent-color", tokens.accentColor);
  root.style.setProperty("--accent-fg", tokens.accentFg);
  root.style.setProperty("--accent-ink", tokens.accentInk);
  root.style.setProperty("--accent-soft", tokens.accentSoft);
  root.style.setProperty("--accent-border", tokens.accentBorder);

  if (cache) {
    try {
      localStorage.setItem(
        THEME_CACHE_KEY,
        JSON.stringify({
          accent_color: tokens.accentColor,
          theme_mode: theme_mode || "dark",
        })
      );
    } catch {
      // Ignore storage quota issues
    }
  }

  return { resolvedTheme: resolved, tokens };
}

export function clearThemeCache() {
  try {
    localStorage.removeItem(THEME_CACHE_KEY);
  } catch {
    // Ignore
  }
}

export function prefersReducedMotion() {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
