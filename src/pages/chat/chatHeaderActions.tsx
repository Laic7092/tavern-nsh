import { computed } from "nsh";
import { HeaderToolbar, type HeaderAction } from "../../headerActions";
import { PANEL_ENTRIES } from "../../panelEntries";
import {
  activeBuiltinAssistantMode,
  builtinAssistantCharacter,
  config,
  currentChat,
  openActiveBuiltinAssistant,
  openBuiltinAssistant,
  openPanelSection,
  page,
  selected,
  sending,
} from "../../store";
import type { PanelSection } from "../../store";
import { isCompact } from "../../adaptation";
import { t } from "../../i18n";
import { nextBuiltinAssistantMode } from "../../roxy";
import { isBlockEntry } from "./chatModel";

export function createChatHeaderActions(deps: {
  selectConversationContext: () => void;
}) {
  const modelReady = () => config().base_url !== "" && config().model !== "";

  const canRegenerate = computed(() => {
    const chat = currentChat();
    const messages = (chat?.messages ?? []).filter(
      (message) => !isBlockEntry(message),
    );
    return (
      !sending() &&
      messages.length > 0 &&
      !messages[messages.length - 1].is_user
    );
  });

  const globalOverlayActions = (): HeaderAction[] => {
    if (page() !== "chat") return [];
    return [
      {
        key: "open-panel",
        testID: "open-panel",
        label: t("shell.panel"),
        icon: "more" as const,
        menu: PANEL_ENTRIES.map((entry) => ({
          id: entry.section,
          label: t(entry.labelKey),
          testID: `panel-entry-${entry.section}`,
          icon: entry.icon,
        })),
        onSelect: (id) => openPanelSection(id as PanelSection),
      },
    ];
  };

  const chatListActions = (): HeaderAction[] => [
    ...(builtinAssistantCharacter()
      ? [
          {
            key: "assistant",
            testID: "assistant-entry",
            label: "打开内置角色",
            icon: "sparkles" as const,
            avatar: builtinAssistantCharacter()!,
            onPress: () => void openActiveBuiltinAssistant(),
          },
        ]
      : []),
    ...(isCompact() ? globalOverlayActions() : []),
  ];

  const assistantModeActions = (): HeaderAction[] => {
    const current = activeBuiltinAssistantMode();
    const next = current ? nextBuiltinAssistantMode(current) : null;
    if (!next) return [];
    return [
      {
        key: "assistant-mode",
        testID: `assistant-mode-${next.key}`,
        label: `切换到 ${next.name} 模式`,
        icon: "switch" as const,
        onPress: () => void openBuiltinAssistant(next),
      },
    ];
  };

  const chatHeaderActions = (): HeaderAction[] => [
    ...assistantModeActions(),
    ...(!modelReady()
      ? [
          {
            key: "configure-model",
            testID: "configure-model",
            label: t("chat.configureModel"),
            icon: "settings" as const,
            onPress: () => {
              openPanelSection("api-connections");
            },
          },
        ]
      : []),
    ...(selected()
      ? [
          {
            key: "chat-context",
            testID: "chat-context",
            label: t("chat.context"),
            icon: "info" as const,
            onPress: deps.selectConversationContext,
          },
        ]
      : []),
  ];

  const chatHeaderRight = () => <HeaderToolbar actions={chatHeaderActions} />;
  return { canRegenerate, chatListActions, chatHeaderActions, chatHeaderRight };
}
