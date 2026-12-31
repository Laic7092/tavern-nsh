import { Text, View } from "nsh";
import { ContextMenu, MenuItem, MenuSeparator } from "nsh/base";
import { currentChat, hasActiveChatRun, selected } from "../../store";
import type { CharacterItem, ChatItem } from "../../types";
import { useChat } from "./context";
import { surface, continuous } from "../../styles";

export function chatContextMenu(
    character: CharacterItem,
    chat: ChatItem,
    trigger: ReturnType<typeof View>,
  ) {
    const session = useChat();
    const menuItemClass =
      "min-h-9 flex-row items-center rounded-control px-3 py-2 text-subhead text-popover-foreground hover:bg-fill-tertiary active:opacity-80";
    const running = hasActiveChatRun(character, chat.file_name);
    const isCurrent =
      selected()?.avatar === character.avatar &&
      currentChat()?.file_name === chat.file_name;
    return (
      <ContextMenu
        testID={`chat-context-menu-${chat.file_name}`}
        trigger={trigger}
        preview={
          <View
            class={`w-72 gap-2 ${surface.card} p-4 shadow-overlay`}
            style={continuous}
          >
            <Text class="text-headline font-semibold text-card-foreground">
              {character.name}
            </Text>
            <Text class="text-footnote text-secondary-label">
              {chat.file_name}
            </Text>
            <Text
              class="text-footnote text-card-foreground"
              style={{ numberOfLines: 3 }}
            >
              {chat.snippet?.trim() || "还没有消息"}
            </Text>
          </View>
        }
        popupClass={`min-w-48 ${surface.popover}`}
        popupStyle={continuous}
        items={[
          { id: "open", label: "打开聊天", disabled: isCurrent },
          { id: "rename", label: "重命名…", disabled: running },
          { id: "duplicate", label: "复制为新聊天", disabled: running },
          { id: "export-json", label: "导出 JSONL" },
          { id: "export-txt", label: "导出 TXT" },
          {
            id: "delete",
            label: "删除聊天…",
            disabled: running,
            destructive: true,
          },
        ]}
        onSelect={(event) => session.actions.runChatMenuAction(character, chat, event.id)}
      >
        <MenuItem
          testID={`chat-menu-open-${chat.file_name}`}
          disabled={isCurrent}
          onSelect={() => session.actions.pickChat(character, chat)}
          class={menuItemClass}
          style={continuous}
        >
          <Text class="text-subhead text-popover-foreground">打开聊天</Text>
        </MenuItem>
        <MenuItem
          testID={`chat-menu-rename-${chat.file_name}`}
          disabled={running}
          onSelect={() => session.actions.runChatMenuAction(character, chat, "rename")}
          class={menuItemClass}
          style={continuous}
        >
          <Text class="text-subhead text-popover-foreground">重命名…</Text>
        </MenuItem>
        <MenuItem
          testID={`chat-menu-duplicate-${chat.file_name}`}
          disabled={running}
          onSelect={() => session.actions.runChatMenuAction(character, chat, "duplicate")}
          class={menuItemClass}
          style={continuous}
        >
          <Text class="text-subhead text-popover-foreground">复制为新聊天</Text>
        </MenuItem>
        <MenuItem
          testID={`chat-menu-export-json-${chat.file_name}`}
          onSelect={() => session.actions.runChatMenuAction(character, chat, "export-json")}
          class={menuItemClass}
          style={continuous}
        >
          <Text class="text-subhead text-popover-foreground">导出 JSONL</Text>
        </MenuItem>
        <MenuItem
          testID={`chat-menu-export-txt-${chat.file_name}`}
          onSelect={() => session.actions.runChatMenuAction(character, chat, "export-txt")}
          class={menuItemClass}
          style={continuous}
        >
          <Text class="text-subhead text-popover-foreground">导出 TXT</Text>
        </MenuItem>
        <MenuSeparator class="my-1 h-(--hairline) bg-separator" />
        <MenuItem
          testID={`chat-menu-delete-${chat.file_name}`}
          disabled={running}
          destructive
          onSelect={() => session.actions.runChatMenuAction(character, chat, "delete")}
          class={`${menuItemClass} data-destructive:text-destructive data-destructive:hover:bg-destructive-soft`}
          style={continuous}
        >
          <Text class="text-subhead text-destructive">删除聊天…</Text>
        </MenuItem>
      </ContextMenu>
    );
  }
