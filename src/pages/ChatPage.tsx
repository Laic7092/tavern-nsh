import {
  Clipboard,
  computed,
  effect,
  keymap,
  platform,
  Scroll,
  signal,
  Text,
  token,
  View,
  type ScrollEvent,
  type ScrollRef,
} from "nsh";
import { Dialog, Input, TextView } from "nsh/base";
import {
  branchChat,
  cancelGeneration,
  characters,
  charactersError,
  chatError,
  chatSearchResults,
  chats,
  config,
  contextStats,
  createNewChat,
  currentChat,
  deleteChat,
  deleteMessage,
  deleteSwipe,
  deletedMessage,
  dismissDeletedMessage,
  draft,
  duplicateChat,
  editMessage,
  exportChat,
  importCharacter,
  importChat,
  importing,
  librarySection,
  loadPromptPreviewDetail,
  loadWorldBooks,
  messageOf,
  notice,
  openChat,
  page,
  refreshContextStats,
  regenerateReply,
  renameChat,
  restoreDeletedMessage,
  searchChatsByContent,
  selectCharacter,
  selected,
  sendMessage,
  sending,
  settingsSection,
  streamingText,
  switchSwipe,
  toggleActiveWorldBook,
  worldBooks,
} from "../store";
import { loadQuickReplySets, quickReplySets } from "../quickReplies";
import type { LibrarySection } from "../store";
import type {
  CharacterItem,
  ChatItem,
  ChatMessage,
  PromptPreviewDetail,
} from "../types";
import { CharacterAvatar } from "../components/CharacterAvatar";
import {
  ActionButton,
  compact,
  EmptyState,
  medium,
  NoticeBar,
} from "../components/ui";

const ROLE_LABELS: Record<string, string> = {
  system: "系统",
  user: "用户",
  assistant: "角色",
  tool: "工具",
};

function swipeList(message: ChatMessage): string[] {
  const swipes = message.extra?.swipes;
  if (swipes && swipes.length > 0) return swipes;
  return [message.mes];
}

function swipePosition(message: ChatMessage): number {
  const total = swipeList(message).length;
  const raw = message.extra?.swipe_id ?? 0;
  if (raw < 0 || raw >= total) return 0;
  return raw;
}

function roleLabel(role: string): string {
  return ROLE_LABELS[role] ?? role;
}

function promptPreviewText(detail: PromptPreviewDetail | null): string {
  if (!detail) return "";
  const preset = detail.preset_name ? `预设 ${detail.preset_name}` : "默认分层";
  const hash = detail.prefix_hash ? detail.prefix_hash.slice(0, 12) : "无";
  return `${preset} · 稳定前缀 ${detail.prefix_len} 条 · hash ${hash}`;
}

