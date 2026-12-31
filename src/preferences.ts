import { signal, setTheme, type Theme } from "nsh";
import { Tavern } from "tavern-nsh-native";
import type { UserPreferences } from "./types";
import { messageOf } from "./errors";
import appTheme from "../theme.json";

export const DEFAULT_PREFERENCES: UserPreferences = JSON.parse(
  Tavern.preferencesDefaults(),
) as UserPreferences;

export const preferences = signal<UserPreferences>(DEFAULT_PREFERENCES);
export const preferencesError = signal("");
export const preferencesNotice = signal("");
export const preferencesSaving = signal(false);


export async function loadPreferences(): Promise<UserPreferences> {
  try {
    const next = JSON.parse(await Tavern.getPreferences()) as UserPreferences;
    preferences.set(next);
    return next;
  } catch (error) {
    preferencesError.set(`读取偏好设置失败：${messageOf(error)}`);
    return preferences();
  }
}

export async function updatePreferences(
  patch: Partial<UserPreferences>,
): Promise<UserPreferences | null> {
  try {
    preferencesError.set("");
    preferencesNotice.set("");
    preferencesSaving.set(true);
    const next = JSON.parse(
      await Tavern.savePreferences(JSON.stringify(patch)),
    ) as UserPreferences;
    preferences.set(next);
    return next;
  } catch (error) {
    preferencesError.set(`保存偏好设置失败：${messageOf(error)}`);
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
  // iOS system colors from HIG (light / dark): blue, green, pink, orange.
  ocean: { light: "#0088FF", dark: "#0091FF" },
  forest: { light: "#34C759", dark: "#30D158" },
  rose: { light: "#FF2D55", dark: "#FF375F" },
  amber: { light: "#FF8D28", dark: "#FF9230" },
};

const BASE_THEME = appTheme as Theme;

function buildTheme(light: string, dark: string): Theme {
  const vars = (color: string) => ({
    primary: color,
    "primary-foreground": contrastForeground(color),
    ring: color,
    "sidebar-primary": color,
    "sidebar-primary-foreground": contrastForeground(color),
    "sidebar-ring": color,
  });
  const base = BASE_THEME.cssVars;
  return {
    cssVars: {
      theme: base.theme,
      light: { ...base.light, ...vars(light) },
      dark: { ...base.dark, ...vars(dark) },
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
      return "rounded-avatar";
    case "square":
      return "rounded-avatar-square";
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

