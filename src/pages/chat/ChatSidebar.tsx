import { colorScheme, List, Scroll, signal, Text, token, View } from "nsh";
import { Button, Input, Toolbar } from "nsh/base";
import { ActionButton, EmptyState, MoreMenu } from "../../components/ui";
import { CharacterAvatar } from "../../components/CharacterAvatar";
import { SessionGallery } from "../../components/SessionGallery";
import { NewChatComposer } from "../../components/NewChatComposer";
import { AppIcon } from "../../icons";
import { t } from "../../i18n";
import { isCompact, usesSystemHeader } from "../../adaptation";
import {
  allChats,
  chatTargets,
  currentChat,
  importChat,
  openActiveBuiltinAssistant,
  builtinAssistantCharacter,
  selected,
  openPanel,
  sending,
} from "../../store";
import type { CharacterChatEntry } from "../../store";
import { chatContextMenu } from "./ChatListMenu";
import { chatDisplayName, relativeTime } from "../chatText";
import { useChat } from "./context";
import type { SidebarListRow } from "./chatModel";
import { chrome, control, layout, surface, type } from "../../styles";

function SearchField(props: {
  value: () => string;
  onChange: (value: string) => void;
  testID?: string;
}) {
  return (
    <View class="h-10 flex-row items-center gap-2 rounded-control bg-fill-tertiary px-3">
      <AppIcon name="search" size={16} color={token("secondary-label")} />
      <Input
        testID={props.testID}
        accessibilityLabel="搜索会话"
        value={props.value()}
        placeholder="搜索角色或会话"
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        ios={{ keyboardAppearance: colorScheme() }}
        onChange={(event: { value: string }) => props.onChange(event.value)}
        class="flex-1 border-0 bg-transparent px-0 py-0 text-body text-foreground"
      />
      <If when={props.value().length > 0}>
        <Button
          accessibilityLabel="清除搜索"
          onPress={() => props.onChange("")}
          class="h-6 w-6 items-center justify-center rounded-full bg-fill-secondary active:opacity-60"
        >
          <AppIcon name="close" size={11} color={token("secondary-label")} />
        </Button>
      </If>
    </View>
  );
}

function SearchResultRow(props: {
  entry: () => CharacterChatEntry;
  onPress: (entry: CharacterChatEntry) => void;
}) {
  const title = () => chatDisplayName(props.entry().chat.file_name);
  const time = () => relativeTime(props.entry().chat.last_message_date);
  const active = () =>
    currentChat()?.file_name === props.entry().chat.file_name;
  return (
    <Button
      testID={`chat-row-${props.entry().chat.file_name}`}
      accessibilityLabel={`${props.entry().character.name} · ${title()}`}
      selected={active()}
      onPress={() => props.onPress(props.entry())}
      class={`w-full flex-row items-center gap-3 rounded-card px-3 py-2.5 active:opacity-75 ${
        active() ? "bg-selection" : "bg-card"
      }`}
    >
      <CharacterAvatar
        character={props.entry().character}
        size={42}
        class="rounded-control"
      />
      <View class="flex-1 gap-0.5">
        <Text
          class={`${type.headline} text-card-foreground`}
          style={{ numberOfLines: 1 }}
        >
          {props.entry().character.name}
        </Text>
        <Text
          class={`${type.footnote} text-secondary-label`}
          style={{ numberOfLines: 1 }}
        >
          {title()}
        </Text>
      </View>
      {time() ? (
        <Text class={`${type.caption2} text-tertiary-label`}>{time()}</Text>
      ) : null}
      <AppIcon
        name="chevronRight"
        size={13}
        color={token("tertiary-label")}
      />
    </Button>
  );
}

