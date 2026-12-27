import { signal, setTheme, type Theme } from "nsh";
import { Tavern } from "tavern-nsh-native";
import type { UserPreferences } from "./types";

export const DEFAULT_PREFERENCES: UserPreferences = {
  locale: "zh",
  chat_width: "standard",
  message_density: "comfortable",
  show_timestamps: false,
  avatar_shape: "circle",
  avatar_size: "md",
  accent_preset: "default",
  custom_accent: null,
  active_theme_package: null,
  translation_target_language: "中文",
};

export const preferences = signal<UserPreferences>({ ...DEFAULT_PREFERENCES });
export const preferencesError = signal("");
export const preferencesNotice = signal("");
export const preferencesSaving = signal(false);

function errorText(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return String(error).replace(/^Error:\s*/, "");
}

function normalizePreferences(raw: Partial<UserPreferences> | null): UserPreferences {
  const merged = { ...DEFAULT_PREFERENCES, ...(raw ?? {}) };
  if (merged.locale !== "en") merged.locale = "zh";
  return merged;
}

export async function loadPreferences(): Promise<UserPreferences> {
  try {
    const raw = JSON.parse(await Tavern.getPreferences()) as Partial<UserPreferences>;
    const next = normalizePreferences(raw);
    preferences.set(next);
    return next;
  } catch (error) {
    preferencesError.set(`读取偏好设置失败：${errorText(error)}`);
    return preferences();
  }
}

export async function updatePreferences(
  patch: Partial<UserPreferences>,
  successMessage = "",
): Promise<UserPreferences | null> {
  try {
    preferencesError.set("");
    preferencesNotice.set("");
    preferencesSaving.set(true);
    const raw = JSON.parse(
      await Tavern.savePreferences(JSON.stringify(patch)),
    ) as Partial<UserPreferences>;
    const next = normalizePreferences(raw);
    preferences.set(next);
    if (successMessage) preferencesNotice.set(successMessage);
    return next;
  } catch (error) {
    preferencesError.set(`保存偏好设置失败：${errorText(error)}`);
    return null;
  } finally {
    preferencesSaving.set(false);
  }
}

function contrastForeground(hex: string): string {
  const raw = hex.replace("#", "");
  if (raw.length !== 6) return "#ffffff";
  const red = parseInt(raw.slice(0, 2), 16) / 255;
  const green = parseInt(raw.slice(2, 4), 16) / 255;
  const blue = parseInt(raw.slice(4, 6), 16) / 255;
  const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  return luminance > 0.62 ? "#0a0a0a" : "#ffffff";
}

interface AccentColors {
  light: string;
  dark: string;
}

const ACCENT_PRESETS: Record<string, AccentColors> = {
  ocean: { light: "#0369a1", dark: "#38bdf8" },
  forest: { light: "#15803d", dark: "#4ade80" },
  rose: { light: "#be123c", dark: "#fb7185" },
  amber: { light: "#b45309", dark: "#fbbf24" },
};

function buildTheme(light: string, dark: string): Theme {
  const vars = (color: string) => ({
    primary: color,
    "primary-foreground": contrastForeground(color),
    ring: color,
    "sidebar-primary": color,
    "sidebar-primary-foreground": contrastForeground(color),
    "sidebar-ring": color,
  });
  return {
    cssVars: {
      light: vars(light),
      dark: vars(dark),
    },
  };
}

export function accentThemeFor(prefs: UserPreferences): Theme | null {
  if (prefs.accent_preset === "custom") {
    const color = (prefs.custom_accent ?? "").trim();
    if (/^#[0-9a-fA-F]{6}$/.test(color)) {
      return buildTheme(color.toLowerCase(), color.toLowerCase());
    }
    return null;
  }
  const preset = ACCENT_PRESETS[prefs.accent_preset];
  if (!preset) return null;
  return buildTheme(preset.light, preset.dark);
}

export function applyAccentTheme(prefs: UserPreferences) {
  const theme = accentThemeFor(prefs);
  setTheme(theme);
}

export function avatarShapeClass(): string {
  switch (preferences().avatar_shape) {
    case "rounded":
      return "rounded-2xl";
    case "square":
      return "rounded-md";
    default:
      return "rounded-full";
  }
}

export function messageAvatarSize(): number {
  switch (preferences().avatar_size) {
    case "sm":
      return 24;
    case "lg":
      return 40;
    default:
      return 30;
  }
}

export function chatWidthStyle(): { maxWidth?: number } {
  switch (preferences().chat_width) {
    case "wide":
      return { maxWidth: 1120 };
    case "full":
      return { maxWidth: undefined };
    default:
      return { maxWidth: 880 };
  }
}

export function compactMessages(): boolean {
  return preferences().message_density === "compact";
}
