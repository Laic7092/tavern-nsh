import type { IconName } from "./icons";
import type { PanelSection } from "./store";

export interface PanelEntry {
  section: PanelSection;
  labelKey: string;
  detailKey: string;
  icon: IconName;
}

/** The nine SillyTavern top-level tabs, in their original order. */
export const PANEL_ENTRIES: PanelEntry[] = [
  {
    section: "ai-config",
    labelKey: "panel.aiConfig",
    detailKey: "panel.aiConfigDetail",
    icon: "settings",
  },
  {
    section: "api-connections",
    labelKey: "panel.apiConnections",
    detailKey: "panel.apiConnectionsDetail",
    icon: "cloud",
  },
  {
    section: "ai-format",
    labelKey: "panel.aiFormat",
    detailKey: "panel.aiFormatDetail",
    icon: "prompt",
  },
  {
    section: "worldinfo",
    labelKey: "panel.worldinfo",
    detailKey: "panel.worldinfoDetail",
    icon: "book",
  },
  {
    section: "user-settings",
    labelKey: "panel.userSettings",
    detailKey: "panel.userSettingsDetail",
    icon: "persona",
  },
  {
    section: "backgrounds",
    labelKey: "panel.backgrounds",
    detailKey: "panel.backgroundsDetail",
    icon: "palette",
  },
  {
    section: "extensions",
    labelKey: "panel.extensions",
    detailKey: "panel.extensionsDetail",
    icon: "puzzle",
  },
  {
    section: "persona",
    labelKey: "panel.persona",
    detailKey: "panel.personaDetail",
    icon: "persona",
  },
  {
    section: "characters",
    labelKey: "panel.characters",
    detailKey: "panel.charactersDetail",
    icon: "person",
  },
];

