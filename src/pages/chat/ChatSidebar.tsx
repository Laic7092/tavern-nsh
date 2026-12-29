import { List, Text, token, View } from "nsh";
import { Button, ContextMenu, Input, MenuItem, MenuSeparator } from "nsh/base";
import { ActionButton, EmptyState, MoreMenu } from "../../components/ui";
import { CharacterAvatar } from "../../components/CharacterAvatar";
import { AppIcon } from "../../icons";
import { t } from "../../i18n";
import { isCompact, usesSystemHeader } from "../../adaptation";
import {
  chatTargets,
  currentChat,
  importChat,
  isGroupCharacter,
  selected,
  openPanel,
  openSearch,
  sending,
} from "../../store";
import type { CharacterItem, ChatItem } from "../../types";
import { chatContextMenu } from "./ChatListMenu";
import { chatDisplayName } from "../chatText";
import { useChat } from "./context";
import type { SidebarListRow } from "./chatModel";

export function ChatSidebar() {
  const session = useChat();
    const sidebarView = (
    <View testID="chat-sidebar" class="flex-1 flex-col">
      {!isCompact() ? (
        <View
          testID="chat-sidebar-header"
          class="flex-row items-center gap-2 border-b border-border bg-card px-3 py-2.5"
        >
          <Text class="flex-1 text-sm font-semibold text-card-foreground">
            {usesSystemHeader() ? "侧栏" : t("shell.chat")}
          </Text>
          <ActionButton
            testID="toggle-sidebar"
            label="收起"
            icon="sidebar"
            tone="ghost"
            accessibilityLabel="收起侧栏"
            selected={true}
            expanded={true}
            onPress={() => session.ui.sidebarCollapsed.set(true)}
          />
        </View>
      ) : null}
      {session.ui.chatQuery().trim() === "" ? (
        <Each
          of={session.data.recentChat() ? [session.data.recentChat()!] : []}
          key={(entry) => `${entry.character.avatar}:${entry.chat.file_name}`}
        >
          {(entry) =>
            isCompact() ? (
              <View class="px-3 pt-3 pb-1">
                <View
                  testID="continue-chat-card"
                  role="button"
                  disabled={sending()}
                  accessibilityLabel={`继续上次对话：${entry().character.name}`}
                  onPress={() => session.actions.pickChat(entry().character, entry().chat)}
                  class="gap-3 rounded-2xl border border-border bg-card p-4 active:opacity-85 disabled:opacity-50"
                >
                  <View class="flex-row items-center gap-3">
                    <CharacterAvatar character={entry().character} size={52} />
                    <View class="flex-1 gap-0.5">
                      <Text class="text-xs font-medium text-muted-foreground">
                        继续上次对话
                      </Text>
                      <Text
                        class="text-base font-semibold text-card-foreground"
                        style={{ numberOfLines: 1 }}
                      >
                        {entry().character.name}
                      </Text>
                    </View>
                    <Text class="text-lg text-primary">→</Text>
                  </View>
                  {entry().chat.last_message ? (
                    <View class="rounded-xl bg-muted px-3 py-2.5">
                      <Text
                        class="text-sm text-card-foreground"
                        style={{ numberOfLines: 2 }}
                      >
                        {`上次：${entry().chat.last_message}`}
                      </Text>
                    </View>
                  ) : null}
                  <Text
                    class="text-xs text-muted-foreground"
                    style={{ numberOfLines: 1 }}
                  >
                    {`${entry().chat.chat_items} 条消息 · ${chatDisplayName(entry().chat.file_name)}`}
                  </Text>
                </View>
              </View>
            ) : (
              <View class="px-3 pt-3 pb-1">
                <View
                  testID="continue-chat-card"
                  role="button"
                  disabled={sending()}
                  accessibilityLabel={`继续上次对话：${entry().character.name}`}
                  onPress={() => session.actions.pickChat(entry().character, entry().chat)}
                  class="flex-row items-center gap-3 rounded-xl border border-border bg-muted/60 px-3 py-2.5 active:opacity-85 disabled:opacity-50"
                >
                  <CharacterAvatar character={entry().character} size={36} />
                  <View class="flex-1 gap-0.5">
                    <Text class="text-[11px] text-muted-foreground">
                      继续上次对话
                    </Text>
                    <Text
                      class="text-sm font-medium text-card-foreground"
                      style={{ numberOfLines: 1 }}
                    >
                      {entry().character.name}
                    </Text>
                    {entry().chat.last_message ? (
                      <Text
                        class="text-xs text-muted-foreground"
                        style={{ numberOfLines: 1 }}
                      >
                        {`上次：${entry().chat.last_message}`}
                      </Text>
                    ) : null}
                  </View>
                  <Text class="text-xs font-medium text-primary">
                    继续 ›
                  </Text>
                </View>
              </View>
            )
          }
        </Each>
      ) : null}

      {chatTargets().length > 0 ? (
        <View class="px-3 pb-2 pt-2">
          <Input
            testID="chat-search"
            accessibilityLabel={t("chat.searchChats")}
            value={session.ui.chatQuery()}
            placeholder={t("chat.searchPlaceholder")}
            onChange={(event: { value: string }) =>
              session.ui.chatQuery.set(event.value)
            }
            class="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
          />
        </View>
      ) : null}

      <View testID="chat-list" class="flex-1 flex-col">
        {chatTargets().length > 0 && session.ui.chatQuery().trim() !== "" ? (
          <List
            testID="chat-search-list"
            each={session.data.filteredChats()}
            keyExtractor={(entry) =>
              `${entry.character.avatar}:${entry.chat.file_name}`
            }
            estimatedItemSize={78}
            class="flex-1"
            contentClass="gap-1 px-2 pb-4"
            empty={
              <Text class="px-2 py-3 text-xs text-muted-foreground">
                {session.data.visibleChatCount() === 0 ? "还没有聊天" : "没有匹配的聊天"}
              </Text>
            }
          >
            {(entry) =>
              chatContextMenu(
                entry().character,
                entry().chat,
                <View
                  testID={`chat-row-${entry().chat.file_name}`}
                  role="button"
                  disabled={sending()}
                  accessibilityLabel={`${entry().chat.file_name}，${entry().chat.chat_items} 条消息`}
                  accessibilityState={{
                    selected: !isCompact() && entry().current,
                  }}
                  onPress={() => session.actions.pickChat(entry().character, entry().chat)}
                  class={`flex-row items-center gap-3 px-2 py-2.5 disabled:opacity-50 ${
                    !isCompact() && entry().current
                      ? "rounded-xl bg-muted"
                      : ""
                  }`}
                >
                  <CharacterAvatar character={entry().character} size={40} />
                  <View class="flex-1 gap-0.5">
                    <Text
                      class="text-sm font-medium text-card-foreground"
                      style={{ numberOfLines: 1 }}
                    >
                      {chatDisplayName(entry().chat.file_name)}
                    </Text>
                    <Text
                      class="text-xs text-muted-foreground"
                      style={{ numberOfLines: 1 }}
                    >
                      {entry().character.name}
                    </Text>
                    {entry().path.includes(" / ") ? (
                      <Text
                        testID={`chat-path-${entry().chat.file_name}`}
                        class="text-xs text-muted-foreground"
                        style={{ numberOfLines: 1 }}
                      >
                        {entry().path}
                      </Text>
                    ) : null}
                    <Text
                      class="text-xs text-muted-foreground"
                      style={{ numberOfLines: 1 }}
                    >
                      {entry().chat.chat_items} 条 ·{" "}
                      {entry().chat.last_message}
                    </Text>
                    {entry().chat.snippet ? (
                      <Text
                        testID={`chat-snippet-${entry().chat.file_name}`}
                        class="text-xs text-muted-foreground"
                        style={{ numberOfLines: 2 }}
                      >
                        {entry().chat.snippet}
                      </Text>
                    ) : null}
                  </View>
                  <Text class="text-xs text-muted-foreground">›</Text>
                </View>,
              )
            }
          </List>
        ) : chatTargets().length === 0 ? (
          <EmptyState
            icon="person"
            title="还没有角色"
            class="flex-1"
          />
        ) : (
          <List
            testID="chat-targets-list"
            each={session.data.sidebarRows()}
            keyExtractor={(row) => row.key}
            estimatedItemSize={60}
            class="flex-1"
            contentClass="gap-1 px-2 pb-4"
          >
            {(item) => (
              <View>
                <If when={item().kind === "character"}>
                  {() => {
                    const data = () =>
                      item() as Extract<SidebarListRow, { kind: "character" }>;
                    const character = () => data().character;
                    const active = () => data().active;
                    const expanded = () => data().expanded;
                    const count = () => data().count;
                    return (
                      <View
                        testID={`character-row-${character().name}`}
                        role="button"
                        disabled={sending()}
                        accessibilityLabel={`角色 ${character().name}，${count()} 个会话`}
                        accessibilityState={{
                          selected: active(),
                          expanded: expanded(),
                        }}
                        onPress={() => session.actions.focusCharacter(character())}
                        class={`flex-row items-center gap-3 rounded-xl px-2 py-2 active:opacity-80 disabled:opacity-50 ${
                          active() ? "bg-muted" : "bg-transparent"
                        }`}
                      >
                        <CharacterAvatar character={character()} size={36} />
                        <View class="flex-1 gap-0.5">
                          <Text
                            class="text-sm font-medium text-card-foreground"
                            style={{ numberOfLines: 1 }}
                          >
                            {isGroupCharacter(character())
                              ? `群聊 · ${character().name}`
                              : character().name}
                          </Text>
                          <Text
                            class="text-xs text-muted-foreground"
                            style={{ numberOfLines: 1 }}
                          >
                            {count()} 个会话
                          </Text>
                        </View>
                        {active() ? (
                          <View class="flex-row items-center gap-1">
                            <ActionButton
                              testID="import-chat"
                              label={t("chat.import")}
                              tone="ghost"
                              disabled={sending()}
                              class="h-7 px-2"
                              onPress={() => {
                                session.ui.editingIndex.set(-1);
                                if (isCompact()) session.ui.contextOpen.set(false);
                                void importChat();
                              }}
                            />
                            <ActionButton
                              testID="new-chat"
                              label={t("chat.newChat")}
                              tone="primary"
                              disabled={sending()}
                              class="h-7 px-2"
                              onPress={() => session.actions.beginNewChatWith(character())}
                            />
                          </View>
                        ) : null}
                        <Text class="text-xs text-muted-foreground">
                          {expanded() ? "▾" : "▸"}
                        </Text>
                      </View>
                    );
                  }}
                </If>
                <If when={item().kind === "empty"}>
                  {() => {
                    const character = () =>
                      (item() as Extract<SidebarListRow, { kind: "empty" }>)
                        .character;
                    return (
                      <View
                        testID={`character-sessions-${character().name}`}
                        class="ml-4 border-l border-border pl-2"
                      >
                        <View class="items-center gap-2 px-2 py-4">
                          <Text class="text-xs text-muted-foreground">
                            这个角色还没有会话
                          </Text>
                        </View>
                      </View>
                    );
                  }}
                </If>
                <If when={item().kind === "session"}>
                  {() => {
                    const data = () =>
                      item() as Extract<SidebarListRow, { kind: "session" }>;
                    const chatRow = () => data().row;
                    return (
                      <View class="ml-4 border-l border-border pl-2">
                        <View
                          testID={
                            data().first
                              ? `character-sessions-${data().groupName}`
                              : undefined
                          }
                        >
                          {chatContextMenu(
                            chatRow().character,
                            chatRow().chat,
                            <View
                              class={`flex-row items-center gap-1 rounded-xl px-1.5 py-2.5 ${
                                !isCompact() && chatRow().current
                                  ? "bg-card"
                                  : ""
                              }`}
                              style={{
                                paddingLeft: 4 + chatRow().depth * 12,
                              }}
                            >
                              {chatRow().childCount > 0 ? (
                                <ActionButton
                                  testID={`chat-toggle-${chatRow().chat.file_name}`}
                                  label={chatRow().expanded ? "▾" : "▸"}
                                  tone="ghost"
                                  accessibilityLabel={
                                    chatRow().expanded
                                      ? "折叠子分支"
                                      : "展开子分支"
                                  }
                                  class="h-6 px-1.5"
                                  onPress={() =>
                                    session.actions.toggleChatExpanded(
                                      chatRow().character,
                                      chatRow().chat.file_name,
                                    )
                                  }
                                />
                              ) : (
                                <View style={{ width: 18 }} />
                              )}
                              <View
                                testID={`chat-row-${chatRow().chat.file_name}`}
                                role="button"
                                disabled={sending()}
                                accessibilityLabel={`${chatRow().chat.file_name}，${chatRow().chat.chat_items} 条消息`}
                                accessibilityState={{
                                  selected: !isCompact() && chatRow().current,
                                }}
                                onPress={() =>
                                  session.actions.pickChat(chatRow().character, chatRow().chat)
                                }
                                class="flex-1 gap-0.5 disabled:opacity-50"
                              >
                                <Text
                                  class={`text-sm text-card-foreground ${
                                    !isCompact() && chatRow().current
                                      ? "font-semibold"
                                      : "font-medium"
                                  }`}
                                  style={{ numberOfLines: 1 }}
                                >
                                  {chatDisplayName(chatRow().chat.file_name)}
                                </Text>
                                <Text
                                  class="text-xs text-muted-foreground"
                                  style={{ numberOfLines: 1 }}
                                >
                                  {chatRow().chat.chat_items} 条 ·{" "}
                                  {chatRow().chat.last_message}
                                </Text>
                                {chatRow().chat.parent_id ? (
                                  <Text
                                    class="text-xs text-muted-foreground"
                                    style={{ numberOfLines: 1 }}
                                  >
                                    分支 · 从第{" "}
                                    {(chatRow().chat.branch_index ?? 0) + 1} 条
                                    {chatRow().chat.branch_label
                                      ? ` · ${chatRow().chat.branch_label}`
                                      : ""}
                                  </Text>
                                ) : null}
                                {chatRow().childCount > 0 ? (
                                  <Text
                                    testID={`chat-child-count-${chatRow().chat.file_name}`}
                                    class="text-xs text-muted-foreground"
                                  >
                                    {chatRow().expanded
                                      ? `子分支 ${chatRow().childCount}`
                                      : `子分支 ${chatRow().childCount}（已折叠）`}
                                  </Text>
                                ) : null}
                                {chatRow().chat.snippet ? (
                                  <Text
                                    testID={`chat-snippet-${chatRow().chat.file_name}`}
                                    class="text-xs text-muted-foreground"
                                    style={{ numberOfLines: 2 }}
                                  >
                                    {chatRow().chat.snippet}
                                  </Text>
                                ) : null}
                              </View>
                              {chatRow().current ? (
                                <MoreMenu
                                  testID="chat-more"
                                  accessibilityLabel="聊天管理"
                                  tone="ghost"
                                  class="h-7 px-2"
                                  items={[
                                    {
                                      id: "rename",
                                      label: "重命名聊天",
                                      testID: "rename-chat",
                                      disabled: sending(),
                                    },
                                    {
                                      id: "duplicate",
                                      label: "复制为新聊天",
                                      testID: "duplicate-chat",
                                      disabled: sending(),
                                    },
                                    {
                                      id: "checkpoints",
                                      label: "检查点",
                                      testID: "open-checkpoints",
                                      disabled: sending(),
                                    },
                                    {
                                      id: "export-json",
                                      label: "导出 JSONL",
                                      testID: "export-chat",
                                    },
                                    {
                                      id: "export-txt",
                                      label: "导出 TXT",
                                      testID: "export-chat-txt",
                                    },
                                    {
                                      id: "delete",
                                      label: "删除聊天",
                                      testID: "delete-chat",
                                      destructive: true,
                                      disabled: sending(),
                                    },
                                  ]}
                                  onSelect={(id) => session.actions.runChatManageAction(id)}
                                />
                              ) : null}
                            </View>,
                          )}
                        </View>
                      </View>
                    );
                  }}
                </If>
              </View>
            )}
          </List>
        )}
      </View>
      {!isCompact() && !session.ui.sidebarCollapsed() ? (
        <View
          testID="chat-sidebar-global"
          class="gap-1 border-t border-border bg-card p-2"
        >
          <Button
            testID="open-search"
            accessibilityLabel={t("shell.search")}
            onPress={() => openSearch()}
            class="w-full flex-row items-center gap-2.5 rounded-lg px-2.5 py-2 active:opacity-80"
          >
            <AppIcon name="search" size={16} color={token("muted-foreground")} />
            <Text class="text-xs font-medium text-card-foreground">
              {t("shell.search")}
            </Text>
          </Button>
          <Button
            testID="open-panel"
            accessibilityLabel={t("shell.panel")}
            onPress={() => openPanel()}
            class="w-full flex-row items-center gap-2.5 rounded-lg px-2.5 py-2 active:opacity-80"
          >
            <AppIcon name="books" size={16} color={token("muted-foreground")} />
            <Text class="text-xs font-medium text-card-foreground">
              {t("shell.panel")}
            </Text>
          </Button>
        </View>
      ) : null}
    </View>
  );


  return sidebarView;
}
