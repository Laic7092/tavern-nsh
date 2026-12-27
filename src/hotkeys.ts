import type { UserPreferences } from "./types";

export interface HotkeyAction {
  id: string;
  labelKey: string;
  defaultKeys: string;
}

export const HOTKEY_ACTIONS: HotkeyAction[] = [
  { id: "search", labelKey: "hotkeys.action.search", defaultKeys: "mod+k" },
  { id: "manage", labelKey: "hotkeys.action.manage", defaultKeys: "mod+2" },
  { id: "settings", labelKey: "hotkeys.action.settings", defaultKeys: "mod+3" },
  { id: "closeOverlay", labelKey: "hotkeys.action.closeOverlay", defaultKeys: "mod+1" },
];

export function resolveHotkeys(prefs: UserPreferences): Record<string, string> {
  const overrides = new Map(
    (prefs.hotkeys ?? []).map((entry) => [entry.id, entry.keys.trim()]),
  );
  const output: Record<string, string> = {};
  for (const action of HOTKEY_ACTIONS) {
    const keys = overrides.get(action.id) ?? action.defaultKeys;
    if (keys) output[action.id] = keys;
  }
  return output;
}
