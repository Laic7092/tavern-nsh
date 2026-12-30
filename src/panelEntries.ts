import type { IconName } from "./icons";
import type { PanelSection } from "./store";

export interface PanelEntry {
  section: PanelSection;
  labelKey: string;
  icon: IconName;
}

/** The nine SillyTavern top-level tabs, in their original order. */
export const PANEL_ENTRIES: PanelEntry[] = [
  {
    section: "ai-config",
    labelKey: "panel.aiConfig",
    icon: "settings",
  },
  {
    section: "api-connections",
    labelKey: "panel.apiConnections",
    icon: "cloud",
  },
  {
    section: "ai-format",
    labelKey: "panel.aiFormat",
    icon: "prompt",
  },
  {
    section: "worldinfo",
    labelKey: "panel.worldinfo",
    icon: "book",
  },
  {
    section: "user-settings",
    labelKey: "panel.userSettings",
    icon: "persona",
  },
  {
    section: "backgrounds",
    labelKey: "panel.backgrounds",
    icon: "palette",
  },
  {
    section: "extensions",
    labelKey: "panel.extensions",
    icon: "puzzle",
  },
  {
    section: "persona",
    labelKey: "panel.persona",
    icon: "persona",
  },
  {
    section: "characters",
    labelKey: "panel.characters",
    icon: "person",
  },
];