export function ChatSidebar() {
  const session = useChat();
  const query = signal("");

  const filteredEntries = () => {
    const needle = query().trim().toLowerCase();
    if (!needle) return allChats();
    return allChats()
      .filter((entry) => {
        const haystack = [
          entry.character.name,
          chatDisplayName(entry.chat.file_name),
          entry.chat.file_name,
          entry.chat.snippet ?? "",
        ]
          .join("\n")
          .toLowerCase();
        return haystack.includes(needle);
      })
      .sort(
        (left, right) =>
          (right.chat.last_message_date ?? 0) -
          (left.chat.last_message_date ?? 0),
      );
  };

  const importing = () => {
    session.ui.editingIndex.set(-1);
    if (isCompact()) session.ui.contextOpen.set(false);
    void importChat();
  };

  const pickEntry = (entry: CharacterChatEntry) =>
    session.actions.pickChat(entry.character, entry.chat);

  const searchList = (
    <List
      testID="chat-search-results"
      class="flex-1"
      each={filteredEntries()}
      keyExtractor={(entry) => `${entry.character.avatar}:${entry.chat.file_name}`}
      contentClass="gap-2 px-4 pt-2 pb-8"
      empty={() => (
        <EmptyState icon="search" title="没有找到会话" class="pt-12" />
      )}
    >
      {(entry) => <SearchResultRow entry={entry} onPress={pickEntry} />}
    </List>
  );

  return (
    <View
      testID="chat-sidebar"
      class="flex-1 flex-col bg-background regular:bg-sidebar"
    >
      <If when={isCompact()}>
        <View class="gap-2 px-4 pb-2 pt-3">
          <SearchField
            testID="chat-search"
            value={() => query()}
            onChange={(value) => query.set(value)}
          />
        </View>

        <If when={query().trim().length > 0}>{() => searchList}</If>

        <If when={query().trim().length === 0}>
          <Scroll
            testID="chat-list"
            scrollbar={false}
            class="flex-1 bg-background"
            contentClass="pb-8"
          >
            <View class="flex-row items-end justify-between gap-2 px-5 pb-2 pt-2">
              <View class="flex-1 gap-0.5">
                <Text
                  testID={`character-row-${(selected() ?? chatTargets()[0])?.name ?? ""}`}
                  class={type.largeTitle}
                >
                  继续上次
                </Text>
                <Text class={type.footnote}>从最近的会话开始</Text>
              </View>
              <Button
                testID="import-chat"
                accessibilityLabel={t("chat.import")}
                onPress={importing}
                class="min-h-9 flex-row items-center gap-1 rounded-full bg-fill-tertiary px-3 active:opacity-70"
              >
                <AppIcon name="import" size={14} color={token("primary")} />
                <Text class={`${type.footnote} font-medium text-primary`}>
                  {t("chat.import")}
                </Text>
              </Button>
            </View>
            <SessionGallery
              testID="chat-session-gallery"
              onSelect={pickEntry}
            />
            <NewChatComposer />
          </Scroll>
        </If>
      </If>

      <If when={!isCompact()}>
        <Toolbar
          testID="chat-sidebar-header"
          class="min-h-14 flex-row items-center gap-1 px-4 py-2"
        >
          <Text
            class={`flex-1 ${type.title3} text-sidebar-foreground`}
            style={{ numberOfLines: 1 }}
          >
            {usesSystemHeader() ? "侧栏" : t("shell.chat")}
          </Text>
          {builtinAssistantCharacter() ? (
            <Button
              testID="assistant-entry"
              accessibilityLabel="打开内置助手"
              onPress={() => void openActiveBuiltinAssistant()}
              class="h-9 w-9 items-center justify-center rounded-full active:opacity-70"
            >
              <CharacterAvatar
                character={builtinAssistantCharacter()!}
                size={28}
                class="rounded-full"
              />
            </Button>
          ) : null}
          <ActionButton
            testID="toggle-sidebar"
            label="收起侧栏"
            accessibilityLabel="收起侧栏"
            icon="sidebar"
            hideLabel
            tone="ghost"
            selected={true}
            class="h-9 w-9 rounded-full px-0"
            onPress={() => session.ui.sidebarCollapsed.set(true)}
          />
        </Toolbar>

        <View class="px-3 pb-2">
          <SearchField
            testID="chat-search-desktop"
            value={() => query()}
            onChange={(value) => query.set(value)}
          />
        </View>

        <If when={query().trim().length > 0}>{() => searchList}</If>

        <If when={query().trim().length === 0}>
          <List
            testID="chat-list"
            class="flex-1"
            each={session.data.sidebarRows()}
            keyExtractor={(row) => row.key}
            estimatedItemSize={72}
            contentClass="pb-6"
            header={() => (
              <>
                <NewChatComposer />
                <View
                  testID={`character-row-${(selected() ?? chatTargets()[0])?.name ?? ""}`}
                  class="flex-row items-center gap-2 px-4 pb-1 pt-4"
                >
                  <Text class={`flex-1 ${type.section}`}>全部会话</Text>
                  <Button
                    testID="import-chat"
                    accessibilityLabel={t("chat.import")}
                    onPress={importing}
                    class="min-h-8 flex-row items-center gap-1 rounded-full px-2 active:opacity-60"
                  >
                    <AppIcon name="import" size={13} color={token("primary")} />
                    <Text class={`${type.footnote} font-medium text-primary`}>
                      {t("chat.import")}
                    </Text>
                  </Button>
                </View>
              </>
            )}
            empty={() => (
              <EmptyState icon="person" title="还没有角色" class="py-12" />
            )}
          >
            {(item) => (
              <If when={item().kind === "session"}>
                {() => {
                  const data = () =>
                    item() as Extract<SidebarListRow, { kind: "session" }>;
                  const chatRow = () => data().row;
                  const showGroupHeader = () => {
                    if (!data().first) return false;
                    const rows = session.data.sidebarRows();
                    const firstSession = rows.find(
                      (row) => row.kind === "session",
                    );
                    const firstGroup =
                      firstSession && firstSession.kind === "session"
                        ? firstSession.groupName
                        : "";
                    return data().groupName !== firstGroup;
                  };
                  const time = () =>
                    relativeTime(chatRow().chat.last_message_date);
                  return (
                    <View
                      testID={
                        data().first
                          ? `character-sessions-${data().groupName}`
                          : undefined
                      }
                      class="px-2"
                    >
                      {showGroupHeader() ? (
                        <Text class={`px-3 pb-1 pt-3 ${type.section}`}>
                          {data().groupName}
                        </Text>
                      ) : null}
                      {chatContextMenu(
                        chatRow().character,
                        chatRow().chat,
                        <View
                          class={`flex-row items-center gap-1.5 rounded-control py-1.5 ${
                            chatRow().current ? "bg-selection" : ""
                          }`}
                          style={{
                            paddingLeft: 4 + chatRow().depth * 12,
                            paddingRight: 4,
                          }}
                        >
                          {chatRow().childCount > 0 ? (
                            <Button
                              testID={`chat-toggle-${chatRow().chat.file_name}`}
                              accessibilityLabel={
                                chatRow().expanded ? "折叠子分支" : "展开子分支"
                              }
                              accessibilityState={{
                                expanded: chatRow().expanded,
                              }}
                              onPress={() =>
                                session.actions.toggleChatExpanded(
                                  chatRow().character,
                                  chatRow().chat.file_name,
                                )
                              }
                              class={`${control.hitSlopButton} h-8 w-8 active:opacity-60`}
                            >
                              <AppIcon
                                name={
                                  chatRow().expanded ? "chevronDown" : "chevronRight"
                                }
                                size={14}
                                color={token("secondary-label")}
                              />
                            </Button>
                          ) : (
                            <View style={{ width: 24 }} />
                          )}
                          <Button
                            testID={`chat-row-${chatRow().chat.file_name}`}
                            accessibilityLabel={`${chatRow().chat.file_name}，${chatRow().chat.chat_items} 条消息`}
                            selected={chatRow().current}
                            onPress={() =>
                              session.actions.pickChat(
                                chatRow().character,
                                chatRow().chat,
                              )
                            }
                            class="min-h-10 flex-1 flex-row items-center gap-2.5 active:opacity-75"
                          >
                            <CharacterAvatar
                              character={chatRow().character}
                              size={32}
                              class="rounded-control"
                            />
                            <View class="flex-1 gap-0.5">
                              <View class="flex-row items-center gap-1.5">
                                <Text
                                  class={`flex-1 ${type.subhead} text-card-foreground ${
                                    chatRow().current
                                      ? "font-semibold"
                                      : "font-medium"
                                  }`}
                                  style={{ numberOfLines: 1 }}
                                >
                                  {chatDisplayName(chatRow().chat.file_name)}
                                </Text>
                                {time() ? (
                                  <Text class={`${type.caption2} text-tertiary-label`}>
                                    {time()}
                                  </Text>
                                ) : null}
                              </View>
                              <View class="flex-row flex-wrap items-center gap-1">
                                {chatRow().current ? (
                                  <Text class={`${type.caption2} font-semibold text-primary`}>
                                    当前
                                  </Text>
                                ) : null}
                                <Text class={`${type.caption2} text-secondary-label`}>
                                  {chatRow().chat.chat_items} 条
                                </Text>
                                {chatRow().chat.parent_id ? (
                                  <Text class={`${type.caption2} text-secondary-label`}>
                                    · 分支 {(chatRow().chat.branch_index ?? 0) + 1}
                                  </Text>
                                ) : null}
                                {chatRow().childCount > 0 ? (
                                  <Text
                                    testID={`chat-child-count-${chatRow().chat.file_name}`}
                                    class={`${type.caption2} text-secondary-label`}
                                  >
                                    ·{" "}
                                    {chatRow().expanded
                                      ? `子分支 ${chatRow().childCount}`
                                      : `子分支 ${chatRow().childCount}（已折叠）`}
                                  </Text>
                                ) : null}
                              </View>
                            </View>
                          </Button>
                          {chatRow().current ? (
                            <MoreMenu
                              testID="chat-more"
                              accessibilityLabel="聊天管理"
                              tone="ghost"
                              class="h-8 w-8 rounded-full px-0"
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
                              onSelect={(id) =>
                                session.actions.runChatManageAction(id)
                              }
                            />
                          ) : null}
                        </View>,
                      )}
                    </View>
                  );
                }}
              </If>
            )}
          </List>
        </If>

        <If when={!session.ui.sidebarCollapsed()}>
          <View class="border-t border-separator px-2.5 py-2.5">
            <Button
              testID="open-panel"
              accessibilityLabel={t("shell.panel")}
              onPress={() => openPanel()}
              class="min-h-11 w-full flex-row items-center gap-2.5 rounded-control bg-fill-tertiary px-3 py-2.5 active:opacity-70"
            >
              <AppIcon name="books" size={17} color={token("primary")} />
              <Text class={`flex-1 text-left ${type.subhead} font-medium text-foreground`}>
                {t("shell.panel")}
              </Text>
              <AppIcon
                name="chevronRight"
                size={13}
                color={token("tertiary-label")}
              />
            </Button>
          </View>
        </If>
      </If>
    </View>
  );
}
