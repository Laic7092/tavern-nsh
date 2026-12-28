import type { IconName } from "./icons";
import {
  closeOverlay,
  openCharacterDetail,
  openPanelSection,
  openSearch,
} from "./store";

/**
 * Single list of jump targets shared by the search overlay quick-jump section.
 * Search-page results are content search; these entries are navigation.
 */
export interface CommandEntry {
  id: string;
  icon: IconName;
  labelKey: string;
  detailKey: string;
  group: "工具" | "页面";
  keywords: string[];
  run: () => void;
}

export const COMMAND_ENTRIES: CommandEntry[] = [
  {
    id: "action-search",
    icon: "search",
    labelKey: "command.search",
    detailKey: "command.searchDetail",
    group: "工具",
    keywords: ["search", "搜索"],
    run: () => openSearch(),
  },
  {
    id: "action-character-detail",
    icon: "person",
    labelKey: "command.characterDetail",
    detailKey: "command.characterDetailDetail",
    group: "工具",
    keywords: ["character", "edit", "角色", "编辑"],
    run: () => openCharacterDetail(),
  },
  {
    id: "page-chat",
    icon: "chat",
    labelKey: "command.chat",
    detailKey: "command.chatDetail",
    group: "页面",
    keywords: ["chat"],
    run: () => closeOverlay(),
  },
  {
    id: "page-library-characters",
    icon: "person",
    labelKey: "command.characters",
    detailKey: "command.charactersDetail",
    group: "页面",
    keywords: ["character", "角色"],
    run: () => openPanelSection("characters"),
  },
  {
    id: "page-library-groups",
    icon: "users",
    labelKey: "command.groups",
    detailKey: "command.groupsDetail",
    group: "页面",
    keywords: ["group", "群聊", "多人"],
    run: () => openPanelSection("characters"),
  },
  {
    id: "page-library-persona",
    icon: "persona",
    labelKey: "command.persona",
    detailKey: "command.personaDetail",
    group: "页面",
    keywords: ["persona", "人设"],
    run: () => openPanelSection("persona"),
  },
  {
    id: "page-library-worldinfo",
    icon: "book",
    labelKey: "command.worldinfo",
    detailKey: "command.worldinfoDetail",
    group: "页面",
    keywords: ["world", "lorebook", "世界书"],
    run: () => openPanelSection("worldinfo"),
  },
  {
    id: "page-library-prompts",
    icon: "puzzle",
    labelKey: "command.prompts",
    detailKey: "command.promptsDetail",
    group: "页面",
    keywords: ["prompt", "提示词"],
    run: () => openPanelSection("ai-format"),
  },
  {
    id: "page-library-quickreplies",
    icon: "bolt",
    labelKey: "command.quickreplies",
    detailKey: "command.quickrepliesDetail",
    group: "页面",
    keywords: ["quick reply", "快捷回复"],
    run: () => openPanelSection("extensions"),
  },
  {
    id: "page-library-regex",
    icon: "wand",
    labelKey: "command.regex",
    detailKey: "command.regexDetail",
    group: "页面",
    keywords: ["regex", "正则"],
    run: () => openPanelSection("extensions"),
  },
  {
    id: "page-settings-model",
    icon: "settings",
    labelKey: "command.model",
    detailKey: "command.modelDetail",
    group: "页面",
    keywords: ["settings", "model", "模型", "我的"],
    run: () => openPanelSection("api-connections"),
  },
  {
    id: "page-settings-appearance",
    icon: "palette",
    labelKey: "command.appearance",
    detailKey: "command.appearanceDetail",
    group: "页面",
    keywords: ["appearance", "theme", "locale", "个性化", "语言", "主题"],
    run: () => openPanelSection("backgrounds"),
  },
  {
    id: "page-settings-media",
    icon: "image",
    labelKey: "command.media",
    detailKey: "command.mediaDetail",
    group: "页面",
    keywords: ["media", "translation", "image", "tts", "翻译", "生图", "语音"],
    run: () => openPanelSection("extensions"),
  },
  {
    id: "page-settings-extensions",
    icon: "puzzle",
    labelKey: "command.extensions",
    detailKey: "command.extensionsDetail",
    group: "页面",
    keywords: ["extensions", "package", "扩展", "主题包"],
    run: () => openPanelSection("extensions"),
  },
  {
    id: "page-settings-data",
    icon: "drive",
    labelKey: "command.data",
    detailKey: "command.dataDetail",
    group: "页面",
    keywords: ["backup", "备份", "数据", "我的"],
    run: () => openPanelSection("user-settings"),
  },
];

export function runCommandEntry(id: string): void {
  const entry = COMMAND_ENTRIES.find((item) => item.id === id);
  if (!entry) return;
  entry.run();
}