function ConversationContext(props: {
  onClose: () => void;
  compactMode?: boolean;
}) {
  const promptOpen = signal(false);
  const promptDetail = signal<PromptPreviewDetail | null>(null);
  const promptError = signal("");
  const promptLoading = signal(false);

  const sortedBooks = computed(() => {
    const active = config().active_world_books;
    return [...worldBooks()].sort(
      (left, right) =>
        Number(active.includes(right.file_id)) -
        Number(active.includes(left.file_id)),
    );
  });
  const activeBookCount = computed(
    () =>
      worldBooks().filter((book) =>
        config().active_world_books.includes(book.file_id),
      ).length,
  );
  const activatedEntryCount = computed(() => {
    const detail = promptDetail();
    if (!detail) return 0;
    return (
      detail.world_info.static_entries.length +
      detail.world_info.dynamic_entries.length
    );
  });
  const quickItems = computed(() => {
    const list: { id: string; label: string; message: string }[] = [];
    for (const set of quickReplySets()) {
      for (const item of set.items) {
        if (!item.enabled || !item.message.trim()) continue;
        list.push({
          id: `${set.name}-${item.id}`,
          label: item.label.trim() || item.message.trim().slice(0, 16),
          message: item.message,
        });
      }
    }
    return list;
  });

  async function openPromptPreview() {
    if (promptLoading()) return;
    promptOpen.set(true);
    promptLoading.set(true);
    promptError.set("");
    try {
      const detail = await loadPromptPreviewDetail();
      promptDetail.set(detail);
      if (!detail) promptError.set("请先选择角色并打开聊天");
    } catch (error) {
      promptError.set(`读取预览失败：${messageOf(error)}`);
    } finally {
      promptLoading.set(false);
    }
  }

  function openLibrarySection(section: LibrarySection) {
    props.onClose();
    librarySection.set(section);
    page.set("library");
  }

  return (
    <View
      testID="context-panel"
      class={
        props.compactMode
          ? "flex-1 bg-card"
          : "flex-col border-l border-border bg-card"
      }
      style={props.compactMode ? undefined : { width: 320 }}
    >
      <View class="flex-row items-center justify-between gap-2 border-b border-border px-4 py-3">
        <View class="flex-1 gap-0.5">
          <Text class="text-sm font-semibold text-card-foreground">
            本次对话
          </Text>
          <Text
            class="text-xs text-muted-foreground"
            style={{ numberOfLines: 1 }}
          >
            {selected()?.name ?? "未选择角色"}
            {currentChat() ? ` · ${currentChat()!.file_name}` : ""}
          </Text>
        </View>
        <ActionButton
          testID="close-context"
          label="关闭"
          tone="ghost"
          onPress={props.onClose}
        />
      </View>
      <Scroll class="flex-1">
        <View class="gap-3 p-4">
          <View class="gap-2 rounded-xl border border-border bg-background p-3">
            <View class="flex-row items-center justify-between gap-2">
              <Text class="text-xs font-semibold text-card-foreground">
                提示词
              </Text>
              <ActionButton
                testID="prompt-preview-button"
                label={
                  promptLoading()
                    ? "生成中…"
                    : promptOpen()
                      ? "刷新预览"
                      : "查看预览"
                }
                tone="outline"
                disabled={promptLoading()}
                onPress={() => void openPromptPreview()}
              />
            </View>
            <Text class="text-xs text-muted-foreground">
              当前启用预设：
              {config().prompt_preset?.name ?? "内置默认分层"}
            </Text>
            <Text class="text-xs text-muted-foreground">
              查看模型实际收到的消息与稳定前缀。
            </Text>
            <NoticeBar
              testID="prompt-preview-error"
              message={promptError()}
              tone="error"
            />
            {promptOpen() ? (
              <View testID="prompt-preview-panel" class="gap-2">
                <View class="flex-row items-center justify-between gap-2">
                  <Text
                    class="flex-1 text-xs text-muted-foreground"
                    style={{ numberOfLines: 2 }}
                  >
                    {promptDetail()
                      ? promptPreviewText(promptDetail())
                      : "读取中…"}
                  </Text>
                  <ActionButton
                    testID="close-prompt-preview"
                    label="收起"
                    tone="ghost"
                    onPress={() => promptOpen.set(false)}
                  />
                </View>
                {promptDetail() ? (
                  <View class="gap-2">
                    <Each of={promptDetail()!.messages} key="index">
                      {(message) => (
                        <View class="gap-1 rounded-lg border border-border bg-card p-2.5">
                          <Text class="text-xs font-semibold text-muted-foreground">
                            {roleLabel(message().role)}
                          </Text>
                          <TextView
                            class="text-xs"
                            markdown={message().content}
                            selectable
                          />
                        </View>
                      )}
                    </Each>
                  </View>
                ) : promptLoading() ? (
                  <Text class="text-xs text-muted-foreground">读取中…</Text>
                ) : null}
              </View>
            ) : null}
          </View>

          <View class="gap-2 rounded-xl border border-border bg-background p-3">
            <View class="flex-row items-center justify-between gap-2">
              <Text class="text-xs font-semibold text-card-foreground">
                世界书
              </Text>
              <ActionButton
                testID="context-open-worldinfo"
                label="管理"
                tone="outline"
                onPress={() => openLibrarySection("worldinfo")}
              />
            </View>
            <Text class="text-xs text-muted-foreground">
              当前模式：
              {config().world_info.activation === "keyword"
                ? "关键词动态"
                : "静态全量"}
              {" · "}已启用 {activeBookCount()} 本
              {promptDetail() ? ` · 本次激活 ${activatedEntryCount()} 条` : ""}
            </Text>
            {worldBooks().length === 0 ? (
              <Text class="text-xs text-muted-foreground">
                还没有世界书，可在「库 → 世界书」导入。
              </Text>
            ) : (
              <View class="gap-1.5">
                <Each of={sortedBooks()} key={(book) => book.file_id}>
                  {(book) => (
                    <View class="flex-row items-center gap-2">
                      <Text
                        class="flex-1 text-xs text-card-foreground"
                        style={{ numberOfLines: 1 }}
                      >
                        {book().name || book().file_id}
                      </Text>
                      <ActionButton
                        testID={`context-toggle-book-${book().file_id}`}
                        label={
                          config().active_world_books.includes(book().file_id)
                            ? "已启用"
                            : "启用"
                        }
                        tone={
                          config().active_world_books.includes(book().file_id)
                            ? "primary"
                            : "outline"
                        }
                        selected={config().active_world_books.includes(
                          book().file_id,
                        )}
                        onPress={() =>
                          void toggleActiveWorldBook(book().file_id)
                        }
                      />
                    </View>
                  )}
                </Each>
              </View>
            )}
          </View>

          <View class="gap-2 rounded-xl border border-border bg-background p-3">
            <View class="flex-row items-center justify-between gap-2">
              <Text class="text-xs font-semibold text-card-foreground">
                生成
              </Text>
              <ActionButton
                testID="context-open-generation"
                label="设置"
                tone="outline"
                onPress={() => {
                  props.onClose();
                  settingsSection.set("model");
                  page.set("settings");
                }}
              />
            </View>
            <View class="gap-1.5">
              <View class="flex-row justify-between gap-2">
                <Text class="text-xs text-muted-foreground">模型</Text>
                <Text
                  class="flex-1 text-right text-xs text-card-foreground"
                  style={{ numberOfLines: 1 }}
                >
                  {config().model || "未配置"}
                </Text>
              </View>
              <View class="flex-row justify-between gap-2">
                <Text class="text-xs text-muted-foreground">上下文</Text>
                <Text class="text-xs text-card-foreground">
                  {String(config().context_window ?? 8192)}
                </Text>
              </View>
              <View class="flex-row justify-between gap-2">
                <Text class="text-xs text-muted-foreground">temperature</Text>
                <Text class="text-xs text-card-foreground">
                  {String(config().temperature ?? "默认")}
                </Text>
              </View>
              <View class="flex-row justify-between gap-2">
                <Text class="text-xs text-muted-foreground">max_tokens</Text>
                <Text class="text-xs text-card-foreground">
                  {String(config().max_tokens ?? "默认")}
                </Text>
              </View>
            </View>
          </View>

          <View class="gap-2 rounded-xl border border-border bg-background p-3">
            <View class="flex-row items-center justify-between gap-2">
              <Text class="text-xs font-semibold text-card-foreground">
                快捷回复
              </Text>
              <ActionButton
                testID="context-open-quickreplies"
                label="管理"
                tone="outline"
                onPress={() => openLibrarySection("quickreplies")}
              />
            </View>
            {quickItems().length === 0 ? (
              <Text class="text-xs text-muted-foreground">
                还没有启用的快捷回复。
              </Text>
            ) : (
              <View class="gap-1.5">
                <Each of={quickItems()} key={(item) => item.id}>
                  {(item) => (
                    <ActionButton
                      testID={`context-quick-reply-${item().id}`}
                      label={item().label}
                      tone="outline"
                      onPress={() => {
                        draft.set(item().message);
                        notice.set("已填入快捷回复");
                        props.onClose();
                      }}
                      class="w-full"
                    />
                  )}
                </Each>
              </View>
            )}
          </View>

          <View class="gap-2 rounded-xl border border-border bg-background p-3">
            <Text class="text-xs font-semibold text-card-foreground">
              正则规则
            </Text>
            <Text class="text-xs text-muted-foreground">
              在用户输入与 AI 回复写入前执行查找替换。
            </Text>
            <ActionButton
              testID="context-open-regex"
              label="管理正则"
              tone="outline"
              onPress={() => openLibrarySection("regex")}
              class="w-full"
            />
          </View>
        </View>
      </Scroll>
    </View>
  );
}

