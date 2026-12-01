/**
 * Single source of truth for QuickBite ETA warm editorial design tokens.
 * Feeds Tailwind CSS variables, MapLibre styling, Recharts, and SVG diagrams.
 */

export type ThemeName = "light" | "dark";
export type ThemePreference = ThemeName | "auto";

export interface PaletteTokens {
  background: string;
  surface: string;
  panel: string;
  border: string;
  text: string;
  secondary: string;
  muted: string;
  accent: string;
  accentHover: string;
  accentPressed: string;
  accentText: string; // WCAG AA darkened coral for small text on light/surface
  accentTint: string;
  onAccent: string;
  success: string;
  successBg: string;
  warning: string;
  warningText: string;
  warningBg: string;
}

export const PALETTE: Record<ThemeName, PaletteTokens> = {
  light: {
    background: "#FAF9F6",
    surface: "#FFFFFF",
    panel: "#F3F0EA",
    border: "#EAE7E2",
    text: "#20201E",
    secondary: "#57534E",
    muted: "#706B63",
    accent: "#C74326",
    accentHover: "#B5381D",
    accentPressed: "#9E2E16",
    accentText: "#B93B20", // >= 5.3:1 on #FFFFFF and #FAF9F6
    accentTint: "#FDF0ED",
    onAccent: "#FFFFFF",
    success: "#1D6E4A", // >= 5.3:1 on #EAF5F0 and #FFFFFF
    successBg: "#EAF5F0",
    warning: "#D99A31",
    warningText: "#7C5205", // >= 5.8:1 on #FBF3DE
    warningBg: "#FBF3DE",
  },
  dark: {
    background: "#141412",
    surface: "#1C1C19",
    panel: "#24231F",
    border: "#2F2E2A",
    text: "#F5F3EE",
    secondary: "#B8B3AA",
    muted: "#948F86",
    accent: "#C74326",
    accentHover: "#B5381D",
    accentPressed: "#9E2E16",
    accentText: "#FF927A",
    accentTint: "#2E1A16",
    onAccent: "#FFFFFF",
    success: "#3FB580",
    successBg: "#132920",
    warning: "#D99A31",
    warningText: "#F2C063",
    warningBg: "#2B2211",
  },
} as const;

export const TYPOGRAPHY = {
  fontFamily: "'Inter Variable', 'Inter', system-ui, -apple-system, sans-serif",
  scalePx: [12, 14, 16, 20, 28, 44] as const,
} as const;

export const MOTION_TOKENS = {
  durationFastSec: 0.12,
  durationBaseSec: 0.2,
  durationSlowSec: 0.32,
  ease: [0.22, 1, 0.36, 1] as const,
  staggerSec: 0.025,
  staggerMaxItems: 6,
} as const;