export function ChatPage() {
  const characterQuery = signal("");
  const chatQuery = signal("");
  const characterPickerOpen = signal(false);
  const chatManagerOpen = signal(false);
  const renamingChat = signal(false);
  const renameDraft = signal("");
  const confirmDeleteChat = signal(false);
  const editingIndex = signal(-1);
  const editingText = signal("");
  const contextOpen = signal(false);
  const welcomeDismissed = signal(false);
  const messageMenu = signal(-1);
  const mobilePane = signal<"list" | "chat">("list");
  const followOutput = signal(true);
  let messageScroll: ScrollRef | null = null;
  const modelReady = () => config().base_url !== "" && config().model !== "";

  const filteredCharacters = computed(() => {
    const query = characterQuery().trim().toLowerCase();
    const list = characters();
    if (!query) return list;
    return list.filter((character) => {
      if (character.name.toLowerCase().includes(query)) return true;
      if ((character.creator ?? "").toLowerCase().includes(query)) return true;
      return (character.tags ?? []).some((tag) =>
        tag.toLowerCase().includes(query),
      );
    });
  });

  const filteredChats = computed(() => {
    const query = chatQuery().trim();
    if (!query) return chats();
    return chatSearchResults();
  });

  const contextUsageText = computed(() => {
    const stats = contextStats();
    if (!stats) {
      const chat = currentChat();
      return chat ? `消息 ${chat.messages.length} 条` : "";
    }
    return `上下文 ≈ ${stats.token_estimate} / ${stats.context_window} tokens · ${stats.message_count} 条消息`;
  });

  const contextUsagePercent = computed(() => {
    const stats = contextStats();
    if (!stats || !stats.context_window) return 0;
    return Math.min(100, Math.round(stats.context_ratio * 100));
  });

  const actionMessage = computed(() => {
    const index = messageMenu();
    const chat = currentChat();
    if (!chat || index < 0 || index >= chat.messages.length) return null;
    return {
      index,
      message: chat.messages[index],
      isLast: index === chat.messages.length - 1,
    };
  });

  keymap.bind(
    "mod+enter",
    () => {
      submitDraft();
    },
    { when: "always" },
  );

  effect(() => {
    currentChat()?.file_name;
    currentChat()?.messages.length;
    streamingText();
    sending();
    if (followOutput() && messageScroll) {
      messageScroll.scrollToEnd({ animated: false });
    }
  });

  effect(() => {
    const query = chatQuery().trim();
    const character = selected();
    chats().length;
    if (!query || !character) return;
    void searchChatsByContent(query);
  });

  effect(() => {
    const character = selected();
    const chat = currentChat();
    config().max_tokens;
    config().context_window;
    if (!character || !chat) return;
    void refreshContextStats(character, chat.file_name);
  });

  function submitDraft() {
    if (!sending() && draft().trim() !== "") {
      followOutput.set(true);
      void sendMessage();
    }
  }

  function handleMessageScroll(event: ScrollEvent) {
    const distance =
      event.contentSize.height - event.offset.y - event.size.height;
    const nearBottom = distance < 96;
    if (nearBottom !== followOutput()) {
      followOutput.set(nearBottom);
    }
  }

  function scrollToBottom() {
    followOutput.set(true);
    messageScroll?.scrollToEnd({ animated: true });
  }

  function openConversationContext() {
    contextOpen.set(true);
    void loadWorldBooks();
    void loadQuickReplySets();
  }

  function openCharacterPicker() {
    characterQuery.set("");
    characterPickerOpen.set(true);
  }

  function pickCharacter(character: CharacterItem) {
    if (sending()) return;
    editingIndex.set(-1);
    messageMenu.set(-1);
    contextOpen.set(false);
    characterPickerOpen.set(false);
    followOutput.set(true);
    if (compact()) mobilePane.set("chat");
    void selectCharacter(character);
  }

  function pickChat(chat: ChatItem) {
    if (sending()) return;
    editingIndex.set(-1);
    messageMenu.set(-1);
    contextOpen.set(false);
    followOutput.set(true);
    if (compact()) mobilePane.set("chat");
    void openChat(chat);
  }

  function startNewChat() {
    const character = selected();
    if (!character) return;
    editingIndex.set(-1);
    messageMenu.set(-1);
    contextOpen.set(false);
    followOutput.set(true);
    if (compact()) mobilePane.set("chat");
    void createNewChat(character);
  }

  function openChatManager() {
    renamingChat.set(false);
    confirmDeleteChat.set(false);
    chatManagerOpen.set(true);
  }

  function closeChatManager() {
    chatManagerOpen.set(false);
    renamingChat.set(false);
    confirmDeleteChat.set(false);
  }

  function duplicateCurrentChat() {
    const character = selected();
    const chat = currentChat();
    if (!character || !chat) return;
    closeChatManager();
    void duplicateChat(character, chat.file_name);
  }

  function exportCurrentChat() {
    const character = selected();
    const chat = currentChat();
    if (!character || !chat) return;
    closeChatManager();
    void exportChat(character, chat.file_name);
  }

  function deleteCurrentChat() {
    const character = selected();
    const chat = currentChat();
    if (!character || !chat) return;
    closeChatManager();
    void deleteChat(character, chat.file_name);
  }

  async function saveRename() {
    const character = selected();
    const chat = currentChat();
    if (!character || !chat) return;
    const ok = await renameChat(character, chat.file_name, renameDraft());
    if (ok) {
      renamingChat.set(false);
      closeChatManager();
    }
  }

  function goBackToList() {
    editingIndex.set(-1);
    messageMenu.set(-1);
    contextOpen.set(false);
    mobilePane.set("list");
  }

  function selectConversationContext() {
    if (contextOpen() && !compact()) {
      contextOpen.set(false);
    } else {
      openConversationContext();
    }
  }

  const showSidebar = computed(
    () => !compact() || mobilePane() === "list" || !selected(),
  );
  const showChatPane = computed(
    () => !compact() || (mobilePane() === "chat" && !!selected()),
  );

  return (
    <View
      class="flex-1 bg-background"
      style={{ flexDirection: compact() ? "column" : "row" }}
    >
      {showSidebar() ? (
        <View
          class={
            compact()
              ? "flex-1 flex-col bg-card"
              : "flex-col border-r border-border bg-card"
          }
          style={{ width: compact() ? "100%" : medium() ? 272 : 304 }}
        >
          <View class="gap-3 border-b border-border px-4 py-4">
            {compact() ? (
              <ActionButton
                testID="import-character"
                label={importing() ? "导入中…" : "导入角色卡"}
                tone="outline"
                size="md"
                disabled={importing()}
                onPress={importCharacter}
                class="w-full"
              />
            ) : (
              <View class="flex-row items-start justify-between gap-2">
                <View class="flex-1 gap-0.5">
                  <Text class="text-lg font-semibold text-card-foreground">
                    聊天
                  </Text>
                  <Text class="text-xs text-muted-foreground">
                    选择角色开始对话
                  </Text>
                </View>
                <ActionButton
                  testID="import-character"
                  label={importing() ? "导入中…" : "导入角色卡"}
                  tone="outline"
                  disabled={importing()}
                  onPress={importCharacter}
                />
              </View>
            )}
            <NoticeBar
              testID="characters-error"
              message={charactersError()}
              tone="error"
            />
            {(!modelReady() || characters().length === 0) &&
            !welcomeDismissed() ? (
              compact() ? (
                <View
                  testID="getting-started"
                  class="flex-row items-center gap-2 rounded-xl border border-border bg-background px-3 py-2"
                >
                  <Text class="flex-1 text-xs text-foreground">
                    {!modelReady() ? "先连接模型服务" : "导入一个角色卡开始"}
                  </Text>
                  <ActionButton
                    testID="onboarding-action"
                    label={!modelReady() ? "配置" : "导入"}
                    tone="primary"
                    onPress={() => {
                      if (!modelReady()) {
                        settingsSection.set("model");
                        page.set("settings");
                      } else {
                        void importCharacter();
                      }
                    }}
                  />
                </View>
              ) : (
                <View
                  testID="getting-started"
                  class="gap-2 rounded-xl border border-border bg-background p-3"
                >
                  <View class="flex-row items-center justify-between gap-2">
                    <Text class="text-xs font-semibold text-card-foreground">
                      三步开始
                    </Text>
                    <ActionButton
                      testID="dismiss-getting-started"
                      label="收起"
                      tone="ghost"
                      onPress={() => welcomeDismissed.set(true)}
                    />
                  </View>
                  <View class="flex-row items-center gap-2">
                    <Text class="text-xs font-semibold text-primary">
                      {modelReady() ? "✓" : "1"}
                    </Text>
                    <Text class="flex-1 text-xs text-muted-foreground">
                      {modelReady() ? "模型已连接" : "连接模型服务"}
                    </Text>
                    {!modelReady() ? (
                      <ActionButton
                        testID="onboarding-model"
                        label="配置"
                        tone="primary"
                        onPress={() => {
                          settingsSection.set("model");
                          page.set("settings");
                        }}
                      />
                    ) : null}
                  </View>
                  <View class="flex-row items-center gap-2">
                    <Text class="text-xs font-semibold text-primary">
                      {characters().length > 0 ? "✓" : "2"}
                    </Text>
                    <Text class="flex-1 text-xs text-muted-foreground">
                      {characters().length > 0 ? "已有可用角色" : "导入角色卡"}
                    </Text>
                    {characters().length === 0 ? (
                      <ActionButton
                        testID="onboarding-import"
                        label="导入"
                        tone="primary"
                        onPress={importCharacter}
                      />
                    ) : null}
                  </View>
                  <View class="flex-row items-center gap-2">
                    <Text class="text-xs font-semibold text-primary">3</Text>
                    <Text class="flex-1 text-xs text-muted-foreground">
                      选择角色，输入第一句话开始聊天
                    </Text>
                  </View>
                </View>
              )
            ) : null}
          </View>

          <View class="px-4 py-3">
            <View
              testID="character-switcher"
              role="button"
              accessibilityLabel={
                selected()
                  ? `当前角色 ${selected()!.name}，点击切换`
                  : "选择角色"
              }
              accessibilityHint="打开角色选择列表"
              onPress={openCharacterPicker}
              class="flex-row items-center gap-3 rounded-2xl border border-border bg-background px-3 py-2.5 active:opacity-80 hover:bg-muted"
            >
              {selected() ? (
                <>
                  <CharacterAvatar character={selected()!} size={40} />
                  <View class="flex-1 gap-0.5">
                    <Text
                      class="text-sm font-medium text-card-foreground"
                      style={{ numberOfLines: 1 }}
                    >
                      {selected()!.name}
                    </Text>
                    <Text
                      class="text-xs text-muted-foreground"
                      style={{ numberOfLines: 1 }}
                    >
                      {characters().length} 个角色 · 点击切换
                    </Text>
                  </View>
                  <Text class="text-sm text-muted-foreground">›</Text>
                </>
              ) : (
                <View class="flex-1 gap-0.5">
                  <Text class="text-sm font-medium text-card-foreground">
                    选择角色
                  </Text>
                  <Text class="text-xs text-muted-foreground">
                    从角色库中选择一位开始聊天
                  </Text>
                </View>
              )}
            </View>
          </View>

          <Scroll class="flex-1">
            <View class="gap-2 px-3 pb-4">
              <View class="flex-row items-center justify-between gap-2 px-1 pb-1">
                <View class="flex-row items-center gap-2">
                  <Text class="text-xs font-medium text-muted-foreground">
                    会话
                  </Text>
                  <Text class="text-xs text-muted-foreground">
                    {chats().length}
                  </Text>
                </View>
                {selected() ? (
                  <View class="flex-row items-center gap-1.5">
                    <ActionButton
                      testID="import-chat"
                      label="导入"
                      tone="outline"
                      disabled={sending()}
                      onPress={() => {
                        editingIndex.set(-1);
                        contextOpen.set(false);
                        void importChat();
                      }}
                    />
                    <ActionButton
                      testID="new-chat"
                      label="新聊天"
                      tone="primary"
                      disabled={sending()}
                      onPress={startNewChat}
                    />
                  </View>
                ) : null}
              </View>

              {selected() ? (
                <>
                  <Input
                    testID="chat-search"
                    accessibilityLabel="搜索聊天"
                    value={chatQuery()}
                    placeholder="搜索聊天内容…"
                    onChange={(event: { value: string }) =>
                      chatQuery.set(event.value)
                    }
                    class="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                  />
                  {chats().length === 0 ? (
                    <Text class="px-2 py-3 text-xs text-muted-foreground">
                      还没有聊天，点击「新聊天」开始。
                    </Text>
                  ) : filteredChats().length === 0 ? (
                    <Text class="px-2 py-3 text-xs text-muted-foreground">
                      没有匹配的聊天
                    </Text>
                  ) : null}
                  <Each of={filteredChats()} key={(chat) => chat.file_name}>
                    {(chat) => (
                      <View
                        testID={`chat-row-${chat().file_name}`}
                        role="button"
                        accessibilityLabel={`${chat().file_name}，${chat().chat_items} 条消息`}
                        accessibilityState={{
                          selected:
                            currentChat()?.file_name === chat().file_name,
                        }}
                        onPress={() => pickChat(chat())}
                        class={`gap-1 rounded-2xl border px-3 py-2.5 active:opacity-80 hover:bg-muted ${
                          currentChat()?.file_name === chat().file_name
                            ? "border-border bg-muted"
                            : "border-transparent bg-card"
                        }`}
                      >
                        <Text
                          class="text-xs font-medium text-card-foreground"
                          style={{ numberOfLines: 1 }}
                        >
                          {chat().file_name}
                        </Text>
                        <Text
                          class="text-xs text-muted-foreground"
                          style={{ numberOfLines: 1 }}
                        >
                          {chat().chat_items} 条 · {chat().last_message}
                        </Text>
                        {chat().snippet ? (
                          <Text
                            testID={`chat-snippet-${chat().file_name}`}
                            class="text-xs text-muted-foreground"
                            style={{ numberOfLines: 2 }}
                          >
                            {chat().snippet}
                          </Text>
                        ) : null}
                      </View>
                    )}
                  </Each>
                </>
              ) : null}
            </View>
          </Scroll>
        </View>
      ) : null}

      {showChatPane() ? (
        <View class="flex-1 bg-background">
          {selected() ? (
            <View class="flex-1 flex-row">
              <View class="flex-1 flex-col">
                <View class="gap-3 border-b border-border bg-card px-4 py-3">
                  <View class="flex-row flex-wrap items-center justify-between gap-3">
                    <View
                      class="flex-1 flex-row items-center gap-3"
                      style={{ minWidth: 180 }}
                    >
                      {compact() ? (
                        <ActionButton
                          testID="chat-back"
                          label="← 角色"
                          tone="ghost"
                          onPress={goBackToList}
                        />
                      ) : null}
                      <CharacterAvatar character={selected()!} size={36} />
                      <View class="flex-1 gap-0.5">
                        <Text
                          class="text-base font-semibold text-foreground"
                          style={{ numberOfLines: 1 }}
                        >
                          {selected()!.name}
                        </Text>
                        <Text
                          class="text-xs text-muted-foreground"
                          style={{ numberOfLines: 1 }}
                        >
                          {currentChat()?.file_name ?? "选择或创建聊天"}
                        </Text>
                      </View>
                    </View>
                    <View class="flex-row flex-wrap items-center gap-2">
                      {!modelReady() ? (
                        <ActionButton
                          testID="configure-model"
                          label="配置模型"
                          tone="primary"
                          onPress={() => {
                            settingsSection.set("model");
                            page.set("settings");
                          }}
                        />
                      ) : null}
                      {selected() ? (
                        <ActionButton
                          testID="chat-context"
                          label="本次对话"
                          tone={
                            contextOpen() && !compact() ? "primary" : "outline"
                          }
                          selected={contextOpen() && !compact()}
                          expanded={contextOpen()}
                          accessibilityLabel={
                            contextOpen() && !compact()
                              ? "收起本次对话信息面板"
                              : "打开本次对话信息面板"
                          }
                          onPress={selectConversationContext}
                        />
                      ) : null}
                      {currentChat() ? (
                        <ActionButton
                          testID="chat-more"
                          label="更多"
                          tone="outline"
                          accessibilityLabel="聊天管理"
                          expanded={chatManagerOpen()}
                          onPress={openChatManager}
                        />
                      ) : null}
                    </View>
                  </View>
                </View>

                <Scroll
                  class="flex-1"
                  ref={(node) => (messageScroll = node)}
                  onScroll={handleMessageScroll}
                >
                  <View
                    class="gap-4 py-5"
                    style={{
                      paddingLeft: compact() ? 16 : 24,
                      paddingRight: compact() ? 16 : 24,
                    }}
                  >
                    <Each of={currentChat()?.messages ?? []} key="index">
                      {(message, index) => (
                        <View
                          class="gap-1"
                          style={{
                            maxWidth:
                              platform.idiom === "terminal"
                                ? undefined
                                : compact()
                                  ? "92%"
                                  : "82%",
                            alignSelf:
                              platform.idiom === "terminal"
                                ? "stretch"
                                : message().is_user
                                  ? "flex-end"
                                  : "flex-start",
                          }}
                        >
                          <View
                            class="gap-2 rounded-2xl border px-4 py-3"
                            style={{
                              maxWidth: "100%",
                              backgroundColor: message().is_user
                                ? token("primary")
                                : token("card"),
                              borderWidth: message().is_user ? 0 : 1,
                              borderColor: token("border"),
                            }}
                          >
                            <View class="flex-row items-center gap-2">
                              {!message().is_user ? (
                                <CharacterAvatar
                                  character={selected()!}
                                  size={22}
                                />
                              ) : null}
                              <Text
                                class="text-xs font-medium"
                                style={{
                                  color: message().is_user
                                    ? token("primary-foreground")
                                    : token("muted-foreground"),
                                  opacity: 0.85,
                                }}
                              >
                                {message().is_user
                                  ? "你"
                                  : selected()?.name ?? message().name}
                              </Text>
                            </View>

                            {editingIndex() === index() ? (
                              <View
                                class="gap-2"
                                style={{
                                  width: compact() ? 260 : 420,
                                  maxWidth: "100%",
                                }}
                              >
                                <Input
                                  testID="message-edit-input"
                                  accessibilityLabel="编辑消息"
                                  value={editingText()}
                                  multiline
                                  onChange={(event: { value: string }) =>
                                    editingText.set(event.value)
                                  }
                                  class="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                                  style={{ minHeight: 88 }}
                                />
                                <View class="flex-row justify-end gap-2">
                                  <ActionButton
                                    testID="save-message-edit"
                                    label="保存修改"
                                    tone="primary"
                                    disabled={sending()}
                                    onPress={() => {
                                      const character = selected();
                                      const chat = currentChat();
                                      if (!character || !chat) return;
                                      const target = index();
                                      const text = editingText();
                                      if (!text.trim()) {
                                        chatError.set("消息内容不能为空");
                                        return;
                                      }
                                      editingIndex.set(-1);
                                      void editMessage(
                                        character,
                                        chat.file_name,
                                        target,
                                        text,
                                      );
                                    }}
                                  />
                                  <ActionButton
                                    testID="cancel-message-edit"
                                    label="取消"
                                    tone="outline"
                                    onPress={() => editingIndex.set(-1)}
                                  />
                                </View>
                              </View>
                            ) : message().is_user ? (
                              <Text
                                class="text-sm"
                                style={{ color: token("primary-foreground") }}
                              >
                                {message().mes}
                              </Text>
                            ) : (
                              <TextView
                                class="text-sm"
                                markdown={message().mes}
                                selectable
                              />
                            )}
                          </View>

                          {editingIndex() !== index() ? (
                            <View
                              class="flex-row flex-wrap items-center gap-1"
                              style={{
                                justifyContent: message().is_user
                                  ? "flex-end"
                                  : "flex-start",
                              }}
                            >
                              {!message().is_user &&
                              swipeList(message()).length > 1 ? (
                                <View class="flex-row items-center gap-0.5">
                                  <ActionButton
                                    testID={`swipe-prev-${index()}`}
                                    label="‹"
                                    tone="ghost"
                                    accessibilityLabel="上一个候选回复"
                                    class="h-7 px-2"
                                    disabled={
                                      sending() || swipePosition(message()) === 0
                                    }
                                    onPress={() => {
                                      const character = selected();
                                      const chat = currentChat();
                                      if (!character || !chat) return;
                                      const position = swipePosition(message());
                                      if (position > 0) {
                                        void switchSwipe(
                                          character,
                                          chat.file_name,
                                          index(),
                                          position - 1,
                                        );
                                      }
                                    }}
                                  />
                                  <Text
                                    testID={`swipe-indicator-${index()}`}
                                    class="text-xs text-muted-foreground"
                                  >
                                    {`${swipePosition(message()) + 1}/${swipeList(message()).length}`}
                                  </Text>
                                  <ActionButton
                                    testID={`swipe-next-${index()}`}
                                    label="›"
                                    tone="ghost"
                                    accessibilityLabel="下一个候选回复"
                                    class="h-7 px-2"
                                    disabled={
                                      sending() ||
                                      swipePosition(message()) >=
                                        swipeList(message()).length - 1
                                    }
                                    onPress={() => {
                                      const character = selected();
                                      const chat = currentChat();
                                      if (!character || !chat) return;
                                      const position = swipePosition(message());
                                      if (
                                        position <
                                        swipeList(message()).length - 1
                                      ) {
                                        void switchSwipe(
                                          character,
                                          chat.file_name,
                                          index(),
                                          position + 1,
                                        );
                                      }
                                    }}
                                  />
                                </View>
                              ) : null}
                              <ActionButton
                                testID={`message-more-${index()}`}
                                label="⋯"
                                tone="ghost"
                                accessibilityLabel="消息操作"
                                class="h-7 px-2"
                                onPress={() => messageMenu.set(index())}
                              />
                            </View>
                          ) : null}
                        </View>
                      )}
                    </Each>

                    {sending() ? (
                      <View
                        class="gap-2 rounded-2xl border border-border px-4 py-3"
                        style={{
                          maxWidth: compact() ? "92%" : "82%",
                          alignSelf: "flex-start",
                          backgroundColor: token("card"),
                        }}
                      >
                        <View class="flex-row items-center gap-2">
                          <CharacterAvatar character={selected()!} size={22} />
                          <Text class="text-xs font-medium text-muted-foreground">
                            {selected()?.name}
                          </Text>
                        </View>
                        {streamingText() ? (
                          <TextView
                            class="text-sm"
                            markdown={streamingText()}
                            options={{ streaming: true }}
                            streamingCaret={
                              <Text class="text-sm text-muted-foreground">
                                ▍
                              </Text>
                            }
                          />
                        ) : (
                          <Text class="text-sm text-muted-foreground">
                            正在思考…
                          </Text>
                        )}
                      </View>
                    ) : null}

                    {currentChat() &&
                    currentChat()!.messages.length === 0 &&
                    !sending() ? (
                      <EmptyState
                        glyph="✦"
                        title="还没有消息"
                        description="在下方输入第一句话开始对话"
                        class="py-12"
                      />
                    ) : null}
                  </View>
                </Scroll>

                <View class="gap-2 border-t border-border bg-card px-4 py-3">
                  <NoticeBar testID="notice-text" message={notice()} />
                  {deletedMessage() &&
                  currentChat()?.file_name === deletedMessage()!.file ? (
                    <View
                      testID="undo-delete-bar"
                      class="flex-row items-center justify-between gap-2 rounded-xl border border-border bg-secondary px-3 py-2"
                    >
                      <Text class="flex-1 text-xs text-secondary-foreground">
                        已删除一条消息
                      </Text>
                      <View class="flex-row items-center gap-1.5">
                        <ActionButton
                          testID="undo-delete-message"
                          label="撤销删除"
                          tone="outline"
                          onPress={() => void restoreDeletedMessage()}
                        />
                        <ActionButton
                          testID="dismiss-delete-undo"
                          label="关闭"
                          tone="ghost"
                          onPress={dismissDeletedMessage}
                        />
                      </View>
                    </View>
                  ) : null}
                  <NoticeBar
                    testID="chat-error"
                    message={chatError()}
                    tone="error"
                  />
                  <View class="flex-row flex-wrap items-center justify-between gap-2">
                    <View class="flex-1 flex-row flex-wrap items-center gap-2">
                      <Text
                        testID="context-usage"
                        class="text-xs text-muted-foreground"
                      >
                        {contextUsageText()}
                      </Text>
                      {contextUsagePercent() > 0 &&
                      contextUsagePercent() < 70 &&
                      !contextStats()?.over_budget ? (
                        <View class="h-1.5 w-12 overflow-hidden rounded-full bg-muted">
                          <View
                            class="h-full rounded-full bg-primary"
                            style={{ width: `${contextUsagePercent()}%` }}
                          />
                        </View>
                      ) : null}
                      {contextStats()?.over_budget ? (
                        <View class="rounded-full border border-destructive px-2 py-0.5">
                          <Text
                            testID="context-warning"
                            class="text-xs text-destructive"
                          >
                            {`超出预算，将截断 ${contextStats()!.trimmed_messages} 条较早历史`}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    {!followOutput() &&
                    (currentChat()?.messages.length ?? 0) > 0 ? (
                      <ActionButton
                        testID="scroll-to-bottom"
                        label="↓ 回到底部"
                        tone="outline"
                        onPress={scrollToBottom}
                      />
                    ) : null}
                  </View>
                  <View class="flex-row items-end gap-2">
                    <Input
                      testID="message-input"
                      accessibilityLabel="输入消息"
                      value={draft()}
                      placeholder={`给 ${selected()?.name ?? "角色"} 发消息…`}
                      multiline
                      submitBehavior="submit"
                      onSubmit={submitDraft}
                      onChange={(event: { value: string }) =>
                        draft.set(event.value)
                      }
                      class="flex-1 rounded-2xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
                      style={{ minHeight: 44, maxHeight: 140 }}
                    />
                    {sending() ? (
                      <ActionButton
                        testID="cancel-button"
                        label="停止"
                        tone="destructive"
                        size="md"
                        onPress={cancelGeneration}
                      />
                    ) : (
                      <ActionButton
                        testID="send-button"
                        label="发送"
                        tone="primary"
                        size="md"
                        disabled={draft().trim() === ""}
                        onPress={submitDraft}
                      />
                    )}
                  </View>
                  {compact() ? null : (
                    <Text class="text-right text-xs text-muted-foreground">
                      Enter 发送 · Shift+Enter 换行 · ⌘↩ 发送
                    </Text>
                  )}
                </View>
              </View>

              {!compact() && contextOpen() ? (
                <ConversationContext onClose={() => contextOpen.set(false)} />
              ) : null}
            </View>
          ) : (
            <EmptyState
              glyph="💬"
              title="开始你的第一场对话"
              description="先在左侧导入 PNG 或 JSON 角色卡，选择角色后就可以开始聊天。"
              class="flex-1"
            >
              <ActionButton
                label="导入角色卡"
                tone="primary"
                size="md"
                disabled={importing()}
                onPress={importCharacter}
              />
            </EmptyState>
          )}
        </View>
      ) : null}

      {characterPickerOpen() ? (
        <Dialog
          open={characterPickerOpen()}
          animation="fade"
          testID="character-picker-dialog"
          accessibilityLabel="选择角色"
          onCancel={() => characterPickerOpen.set(false)}
          onOpenChange={(event) => {
            if (!event.open) characterPickerOpen.set(false);
          }}
          class="w-full rounded-2xl border border-border bg-card p-4"
          style={{ width: compact() ? "100%" : 420, maxHeight: "82%" }}
        >
          <View class="gap-3">
            <View class="flex-row items-center justify-between gap-2">
              <View class="flex-1 gap-0.5">
                <Text class="text-base font-semibold text-card-foreground">
                  选择角色
                </Text>
                <Text class="text-xs text-muted-foreground">
                  {characters().length} 个角色
                </Text>
              </View>
              <ActionButton
                testID="close-character-picker"
                label="关闭"
                tone="ghost"
                onPress={() => characterPickerOpen.set(false)}
              />
            </View>
            <Input
              testID="character-search"
              accessibilityLabel="搜索角色"
              value={characterQuery()}
              placeholder="搜索角色名、作者或标签…"
              autoFocus={!compact()}
              onChange={(event: { value: string }) =>
                characterQuery.set(event.value)
              }
              class="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
            />
            <Scroll style={{ maxHeight: compact() ? 420 : 360 }}>
              <View class="gap-1.5 pb-1">
                {characters().length === 0 ? (
                  <EmptyState
                    glyph="👤"
                    title="还没有角色"
                    description="导入一张 PNG 或 JSON 角色卡开始。"
                    class="py-8"
                  >
                    <ActionButton
                      testID="picker-import-character"
                      label="导入角色卡"
                      tone="primary"
                      size="md"
                      disabled={importing()}
                      onPress={importCharacter}
                    />
                  </EmptyState>
                ) : filteredCharacters().length === 0 ? (
                  <EmptyState glyph="⌕" title="没有匹配的角色" class="py-8" />
                ) : null}
                <Each
                  of={filteredCharacters()}
                  key={(character) => character.avatar}
                >
                  {(character) => {
                    const active =
                      selected()?.avatar === character().avatar;
                    return (
                      <View
                        testID={`character-row-${character().name}`}
                        role="button"
                        accessibilityLabel={`选择角色 ${character().name}`}
                        accessibilityState={{ selected: active }}
                        onPress={() => pickCharacter(character())}
                        class={`flex-row items-center gap-3 rounded-2xl border px-3 py-2.5 active:opacity-80 hover:bg-muted ${
                          active
                            ? "border-primary bg-muted"
                            : "border-transparent bg-card"
                        }`}
                      >
                        <CharacterAvatar character={character()} size={40} />
                        <View class="flex-1 gap-0.5">
                          <Text
                            class="text-sm font-medium text-card-foreground"
                            style={{ numberOfLines: 1 }}
                          >
                            {character().name}
                          </Text>
                          <Text
                            class="text-xs text-muted-foreground"
                            style={{ numberOfLines: 1 }}
                          >
                            {character().creator || character().avatar}
                          </Text>
                        </View>
                        {active ? (
                          <Text class="text-xs font-medium text-primary">
                            当前
                          </Text>
                        ) : (
                          <Text class="text-sm text-muted-foreground">›</Text>
                        )}
                      </View>
                    );
                  }}
                </Each>
              </View>
            </Scroll>
            {characters().length > 0 ? (
              <View class="flex-row justify-end border-t border-border pt-3">
                <ActionButton
                  testID="picker-import-character"
                  label={importing() ? "导入中…" : "导入新角色"}
                  tone="outline"
                  disabled={importing()}
                  onPress={importCharacter}
                />
              </View>
            ) : null}
          </View>
        </Dialog>
      ) : null}

      {chatManagerOpen() && currentChat() ? (
        <Dialog
          open={chatManagerOpen()}
          animation="fade"
          testID="chat-manager-dialog"
          accessibilityLabel="聊天管理"
          onCancel={closeChatManager}
          onOpenChange={(event) => {
            if (!event.open) closeChatManager();
          }}
          class="w-full rounded-2xl border border-border bg-card p-5"
          style={{ width: compact() ? "100%" : 380 }}
        >
          <View class="gap-4">
            <View class="flex-row items-start justify-between gap-2">
              <View class="flex-1 gap-0.5">
                <Text class="text-base font-semibold text-card-foreground">
                  聊天管理
                </Text>
                <Text
                  class="text-xs text-muted-foreground"
                  style={{ numberOfLines: 1 }}
                >
                  {currentChat()!.file_name}
                </Text>
              </View>
              <ActionButton
                testID="close-chat-manager"
                label="关闭"
                tone="ghost"
                onPress={closeChatManager}
              />
            </View>

            <View class="gap-2">
              <Text class="text-xs font-medium text-muted-foreground">
                操作
              </Text>
              {renamingChat() ? (
                <View class="gap-2 rounded-xl border border-border bg-background p-2.5">
                  <Input
                    testID="rename-chat-input"
                    accessibilityLabel="聊天名称"
                    value={renameDraft()}
                    placeholder="聊天名称"
                    autoFocus={!compact()}
                    selectTextOnFocus
                    onChange={(event: { value: string }) =>
                      renameDraft.set(event.value)
                    }
                    class="w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground"
                  />
                  <View class="flex-row justify-end gap-2">
                    <ActionButton
                      testID="save-rename-chat"
                      label="保存"
                      tone="primary"
                      disabled={sending()}
                      onPress={() => void saveRename()}
                    />
                    <ActionButton
                      testID="cancel-rename-chat"
                      label="取消"
                      tone="outline"
                      onPress={() => renamingChat.set(false)}
                    />
                  </View>
                </View>
              ) : (
                <ActionButton
                  testID="rename-chat"
                  label="重命名聊天"
                  tone="outline"
                  disabled={sending()}
                  onPress={() => {
                    const chat = currentChat();
                    if (!chat) return;
                    renameDraft.set(chat.file_name.replace(/\.jsonl$/i, ""));
                    renamingChat.set(true);
                  }}
                  class="w-full"
                />
              )}
              <ActionButton
                testID="duplicate-chat"
                label="复制为新聊天"
                tone="outline"
                disabled={sending()}
                onPress={duplicateCurrentChat}
                class="w-full"
              />
              <ActionButton
                testID="export-chat"
                label="导出到剪贴板"
                tone="outline"
                onPress={exportCurrentChat}
                class="w-full"
              />
            </View>

            <View class="gap-2 border-t border-border pt-4">
              <Text class="text-xs font-medium text-muted-foreground">
                危险操作
              </Text>
              {confirmDeleteChat() ? (
                <View class="gap-2 rounded-xl border border-destructive bg-background p-2.5">
                  <Text class="text-xs text-muted-foreground">
                    删除后无法恢复，确定删除当前聊天吗？
                  </Text>
                  <View class="flex-row justify-end gap-2">
                    <ActionButton
                      testID="confirm-delete-chat"
                      label="确认删除"
                      tone="destructive"
                      disabled={sending()}
                      onPress={deleteCurrentChat}
                    />
                    <ActionButton
                      testID="cancel-delete-chat"
                      label="取消"
                      tone="outline"
                      onPress={() => confirmDeleteChat.set(false)}
                    />
                  </View>
                </View>
              ) : (
                <ActionButton
                  testID="delete-chat"
                  label="删除聊天"
                  tone="ghost"
                  disabled={sending()}
                  onPress={() => confirmDeleteChat.set(true)}
                  class="w-full"
                />
              )}
            </View>
          </View>
        </Dialog>
      ) : null}

      <If when={actionMessage()}>
        {(action) => (
          <Dialog
            open={actionMessage() !== null}
            animation="fade"
            testID="message-actions-dialog"
            accessibilityLabel="消息操作"
            onCancel={() => messageMenu.set(-1)}
            onOpenChange={(event) => {
              if (!event.open) messageMenu.set(-1);
            }}
            class="w-full rounded-2xl border border-border bg-card p-5"
            style={{ width: compact() ? "100%" : 340 }}
          >
            <View class="gap-4">
              <View class="flex-row items-start justify-between gap-2">
                <View class="flex-1 gap-0.5">
                  <Text class="text-base font-semibold text-card-foreground">
                    消息操作
                  </Text>
                  <Text class="text-xs text-muted-foreground">
                    {action().message.is_user
                      ? "你"
                      : selected()?.name ?? action().message.name}
                  </Text>
                </View>
                <ActionButton
                  testID="close-message-actions"
                  label="关闭"
                  tone="ghost"
                  onPress={() => messageMenu.set(-1)}
                />
              </View>
              <View class="rounded-xl border border-border bg-background px-3 py-2.5">
                <Text
                  class="text-xs text-muted-foreground"
                  style={{ numberOfLines: 3 }}
                >
                  {action().message.mes}
                </Text>
              </View>
              <View class="gap-2">
                <ActionButton
                  testID={`copy-message-${action().index}`}
                  label="复制消息"
                  tone="outline"
                  onPress={() => {
                    messageMenu.set(-1);
                    void Clipboard.writeText(action().message.mes);
                    notice.set("已复制消息");
                  }}
                  class="w-full"
                />
                <ActionButton
                  testID={`edit-message-${action().index}`}
                  label="编辑消息"
                  tone="outline"
                  disabled={sending()}
                  onPress={() => {
                    editingText.set(action().message.mes);
                    editingIndex.set(action().index);
                    messageMenu.set(-1);
                  }}
                  class="w-full"
                />
                <ActionButton
                  testID={`branch-message-${action().index}`}
                  label="从这里创建分支"
                  tone="outline"
                  disabled={sending()}
                  onPress={() => {
                    const character = selected();
                    const chat = currentChat();
                    messageMenu.set(-1);
                    if (!character || !chat) return;
                    void branchChat(
                      character,
                      chat.file_name,
                      action().index,
                    );
                  }}
                  class="w-full"
                />
                {!action().message.is_user &&
                action().isLast &&
                !sending() ? (
                  <ActionButton
                    testID="regenerate-message"
                    label="重新生成回复"
                    tone="primary"
                    onPress={() => {
                      messageMenu.set(-1);
                      void regenerateReply();
                    }}
                    class="w-full"
                  />
                ) : null}
              </View>
              <View class="gap-2 border-t border-border pt-4">
                {!action().message.is_user &&
                swipeList(action().message).length > 1 ? (
                  <ActionButton
                    testID={`delete-swipe-${action().index}`}
                    label="删除当前候选回复"
                    tone="outline"
                    disabled={sending()}
                    onPress={() => {
                      const character = selected();
                      const chat = currentChat();
                      messageMenu.set(-1);
                      if (!character || !chat) return;
                      void deleteSwipe(
                        character,
                        chat.file_name,
                        action().index,
                        swipePosition(action().message),
                      );
                    }}
                    class="w-full"
                  />
                ) : null}
                <ActionButton
                  testID={`delete-message-${action().index}`}
                  label="删除消息"
                  tone="destructive"
                  disabled={sending()}
                  onPress={() => {
                    const character = selected();
                    const chat = currentChat();
                    messageMenu.set(-1);
                    if (!character || !chat) return;
                    void deleteMessage(
                      character,
                      chat.file_name,
                      action().index,
                    );
                  }}
                  class="w-full"
                />
              </View>
            </View>
          </Dialog>
        )}
      </If>

      {compact() && contextOpen() && selected() ? (
        <Dialog
          open={contextOpen()}
          animation="slide"
          testID="context-dialog"
          accessibilityLabel="本次对话"
          onCancel={() => contextOpen.set(false)}
          onOpenChange={(event) => {
            if (!event.open) contextOpen.set(false);
          }}
          class="bg-card"
          style={{ width: "100%", height: "100%" }}
        >
          <ConversationContext
            compactMode
            onClose={() => contextOpen.set(false)}
          />
        </Dialog>
      ) : null}
    </View>
  );
}
