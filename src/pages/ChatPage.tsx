import {
  AudioPlayer,
  Clipboard,
  colorScheme,
  computed,
  effect,
  Image,
  keyboardFrame,
  keymap,
  List,
  platform,
  safeAreaInsets,
  Scroll,
  signal,
  Text,
  token,
  View,
  type ScrollEvent,
  type ScrollRef,
} from "nsh";
import {
  Button,
  ContextMenu,
  createNavStack,
  Input,
  Menu,
  MenuItem,
  MenuSeparator,
  NavPage,
  NavStack,
  Select,
  SplitView,
  TextView,
} from "nsh/base";
import {
  addMessageAttachment,
  allChats,
  branchChat,
  cancelGeneration,
  clearMessageTranslation,
  characters,
  charactersError,
  chatBindings,
  chatError,
  chatSearchResults,
  chats,
  chatTargets,
  clearChatSummary,
  config,
  contextStats,
  continueReply,
  createNewChat,
  currentChat,
  deleteChat,
  deleteChatCheckpoint,
  deleteMessage,
  deleteSwipe,
  deletedMessage,
  dismissDeletedMessage,
  draft,
  duplicateChat,
  editMessage,
  exportChat,
  exportChatLore,
  exportChatTxt,
  generationAction,
  groupError,
  groupForCharacter,
  characterId,
  isGroupCharacter,
  generationTargetIndex,
  impersonateReply,
  importCharacter,
  importChat,
  importChatFromUrl,
  importChatLore,
  importing,
  librarySection,
  loadAllChatLists,
  loadChatBindings,
  loadPromptPresets,
  loadChatCheckpoints,
  loadPromptPreviewDetail,
  loadWorldBooks,
  messageOf,
  notice,
  openSettings,
  nudgeReply,
  openChat,
  page,
  promptPresets,
  refreshContextStats,
  regenerateReply,
  renameChat,
  restoreChatCheckpoint,
  pendingAttachments,
  pickAttachment,
  removeMessageAttachment,
  removePendingAttachment,
  restoreDeletedMessage,
  saveChatCheckpoint,
  saveChatSummary,
  searchChatsByContent,
  selectCharacter,
  selected,
  sendMessage,
  setGroupSpeaker,
  setMessageVisibility,
  sending,
  startNewChatFor,
  streamingText,
  summarizeChatWithModel,
  switchSwipe,
  toggleActiveWorldBook,
  updateChatBindings,
  translateMessage,
  translatingMessageIndex,
  worldBooks,
} from "../store";
import { loadQuickReplySets, quickReplySets } from "../quickReplies";
import type { LibrarySection } from "../store";
import type {
  CharacterItem,
  ChatCheckpointItem,
  ChatItem,
  ChatMessage,
  MessageAttachment,
  MessageVisibility,
  PromptPreviewDetail,
} from "../types";
import {
  executeQuickReply,
  executeSlashScript,
  isSlashCommand,
} from "../slashCommands";
import type { CharacterChatEntry } from "../store";
import { chatMobilePane, librarySubpage, searchOpen } from "../uiState";
import { CharacterAvatar } from "../components/CharacterAvatar";
import { HeaderToolbar, headerItems, type HeaderAction } from "../headerActions";
import {
  ActionButton,
  AppDialog,
  compact,
  DesktopNavHeader,
  EmptyState,
  Field,
  medium,
  MoreMenu,
  nativeIOSHeader,
  nativeSplit,
  nativeSystemHeader,
} from "../components/ui";
import { toastSignal } from "../toast";
import { renderMacros } from "../macros";
import { Tavern } from "tavern-nsh-native";
import {
  chatWidthStyle,
  compactMessages,
  messageAvatarSize,
  preferences,
} from "../preferences";
import { t } from "../i18n";
import {
  characterSprites,
  ensureCharacterSprites,
  spriteForMessage,
} from "../sprites";
import {
  formatAttachmentSize,
  isImageAttachment,
} from "../attachments";
import {
  generateImage,
  synthesizeSpeech,
  transcribeAudio,
} from "../media";
import { pickFile } from "../filePicker";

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

function messageVisibility(message: ChatMessage): MessageVisibility {
  const raw = message.extra?.visibility;
  if (raw === "hidden" || raw === "prompt_only") return raw;
  return "visible";
}

function chatKey(chat: { chat_id?: string | null; file_name: string }): string {
  return chat.chat_id ?? chat.file_name;
}

function chatStem(fileName: string): string {
  return fileName.replace(/\.jsonl$/i, "");
}

function chatPathLabel(fileName: string, list: ChatItem[]): string {
  const chain: string[] = [];
  const seen = new Set<string>();
  let cursor = list.find((chat) => chat.file_name === fileName);
  while (cursor && !seen.has(cursor.file_name)) {
    seen.add(cursor.file_name);
    chain.push(chatStem(cursor.file_name));
    cursor = cursor.parent_id
      ? list.find((chat) => chat.chat_id === cursor!.parent_id)
      : undefined;
  }
  chain.reverse();
  return chain.join(" / ");
}

function chatRowKey(character: CharacterItem, fileName: string): string {
  return `${character.avatar}:${fileName}`;
}

function buildChatTree(list: ChatItem[]) {
  const byFile = new Map<string, ChatItem>();
  const children = new Map<string, ChatItem[]>();
  const roots: ChatItem[] = [];
  for (const chat of list) byFile.set(chat.file_name, chat);
  for (const chat of list) {
    const parent = chat.parent_id
      ? list.find((candidate) => candidate.chat_id === chat.parent_id)
      : undefined;
    if (parent && parent.file_name !== chat.file_name) {
      const bucket = children.get(parent.file_name) ?? [];
      bucket.push(chat);
      children.set(parent.file_name, bucket);
    } else {
      roots.push(chat);
    }
  }
  for (const [key, bucket] of children) {
    children.set(
      key,
      [...bucket].sort(
        (left, right) =>
          (left.branch_index ?? 0) - (right.branch_index ?? 0) ||
          left.file_name.localeCompare(right.file_name),
      ),
    );
  }
  return { byFile, children, roots };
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
  const insets = safeAreaInsets();
  const contextUsage = computed(() => {
    const stats = contextStats();
    if (!stats) {
      const chat = currentChat();
      return chat ? `消息 ${chat.messages.length} 条` : "";
    }
    return `上下文 ≈ ${stats.token_estimate} / ${stats.context_window} tokens · ${stats.message_count} 条消息`;
  });
  const promptOpen = signal(false);
  const promptDetail = signal<PromptPreviewDetail | null>(null);
  const promptError = signal("");
  const promptLoading = signal(false);
  const promptOverrideDraft = signal("");
  const bindingsSaving = signal(false);
  const activeGroup = computed(() => groupForCharacter(selected()));
  const activeGroupSpeaker = computed(() => {
    const group = activeGroup();
    if (!group) return "";
    return currentChat()?.group_speaker ?? group.active_speaker ?? "";
  });

  const summaryDraft = signal("");
  const editingSummary = signal(false);
  const confirmClearSummary = signal(false);
  const summaryBusy = signal(false);

  async function generateSummary() {
    if (summaryBusy()) return;
    summaryBusy.set(true);
    try {
      await summarizeChatWithModel();
    } finally {
      summaryBusy.set(false);
    }
  }

  async function submitSummary() {
    const ok = await saveChatSummary(summaryDraft());
    if (ok) {
      editingSummary.set(false);
      summaryDraft.set("");
    }
  }

  async function removeSummary() {
    const ok = await clearChatSummary();
    if (ok) {
      confirmClearSummary.set(false);
      editingSummary.set(false);
      summaryDraft.set("");
    }
  }

  toastSignal(() => promptError(), () => promptError.set(""), { tone: "error", testID: "prompt-preview-error" });

  async function refreshConversationBindings() {
    try {
      const view = await loadChatBindings();
      promptOverrideDraft.set(view?.prompt_override ?? "");
    } catch {
      promptOverrideDraft.set("");
    }
  }
  void loadPromptPresets();
  void loadWorldBooks();
  void refreshConversationBindings();

  async function patchBindings(
    patch: Record<string, unknown>,
    message: string,
  ) {
    if (bindingsSaving()) return;
    try {
      bindingsSaving.set(true);
      chatError.set("");
      await updateChatBindings(patch);
      notice.set(message);
    } catch (error) {
      chatError.set(`更新聊天绑定失败：${messageOf(error)}`);
    } finally {
      bindingsSaving.set(false);
    }
  }

  async function chooseGroupSpeaker(speakerId: string) {
    const group = activeGroup();
    if (!group) return;
    try {
      chatError.set("");
      await setGroupSpeaker(group.id, speakerId);
      const member = group.members.find((item) => item.character === speakerId);
      notice.set(`已切换发言者：${member?.name ?? speakerId}`);
    } catch (error) {
      chatError.set(`切换发言者失败：${messageOf(error)}`);
    }
  }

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
      {props.compactMode ? null : (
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
      )}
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

          {activeGroup() ? (
            <View
              testID="group-speaker-panel"
              class="gap-2 rounded-xl border border-border bg-background p-3"
            >
              <Text class="text-xs font-semibold text-card-foreground">
                群聊发言者
              </Text>
              <Text class="text-xs text-muted-foreground">
                模式：
                {activeGroup()!.speaker_mode === "round_robin"
                  ? "轮流发言"
                  : activeGroup()!.speaker_mode === "random"
                    ? "自动选择"
                    : "手动指定"}
              </Text>
              <View class="gap-1.5">
                <Each of={activeGroup()!.members} key={(member) => member.character}>
                  {(member) => (
                    <View class="flex-row items-center gap-2">
                      <Text
                        class="flex-1 text-xs text-card-foreground"
                        style={{ numberOfLines: 1 }}
                      >
                        {member().name || member().character}
                        {member().muted ? "（静音）" : ""}
                      </Text>
                      <ActionButton
                        testID={`group-speaker-${member().character}`}
                        label={
                          activeGroupSpeaker() === member().character
                            ? "当前发言"
                            : "设为发言"
                        }
                        tone={
                          activeGroupSpeaker() === member().character
                            ? "primary"
                            : "outline"
                        }
                        selected={activeGroupSpeaker() === member().character}
                        disabled={member().muted}
                        onPress={() => void chooseGroupSpeaker(member().character)}
                      />
                    </View>
                  )}
                </Each>
              </View>
            </View>
          ) : null}

          <View
            testID="chat-summary-panel"
            class="gap-2 rounded-xl border border-border bg-background p-3"
          >
            <View class="flex-row items-center justify-between gap-2">
              <Text class="text-xs font-semibold text-card-foreground">
                聊天摘要
              </Text>
              <Text class="text-xs text-muted-foreground">
                {config().summary?.enabled === false ? "注入已关闭" : "已启用注入"}
              </Text>
            </View>
            {editingSummary() ? (
              <View class="gap-2">
                <Field
                  label="摘要内容"
                  testID="summary-edit-input"
                  value={summaryDraft()}
                  multiline
                  minHeight={88}
                  placeholder="编辑当前聊天的记忆摘要"
                  onChange={(value) => summaryDraft.set(value)}
                />
                <View class="flex-row flex-wrap justify-end gap-2">
                  <ActionButton
                    testID="save-summary"
                    label="保存摘要"
                    tone="primary"
                    disabled={sending()}
                    onPress={() => void submitSummary()}
                  />
                  <ActionButton
                    testID="cancel-summary"
                    label="取消"
                    tone="outline"
                    onPress={() => editingSummary.set(false)}
                  />
                </View>
              </View>
            ) : (
              <Text
                testID="chat-summary-text"
                class="text-xs text-muted-foreground"
              >
                {currentChat()?.summary?.trim()
                  ? currentChat()!.summary
                  : "还没有摘要，可手动编辑或使用当前模型生成。"}
              </Text>
            )}
            {confirmClearSummary() ? (
              <View class="gap-2 rounded-lg border border-destructive bg-card p-2.5">
                <Text class="text-xs text-muted-foreground">
                  确定清除当前聊天的摘要吗？
                </Text>
                <View class="flex-row flex-wrap justify-end gap-2">
                  <ActionButton
                    testID="confirm-clear-summary"
                    label="确认清除"
                    tone="destructive"
                    disabled={sending()}
                    onPress={() => void removeSummary()}
                  />
                  <ActionButton
                    testID="cancel-clear-summary"
                    label="取消"
                    tone="outline"
                    onPress={() => confirmClearSummary.set(false)}
                  />
                </View>
              </View>
            ) : (
              <View class="flex-row flex-wrap items-center gap-1.5">
                <ActionButton
                  testID="summary-generate"
                  label={summaryBusy() ? "生成中…" : "生成摘要"}
                  tone="outline"
                  disabled={summaryBusy() || sending()}
                  onPress={() => void generateSummary()}
                />
                <ActionButton
                  testID="summary-edit"
                  label="编辑摘要"
                  tone="outline"
                  disabled={sending()}
                  onPress={() => {
                    confirmClearSummary.set(false);
                    summaryDraft.set(currentChat()?.summary ?? "");
                    editingSummary.set(true);
                  }}
                />
                {currentChat()?.summary?.trim() ? (
                  <ActionButton
                    testID="summary-clear"
                    label="清除"
                    tone="ghost"
                    disabled={sending()}
                    onPress={() => confirmClearSummary.set(true)}
                  />
                ) : null}
              </View>
            )}
          </View>

          <View
            testID="chat-bindings-panel"
            class="gap-2 rounded-xl border border-border bg-background p-3"
          >
            <Text class="text-xs font-semibold text-card-foreground">
              本次对话绑定
            </Text>
            <Text
              testID="chat-effective-persona"
              class="text-xs text-muted-foreground"
            >
              人设：
              {chatBindings()?.effective_persona_name ??
                (config().user_name || "User")}
              {chatBindings()?.persona_id ? "（聊天指定）" : "（跟随全局）"}
            </Text>
            <Select
              testID="chat-persona-select"
              items={[
                {
                  value: "",
                  title: `跟随全局（${config().user_name || "User"}）`,
                },
                ...(config().personas ?? []).map((persona) => ({
                  value: persona.id,
                  title: persona.name,
                })),
              ]}
              value={chatBindings()?.persona_id ?? ""}
              accessibilityLabel="聊天人设"
              popupClass="min-w-56 rounded-xl border border-border bg-card p-1.5"
              itemClass="group rounded-xl focus:bg-muted selected:bg-muted"
              trigger={
                <ActionButton
                  testID="chat-persona-trigger"
                  label="选择聊天人设"
                  tone="outline"
                />
              }
              onChange={(event) => {
                void patchBindings(
                  { persona_id: event.value || null },
                  "聊天人设绑定已更新",
                );
              }}
            />
            <Text
              testID="chat-effective-preset"
              class="text-xs text-muted-foreground"
            >
              提示词预设：
              {chatBindings()?.effective_prompt_preset_name ??
                config().prompt_preset?.name ??
                "内置默认分层"}
              {chatBindings()?.prompt_preset_id ? "（聊天指定）" : "（跟随全局）"}
            </Text>
            <Select
              testID="chat-preset-select"
              items={[
                {
                  value: "",
                  title: `跟随全局（${config().prompt_preset?.name ?? "内置默认分层"}）`,
                },
                ...promptPresets().map((preset) => ({
                  value: preset.id,
                  title: preset.name,
                })),
              ]}
              value={chatBindings()?.prompt_preset_id ?? ""}
              accessibilityLabel="聊天提示词预设"
              popupClass="min-w-56 rounded-xl border border-border bg-card p-1.5"
              itemClass="group rounded-xl focus:bg-muted selected:bg-muted"
              trigger={
                <ActionButton
                  testID="chat-preset-trigger"
                  label="选择聊天提示词预设"
                  tone="outline"
                />
              }
              onChange={(event) => {
                void patchBindings(
                  { prompt_preset_id: event.value || null },
                  "聊天提示词预设已更新",
                );
              }}
            />
            <Text class="text-xs text-muted-foreground">
              世界书：{chatBindings()?.active_world_books.length ?? config().active_world_books.length} 本
              {chatBindings()?.active_world_books_override ? "（聊天指定）" : "（跟随全局）"}
              {chatBindings()?.chat_lore
                ? ` · 聊天世界书：${chatBindings()!.chat_lore}`
                : ""}
            </Text>
            {worldBooks().length === 0 ? (
              <Text class="text-xs text-muted-foreground">
                还没有世界书，可在「库 → 世界书」导入。
              </Text>
            ) : (
              <View class="gap-1.5">
                <Each of={sortedBooks()} key={(book) => book.file_id}>
                  {(book) => {
                    const active = () =>
                      chatBindings()?.active_world_books.includes(book().file_id) ??
                      config().active_world_books.includes(book().file_id);
                    return (
                      <View class="flex-row items-center gap-2">
                        <Text
                          class="flex-1 text-xs text-card-foreground"
                          style={{ numberOfLines: 1 }}
                        >
                          {book().name || book().file_id}
                        </Text>
                        <ActionButton
                          testID={`chat-toggle-book-${book().file_id}`}
                          label={active() ? "已启用" : "启用"}
                          tone={active() ? "primary" : "outline"}
                          selected={active()}
                          disabled={bindingsSaving()}
                          onPress={() => {
                            const view = chatBindings();
                            if (!view) return;
                            const base = (
                              view.active_world_books_override ??
                              view.global_active_world_books
                            ).filter((id) => id !== view.chat_lore);
                            const next = base.includes(book().file_id)
                              ? base.filter((id) => id !== book().file_id)
                              : [...base, book().file_id];
                            void patchBindings(
                              { active_world_books: next },
                              "聊天世界书绑定已更新",
                            );
                          }}
                        />
                      </View>
                    );
                  }}
                </Each>
                <View class="flex-row flex-wrap gap-2">
                  <ActionButton
                    testID="chat-bindings-reset-world"
                    label="恢复跟随全局"
                    tone="ghost"
                    disabled={bindingsSaving()}
                    onPress={() =>
                      void patchBindings(
                        { active_world_books: null, chat_lore: null },
                        "已恢复跟随全局世界书",
                      )
                    }
                  />
                  {chatBindings()?.chat_lore ? (
                    <ActionButton
                      testID="export-chat-lore"
                      label="导出聊天世界书"
                      tone="outline"
                      onPress={() => void exportChatLore()}
                    />
                  ) : null}
                  <ActionButton
                    testID="import-chat-lore"
                    label="导入聊天世界书"
                    tone="outline"
                    onPress={() => void importChatLore()}
                  />
                </View>
              </View>
            )}
            <Select
              testID="chat-lore-select"
              items={[
                { value: "", title: "未绑定聊天世界书" },
                ...worldBooks().map((book) => ({
                  value: book.file_id,
                  title: book.name || book.file_id,
                })),
              ]}
              value={chatBindings()?.chat_lore ?? ""}
              accessibilityLabel="聊天世界书"
              popupClass="min-w-56 rounded-xl border border-border bg-card p-1.5"
              itemClass="group rounded-xl focus:bg-muted selected:bg-muted"
              trigger={
                <ActionButton
                  testID="chat-lore-trigger"
                  label={
                    chatBindings()?.chat_lore
                      ? `聊天世界书：${chatBindings()!.chat_lore}`
                      : "选择聊天世界书"
                  }
                  tone="outline"
                />
              }
              onChange={(event) => {
                void patchBindings(
                  { chat_lore: event.value || null },
                  "聊天世界书已更新",
                );
              }}
            />
            <Field
              label="聊天附加提示词"
              testID="chat-prompt-override"
              value={promptOverrideDraft()}
              placeholder="仅对本聊天生效的附加系统指令"
              multiline
              minHeight={72}
              onChange={(value) => promptOverrideDraft.set(value)}
            />
            <View class="flex-row justify-end">
              <ActionButton
                testID="save-chat-prompt-override"
                label="保存附加提示词"
                tone="outline"
                disabled={bindingsSaving()}
                onPress={() =>
                  void patchBindings(
                    {
                      prompt_override:
                        promptOverrideDraft().trim() === ""
                          ? null
                          : promptOverrideDraft().trim(),
                    },
                    "聊天附加提示词已保存",
                  )
                }
              />
            </View>
          </View>

          <View class="gap-2 rounded-xl border border-border bg-background p-3">
            <Text class="text-xs font-semibold text-card-foreground">
              生成
            </Text>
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

          <View
            testID="context-usage-panel"
            class="gap-2 rounded-xl border border-border bg-background p-3"
          >
            <Text class="text-xs font-semibold text-card-foreground">
              上下文
            </Text>
            <Text
              testID="context-usage"
              class="text-xs text-muted-foreground"
            >
              {contextUsage()}
            </Text>
            {contextStats()?.over_budget ? (
              <Text testID="context-warning" class="text-xs text-destructive">
                {`超出预算，将截断 ${contextStats()!.trimmed_messages} 条较早历史`}
              </Text>
            ) : null}
          </View>

          <View class="gap-2 rounded-xl border border-border bg-background p-3">
            <Text class="text-xs font-semibold text-card-foreground">
              快捷回复
            </Text>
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
                        void executeQuickReply(item().message);
                        props.onClose();
                      }}
                      class="w-full"
                    />
                  )}
                </Each>
              </View>
            )}
          </View>

        </View>
      </Scroll>
    </View>
  );
}

export function ChatPage() {
  const chatQuery = signal("");
  const characterFilter = signal<string>("all");
  const newChatPickerOpen = signal(false);
  const chatManagerOpen = signal(false);
  const renamingChat = signal(false);
  const renameDraft = signal("");
  const confirmDeleteChat = signal(false);
  const editingIndex = signal(-1);
  const editingText = signal("");
  const contextOpen = signal(false);
  const messageMenu = signal(-1);
  const followOutput = signal(true);
  const expandedChats = signal<string[]>([]);
  const collapsedChats = signal<{ file: string; nodes: string[] }>({
    file: "",
    nodes: [],
  });
  const showHiddenMessages = signal(false);
  const checkpointsOpen = signal(false);
  const checkpoints = signal<ChatCheckpointItem[]>([]);
  const checkpointName = signal("");
  const checkpointPosition = signal(-1);
  const checkpointSaving = signal(false);
  const confirmRestoreCheckpoint = signal("");
  const keyboard = keyboardFrame;
  const mobileStack = createNavStack<"list" | "chat" | "context">(
    chatMobilePane() === "chat" && selected() ? ["list", "chat"] : ["list"],
  );
  const sidebarStack = createNavStack(["list"]);
  const chatDetailStack = createNavStack(["chat"]);
  let messageScroll: ScrollRef | null = null;
  let lastScrollContentHeight = 0;
  let lastScrollOffset = 0;
  let scrollFrame: number | null = null;
  const modelReady = () => config().base_url !== "" && config().model !== "";
  const imageDialogOpen = signal(false);
  const imagePrompt = signal("");
  const imageTargetIndex = signal(-1);
  const imageBusy = signal(false);
  const imageError = signal("");
  const ttsBusy = signal(false);
  const transcribing = signal(false);
  let audioPlayer: AudioPlayer | null = null;

  toastSignal(() => imageError(), () => imageError.set(""), {
    tone: "error",
    testID: "image-gen-error",
  });

  toastSignal(() => notice(), () => notice.set(""), { testID: "notice-text" });

  toastSignal(() => chatError(), () => chatError.set(""), { tone: "error", testID: "chat-error" });

  toastSignal(() => charactersError(), () => charactersError.set(""), { tone: "error", testID: "characters-error" });

  toastSignal(() => groupError(), () => groupError.set(""), { tone: "error", testID: "group-error" });

  function groupSpeakerCharacter(message: ChatMessage): CharacterItem | null {
    const group = groupForCharacter(selected());
    if (!group) return null;
    const speakerId = message.extra?.tavern_nsh_speaker;
    const member =
      group.members.find(
        (item) =>
          (typeof speakerId === "string" && item.character === speakerId) ||
          item.name === message.name ||
          item.character === message.name,
      ) ??
      group.members.find((item) => item.name === message.name);
    return (
      characters().find(
        (character) =>
          (member && characterId(character) === member.character) ||
          character.name === message.name,
      ) ?? null
    );
  }

  function groupActiveSpeakerCharacter(): CharacterItem | null {
    const group = groupForCharacter(selected());
    if (!group) return null;
    const id = currentChat()?.group_speaker ?? group.active_speaker ?? "";
    const member = group.members.find((item) => item.character === id);
    return (
      characters().find((character) => characterId(character) === member?.character) ??
      null
    );
  }

  function groupActiveSpeakerName(): string {
    const group = groupForCharacter(selected());
    if (!group) return "";
    const id = currentChat()?.group_speaker ?? group.active_speaker ?? "";
    const member = group.members.find((item) => item.character === id);
    return member?.name || member?.character || "";
  }

  const filteredChats = computed(() => {
    const query = chatQuery().trim();
    if (!query) {
      return [] as {
        character: CharacterItem;
        chat: ChatItem;
        path: string;
        current: boolean;
      }[];
    }
    const filter = characterFilter();
    const selectedCharacter = selected();
    const currentFile = currentChat()?.file_name ?? "";
    const entries = allChats();
    return chatSearchResults()
      .filter((entry) => filter === "all" || entry.character.avatar === filter)
      .map((entry) => {
        const list = entries
          .filter((item) => item.character.avatar === entry.character.avatar)
          .map((item) => item.chat);
        return {
          character: entry.character,
          chat: entry.chat,
          path: chatPathLabel(entry.chat.file_name, list),
          current:
            selectedCharacter?.avatar === entry.character.avatar &&
            currentFile === entry.chat.file_name,
        };
      });
  });

  const chatTree = computed(() => buildChatTree(chats()));

  const currentChatPath = computed(() => {
    const current = currentChat();
    if (!current) return [] as ChatItem[];
    const { byFile } = chatTree();
    const chain: ChatItem[] = [];
    const seen = new Set<string>();
    let cursor = byFile.get(current.file_name);
    while (cursor && !seen.has(cursor.file_name)) {
      seen.add(cursor.file_name);
      chain.push(cursor);
      cursor = cursor.parent_id
        ? chats().find((chat) => chat.chat_id === cursor!.parent_id)
        : undefined;
    }
    chain.reverse();
    return chain;
  });

  const currentAncestorFiles = computed(() => {
    const path = currentChatPath();
    const ancestors = new Set<string>();
    for (let index = 0; index < path.length - 1; index += 1) {
      ancestors.add(path[index].file_name);
    }
    return ancestors;
  });

  const activeFilterCharacter = computed(() => {
    const filter = characterFilter();
    if (filter === "all") return null;
    return chatTargets().find((character) => character.avatar === filter) ?? null;
  });

  const visibleChatCount = computed(() => {
    const filter = characterFilter();
    return allChats().filter(
      (entry) => filter === "all" || entry.character.avatar === filter,
    ).length;
  });

  const chatRows = computed(() => {
    const entries = allChats();
    const filter = characterFilter();
    const selectedCharacter = selected();
    const currentFile = currentChat()?.file_name ?? "";
    const currentKey =
      selectedCharacter && currentFile
        ? chatRowKey(selectedCharacter, currentFile)
        : "";
    const expanded = new Set(expandedChats());
    const collapsedState = collapsedChats();
    const collapsed = new Set(
      collapsedState.file === currentKey ? collapsedState.nodes : [],
    );
    const ancestors = currentAncestorFiles();
    const byCharacter = new Map<string, ChatItem[]>();
    for (const entry of entries) {
      const bucket = byCharacter.get(entry.character.avatar) ?? [];
      bucket.push(entry.chat);
      byCharacter.set(entry.character.avatar, bucket);
    }
    const rows: {
      character: CharacterItem;
      chat: ChatItem;
      depth: number;
      childCount: number;
      expanded: boolean;
      current: boolean;
    }[] = [];
    for (const character of chatTargets()) {
      if (filter !== "all" && character.avatar !== filter) continue;
      const list = byCharacter.get(character.avatar) ?? [];
      if (list.length === 0) continue;
      const { children, roots } = buildChatTree(list);
      const sameCharacter = selectedCharacter?.avatar === character.avatar;
      const charAncestors = sameCharacter ? ancestors : new Set<string>();
      const charCollapsed = sameCharacter ? collapsed : new Set<string>();
      const seen = new Set<string>();
      const walk = (chat: ChatItem, depth: number) => {
        if (seen.has(chat.file_name)) return;
        seen.add(chat.file_name);
        const key = chatRowKey(character, chat.file_name);
        const kids = children.get(chat.file_name) ?? [];
        const isExpanded =
          (expanded.has(key) || charAncestors.has(chat.file_name)) &&
          !charCollapsed.has(key);
        rows.push({
          character,
          chat,
          depth,
          childCount: kids.length,
          expanded: isExpanded,
          current: sameCharacter && currentFile === chat.file_name,
        });
        if (isExpanded) {
          for (const kid of kids) walk(kid, Math.min(depth + 1, 6));
        }
      };
      const childFiles = new Set<string>();
      for (const bucket of children.values()) {
        for (const child of bucket) childFiles.add(child.file_name);
      }
      for (const root of roots) walk(root, 0);
      for (const chat of list) {
        if (!seen.has(chat.file_name) && !childFiles.has(chat.file_name)) {
          walk(chat, 0);
        }
      }
    }
    return rows;
  });

  const currentChildCount = computed(() => {
    const current = currentChat();
    if (!current) return 0;
    return (chatTree().children.get(current.file_name) ?? []).length;
  });

  const messageRows = computed(() => {
    const messages = currentChat()?.messages ?? [];
    return messages
      .map((message, index) => ({ message, index }))
      .filter(
        (row) =>
          showHiddenMessages() || messageVisibility(row.message) === "visible",
      );
  });

  const nonVisibleMessageCount = computed(
    () =>
      (currentChat()?.messages ?? []).filter(
        (message) => messageVisibility(message) !== "visible",
      ).length,
  );

  function isStreamingTarget(index: number): boolean {
    if (!sending() || generationTargetIndex() !== index) return false;
    const action = generationAction();
    return action === "continue" || action === "regenerate";
  }

  function streamingTargetVisible(): boolean {
    if (!sending()) return false;
    const action = generationAction();
    if (action !== "continue" && action !== "regenerate") return false;
    const index = generationTargetIndex();
    if (index < 0) return false;
    return messageRows().some((row) => row.index === index);
  }

  function showStreamingBubble(): boolean {
    return (
      sending() &&
      generationAction() !== "impersonate" &&
      !streamingTargetVisible()
    );
  }

  function applyDisplayRegex(
    text: string,
    placement: number,
    depth: number,
  ): string {
    const scripts = config().prompt_preset?.regex_scripts ?? [];
    if (scripts.length === 0) return text;
    try {
      return Tavern.applyRegexDisplay(
        JSON.stringify(scripts),
        text,
        placement,
        depth,
      );
    } catch {
      return text;
    }
  }

  function displayText(
    text: string,
    placement = 0,
    depth = -1,
  ): string {
    const rendered = renderMacros(
      text,
      selected()?.name ?? "",
      config().user_name || "User",
    );
    if (placement <= 0) return rendered;
    return applyDisplayRegex(rendered, placement, depth);
  }

  function rawMessageText(message: ChatMessage, index: number): string {
    if (isStreamingTarget(index)) {
      const action = generationAction();
      if (action === "continue") return message.mes + streamingText();
      if (action === "regenerate") return streamingText() || message.mes;
    }
    return message.mes;
  }

  function messageDisplayText(message: ChatMessage, index: number): string {
    const raw = rawMessageText(message, index);
    const placement = message.is_user ? 1 : 2;
    const total = currentChat()?.messages.length ?? 1;
    const depth = Math.max(0, total - 1 - index);
    return displayText(raw, placement, depth);
  }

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

  function scheduleScrollToEnd() {
    if (!followOutput() || scrollFrame !== null) return;
    scrollFrame = requestAnimationFrame(() => {
      scrollFrame = null;
      if (followOutput() && messageScroll) {
        messageScroll.scrollToEnd({ animated: false });
      }
    });
  }

  effect(() => {
    currentChat()?.file_name;
    currentChat()?.messages.length;
    streamingText();
    sending();
    generationAction();
    generationTargetIndex();
    scheduleScrollToEnd();
  });

  effect(() => {
    if (keyboard().height > 0) scheduleScrollToEnd();
  });

  effect(() => {
    const list = chatTargets();
    if (list.length > 0) void loadAllChatLists();
  });

  effect(() => {
    const character = selected();
    if (!character) return;
    const timer = setTimeout(() => void ensureCharacterSprites(character), 0);
    return () => clearTimeout(timer);
  });

  effect(() => {
    return () => {
      audioPlayer?.dispose();
      audioPlayer = null;
    };
  });

  effect(() => {
    const query = chatQuery().trim();
    const count = chatTargets().length;
    if (!query || count === 0) return;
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
    const text = draft().trim();
    const hasAttachments = pendingAttachments().length > 0;
    if (sending() || (text === "" && !hasAttachments)) return;
    if (text !== "" && isSlashCommand(text)) {
      draft.set("");
      followOutput.set(true);
      void executeSlashScript(text);
      return;
    }
    followOutput.set(true);
    void sendMessage();
  }

  async function openCheckpointsDialog(position = -1) {
    if (!currentChat()) return;
    try {
      chatError.set("");
      checkpointPosition.set(position);
      checkpointName.set("");
      confirmRestoreCheckpoint.set("");
      checkpoints.set(await loadChatCheckpoints());
      checkpointsOpen.set(true);
    } catch (error) {
      chatError.set(`读取检查点失败：${messageOf(error)}`);
    }
  }

  function closeCheckpointsDialog() {
    checkpointsOpen.set(false);
    confirmRestoreCheckpoint.set("");
  }

  async function saveCheckpointFromDialog() {
    if (checkpointSaving()) return;
    checkpointSaving.set(true);
    try {
      const list = await saveChatCheckpoint(
        checkpointName(),
        checkpointPosition(),
      );
      if (list) {
        checkpoints.set(list);
        checkpointName.set("");
      }
    } finally {
      checkpointSaving.set(false);
    }
  }

  async function restoreCheckpointFromDialog(id: string) {
    if (await restoreChatCheckpoint(id)) {
      closeCheckpointsDialog();
    }
  }

  async function deleteCheckpointFromDialog(id: string) {
    const list = await deleteChatCheckpoint(id);
    if (list) {
      checkpoints.set(list);
      if (confirmRestoreCheckpoint() === id) confirmRestoreCheckpoint.set("");
    }
  }

  function handleMessageScroll(event: ScrollEvent) {
    const contentHeight = event.contentSize.height;
    const offset = event.offset.y;
    const contentChanged =
      Math.abs(contentHeight - lastScrollContentHeight) > 0.5;
    const offsetChanged = Math.abs(offset - lastScrollOffset) > 0.5;
    lastScrollContentHeight = contentHeight;
    lastScrollOffset = offset;
    const distance = contentHeight - offset - event.size.height;
    const nearBottom = distance < 96;
    if (nearBottom) {
      if (!followOutput()) followOutput.set(true);
      return;
    }
    if (contentChanged && !offsetChanged && followOutput()) {
      scheduleScrollToEnd();
      return;
    }
    if (followOutput()) followOutput.set(false);
  }

  function scrollToBottom() {
    followOutput.set(true);
    messageScroll?.scrollToEnd({ animated: true });
  }

  function openConversationContext() {
    void loadWorldBooks();
    void loadQuickReplySets();
    if (compact()) {
      const routes = mobileStack.routes();
      if (routes[routes.length - 1] !== "context") mobileStack.push("context");
    } else {
      contextOpen.set(true);
    }
  }

  function closeConversationContext() {
    if (compact()) {
      if (mobileStack.routes()[mobileStack.routes().length - 1] === "context") {
        mobileStack.pop();
      }
    } else {
      contextOpen.set(false);
    }
  }

  function pickChat(character: CharacterItem, chat: ChatItem) {
    if (sending()) return;
    editingIndex.set(-1);
    messageMenu.set(-1);
    contextOpen.set(false);
    followOutput.set(true);
    openMobileChat();
    void openChat(chat, character);
  }

  function beginNewChatWith(character: CharacterItem) {
    if (sending()) return;
    newChatPickerOpen.set(false);
    editingIndex.set(-1);
    messageMenu.set(-1);
    contextOpen.set(false);
    followOutput.set(true);
    openMobileChat();
    void startNewChatFor(character);
  }

  function startNewChat() {
    if (sending()) return;
    const filter = characterFilter();
    if (filter !== "all") {
      const character = chatTargets().find((item) => item.avatar === filter);
      if (character) {
        beginNewChatWith(character);
        return;
      }
    }
    const list = chatTargets();
    if (list.length === 0) return;
    if (list.length === 1) {
      beginNewChatWith(list[0]);
      return;
    }
    newChatPickerOpen.set(true);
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

  async function openChatManagerFor(
    character: CharacterItem,
    chat: ChatItem,
    mode: "default" | "rename" | "delete" = "default",
  ) {
    if (sending()) return;
    editingIndex.set(-1);
    messageMenu.set(-1);
    contextOpen.set(false);
    followOutput.set(true);
    await openChat(chat, character);
    if (currentChat()?.file_name !== chat.file_name) return;
    if (selected()?.avatar !== character.avatar) return;
    if (compact()) openMobileChat();
    renamingChat.set(false);
    confirmDeleteChat.set(false);
    chatManagerOpen.set(true);
    if (mode === "rename") {
      renameDraft.set(chat.file_name.replace(/\.jsonl$/i, ""));
      renamingChat.set(true);
    } else if (mode === "delete") {
      confirmDeleteChat.set(true);
    }
  }

  function beginRenameChat() {
    const chat = currentChat();
    if (!chat) return;
    renameDraft.set(chat.file_name.replace(/\.jsonl$/i, ""));
    renamingChat.set(true);
    confirmDeleteChat.set(false);
    chatManagerOpen.set(true);
  }

  function beginDeleteChat() {
    if (!currentChat()) return;
    renamingChat.set(false);
    confirmDeleteChat.set(true);
    chatManagerOpen.set(true);
  }

  function messageActionItems(
    index: number,
    message: ChatMessage,
    isLast: boolean,
  ) {
    const visibility = messageVisibility(message);
    const items: {
      id: string;
      label: string;
      testID: string;
      disabled?: boolean;
      destructive?: boolean;
    }[] = [
      { id: "copy", label: "复制消息", testID: `copy-message-${index}` },
      {
        id: "edit",
        label: "编辑消息",
        testID: `edit-message-${index}`,
        disabled: sending(),
      },
      {
        id: "branch",
        label: "从这里创建分支",
        testID: `branch-message-${index}`,
        disabled: sending(),
      },
      {
        id: "checkpoint",
        label: "保存为检查点",
        testID: `checkpoint-message-${index}`,
        disabled: sending(),
      },
      {
        id: "visibility-visible",
        label: "恢复显示",
        testID: `visibility-visible-${index}`,
        disabled: sending() || visibility === "visible",
      },
      {
        id: "visibility-prompt-only",
        label: "设为仅提示词（聊天中隐藏）",
        testID: `visibility-prompt-only-${index}`,
        disabled: sending() || visibility === "prompt_only",
      },
      {
        id: "visibility-hidden",
        label: "设为隐藏（不进入提示词）",
        testID: `visibility-hidden-${index}`,
        disabled: sending() || visibility === "hidden",
      },
    ];
    items.push(
      {
        id: "translate",
        label: t("chat.action.translate"),
        testID: `translate-message-${index}`,
        disabled:
          sending() || translatingMessageIndex() >= 0 || !message.mes.trim(),
      },
      {
        id: "generate-image",
        label: t("chat.action.generateImage"),
        testID: `generate-image-message-${index}`,
        disabled: sending() || imageBusy(),
      },
      {
        id: "speak",
        label: t("chat.action.speak"),
        testID: `speak-message-${index}`,
        disabled: sending() || ttsBusy() || !message.mes.trim(),
      },
    );
    if (message.extra?.translation?.text) {
      items.push({
        id: "clear-translation",
        label: t("chat.action.clearTranslation"),
        testID: `clear-translation-message-${index}`,
        disabled: sending(),
      });
    }
    if (!message.is_user && isLast && !sending()) {
      items.push({
        id: "regenerate",
        label: "重新生成回复",
        testID: "regenerate-message",
      });
    }
    if (!message.is_user && swipeList(message).length > 1) {
      items.push({
        id: "delete-swipe",
        label: "删除当前候选回复",
        testID: `delete-swipe-${index}`,
        disabled: sending(),
      });
    }
    items.push({
      id: "delete",
      label: "删除消息",
      testID: `delete-message-${index}`,
      disabled: sending(),
      destructive: true,
    });
    return items;
  }

  function openImageDialog(message: ChatMessage, index: number) {
    imageTargetIndex.set(index);
    imagePrompt.set(message.mes.trim().slice(0, 600));
    imageError.set("");
    imageDialogOpen.set(true);
  }

  async function confirmGenerateImage() {
    if (imageBusy()) return;
    const character = selected();
    const chat = currentChat();
    const target = imageTargetIndex();
    if (!character || !chat || target < 0) return;
    const prompt = imagePrompt().trim();
    if (!prompt) {
      imageError.set("请输入生图提示词");
      return;
    }
    try {
      imageBusy.set(true);
      imageError.set("");
      const result = await generateImage(prompt);
      await addMessageAttachment(
        character,
        chat.file_name,
        target,
        result.attachment,
      );
      imageDialogOpen.set(false);
      notice.set("已生成图片并附加到消息");
    } catch (error) {
      imageError.set(`生成图片失败：${messageOf(error)}`);
    } finally {
      imageBusy.set(false);
    }
  }

  async function speakMessage(message: ChatMessage) {
    if (ttsBusy()) return;
    const text = message.mes.trim();
    if (!text) return;
    try {
      ttsBusy.set(true);
      chatError.set("");
      const audio = await synthesizeSpeech(text);
      audioPlayer?.dispose();
      audioPlayer = null;
      const source = audio.path ? `file://${audio.path}` : audio.data_url;
      const player = new AudioPlayer(source);
      audioPlayer = player;
      player.on("end", () => {
        player.dispose();
        if (audioPlayer === player) audioPlayer = null;
      });
      player.on("error", (error) => {
        chatError.set(`语音播放失败：${error.code}`);
        player.dispose();
        if (audioPlayer === player) audioPlayer = null;
      });
      await player.play();
      notice.set("开始播放语音");
    } catch (error) {
      chatError.set(`语音合成失败：${messageOf(error)}`);
    } finally {
      ttsBusy.set(false);
    }
  }

  async function transcribeAudioFile() {
    if (transcribing()) return;
    try {
      transcribing.set(true);
      chatError.set("");
      const picked = await pickFile({
        title: t("chat.transcribe"),
        filters: [
          {
            name: "音频文件",
            extensions: ["mp3", "wav", "m4a", "ogg", "webm", "flac"],
          },
        ],
      });
      if (!picked) return;
      const text = await transcribeAudio(picked.name, picked.bytes);
      if (!text) throw new Error("未识别到语音内容");
      draft.set(draft().trim() ? `${draft().trim()} ${text}` : text);
      notice.set("语音已转写");
    } catch (error) {
      chatError.set(`语音转写失败：${messageOf(error)}`);
    } finally {
      transcribing.set(false);
    }
  }

  function messageAttachmentTray(message: ChatMessage, index: number) {
    const attachments = message.extra?.attachments ?? [];
    if (!attachments || attachments.length === 0) return null;
    return (
      <View
        testID={`message-attachments-${index}`}
        class="flex-row flex-wrap gap-2"
      >
        <Each of={attachments} key={(attachment) => attachment.id}>
          {(attachment, itemIndex) => (
            <View
              testID={`message-attachment-${index}-${itemIndex()}`}
              class="gap-1 rounded-xl border border-border bg-background/80 p-1.5"
            >
              {isImageAttachment(attachment()) && attachment().data_url ? (
                <Image
                  testID={`message-attachment-image-${index}-${itemIndex()}`}
                  src={attachment().data_url!}
                  class="overflow-hidden rounded-lg"
                  style={{ width: 128, height: 128 }}
                />
              ) : null}
              <View class="flex-row items-center gap-1.5">
                <Text
                  class="max-w-40 text-xs text-card-foreground"
                  style={{ numberOfLines: 1 }}
                >
                  {attachment().name}
                </Text>
                <Text class="text-[11px] text-muted-foreground">
                  {formatAttachmentSize(attachment().size)}
                </Text>
                {!sending() ? (
                  <ActionButton
                    testID={`message-attachment-remove-${index}-${itemIndex()}`}
                    label="×"
                    tone="ghost"
                    accessibilityLabel="移除附件"
                    hitSlop={6}
                    class="h-6 px-1.5"
                    onPress={() => {
                      const character = selected();
                      const chat = currentChat();
                      if (!character || !chat) return;
                      void removeMessageAttachment(
                        character,
                        chat.file_name,
                        index,
                        attachment().id,
                      );
                    }}
                  />
                ) : null}
              </View>
            </View>
          )}
        </Each>
      </View>
    );
  }

  function runMessageAction(
    index: number,
    message: ChatMessage,
    isLast: boolean,
    action: string,
  ) {
    if (action === "copy") {
      void Clipboard.writeText(message.mes);
      notice.set("已复制消息");
      return;
    }
    if (action === "edit") {
      editingText.set(message.mes);
      editingIndex.set(index);
      return;
    }
    const character = selected();
    const chat = currentChat();
    if (!character || !chat) return;
    if (action === "branch") {
      void branchChat(character, chat.file_name, index);
    } else if (action === "checkpoint") {
      void openCheckpointsDialog(index);
    } else if (action === "translate") {
      void translateMessage(character, chat.file_name, index);
    } else if (action === "clear-translation") {
      void clearMessageTranslation(character, chat.file_name, index);
    } else if (action === "generate-image") {
      openImageDialog(message, index);
    } else if (action === "speak") {
      void speakMessage(message);
    } else if (action === "visibility-visible") {
      void setMessageVisibility(character, chat.file_name, index, "visible");
    } else if (action === "visibility-prompt-only") {
      void setMessageVisibility(character, chat.file_name, index, "prompt_only");
    } else if (action === "visibility-hidden") {
      void setMessageVisibility(character, chat.file_name, index, "hidden");
    } else if (action === "regenerate" && isLast) {
      void regenerateReply();
    } else if (action === "delete-swipe") {
      void deleteSwipe(
        character,
        chat.file_name,
        index,
        swipePosition(message),
      );
    } else if (action === "delete") {
      void deleteMessage(character, chat.file_name, index);
    }
  }

  function runChatMenuAction(
    character: CharacterItem,
    chat: ChatItem,
    action: string,
  ) {
    if (action === "open") pickChat(character, chat);
    if (action === "rename") {
      void openChatManagerFor(character, chat, "rename");
    }
    if (action === "duplicate") {
      void (async () => {
        await openChat(chat, character);
        await duplicateChat(character, chat.file_name);
      })();
    }
    if (action === "export-json") void exportChat(character, chat.file_name);
    if (action === "export-txt") void exportChatTxt(character, chat.file_name);
    if (action === "delete") {
      void openChatManagerFor(character, chat, "delete");
    }
  }

  function chatContextMenu(
    character: CharacterItem,
    chat: ChatItem,
    trigger: ReturnType<typeof View>,
  ) {
    const menuItemClass =
      "rounded-lg px-3 py-2 text-sm text-card-foreground hover:bg-muted active:opacity-80";
    const disabled = sending();
    const isCurrent =
      selected()?.avatar === character.avatar &&
      currentChat()?.file_name === chat.file_name;
    return (
      <ContextMenu
        testID={`chat-context-menu-${chat.file_name}`}
        trigger={trigger}
        popupClass="min-w-48 rounded-xl border border-border bg-card p-1.5"
        items={[
          { id: "open", label: "打开聊天", disabled: disabled || isCurrent },
          { id: "rename", label: "重命名…", disabled },
          { id: "duplicate", label: "复制为新聊天", disabled },
          { id: "export-json", label: "导出 JSONL" },
          { id: "export-txt", label: "导出 TXT" },
          {
            id: "delete",
            label: "删除聊天…",
            disabled,
            destructive: true,
          },
        ]}
        onSelect={(event) => runChatMenuAction(character, chat, event.id)}
      >
        <MenuItem
          testID={`chat-menu-open-${chat.file_name}`}
          disabled={disabled || isCurrent}
          onSelect={() => pickChat(character, chat)}
          class={menuItemClass}
        >
          <Text class="text-sm text-card-foreground">打开聊天</Text>
        </MenuItem>
        <MenuItem
          testID={`chat-menu-rename-${chat.file_name}`}
          disabled={disabled}
          onSelect={() => void openChatManagerFor(character, chat, "rename")}
          class={menuItemClass}
        >
          <Text class="text-sm text-card-foreground">重命名…</Text>
        </MenuItem>
        <MenuItem
          testID={`chat-menu-duplicate-${chat.file_name}`}
          disabled={disabled}
          onSelect={() => runChatMenuAction(character, chat, "duplicate")}
          class={menuItemClass}
        >
          <Text class="text-sm text-card-foreground">复制为新聊天</Text>
        </MenuItem>
        <MenuItem
          testID={`chat-menu-export-json-${chat.file_name}`}
          onSelect={() => runChatMenuAction(character, chat, "export-json")}
          class={menuItemClass}
        >
          <Text class="text-sm text-card-foreground">导出 JSONL</Text>
        </MenuItem>
        <MenuItem
          testID={`chat-menu-export-txt-${chat.file_name}`}
          onSelect={() => runChatMenuAction(character, chat, "export-txt")}
          class={menuItemClass}
        >
          <Text class="text-sm text-card-foreground">导出 TXT</Text>
        </MenuItem>
        <MenuSeparator class="my-1 h-px bg-border" />
        <MenuItem
          testID={`chat-menu-delete-${chat.file_name}`}
          disabled={disabled}
          destructive
          onSelect={() => void openChatManagerFor(character, chat, "delete")}
          class={`${menuItemClass} data-destructive:text-destructive data-destructive:hover:bg-destructive/10`}
        >
          <Text class="text-sm text-destructive">删除聊天…</Text>
        </MenuItem>
      </ContextMenu>
    );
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

  function exportCurrentChatTxt() {
    const character = selected();
    const chat = currentChat();
    if (!character || !chat) return;
    closeChatManager();
    void exportChatTxt(character, chat.file_name);
  }

  function deleteCurrentChat(mode: "simple" | "promote" | "tree" = "simple") {
    const character = selected();
    const chat = currentChat();
    if (!character || !chat) return;
    closeChatManager();
    void deleteChat(character, chat.file_name, mode);
  }

  function toggleChatExpanded(character: CharacterItem, fileName: string) {
    const key = chatRowKey(character, fileName);
    const row = chatRows().find(
      (item) => chatRowKey(item.character, item.chat.file_name) === key,
    );
    const currentlyExpanded = row?.expanded ?? false;
    const expanded = expandedChats();
    const currentFile = currentChat()?.file_name ?? "";
    const currentKey = selected()
      ? chatRowKey(selected()!, currentFile)
      : "";
    const collapsedState = collapsedChats();
    const collapsed =
      collapsedState.file === currentKey ? collapsedState.nodes : [];
    if (currentlyExpanded) {
      collapsedChats.set({
        file: currentKey,
        nodes: Array.from(new Set([...collapsed, key])),
      });
      expandedChats.set(expanded.filter((item) => item !== key));
    } else {
      collapsedChats.set({
        file: currentKey,
        nodes: collapsed.filter((item) => item !== key),
      });
      expandedChats.set(Array.from(new Set([...expanded, key])));
    }
  }

  function runQuickAction(action: "continue" | "impersonate" | "nudge") {
    if (sending()) return;
    followOutput.set(true);
    if (action === "continue") void continueReply();
    if (action === "impersonate") void impersonateReply();
    if (action === "nudge") void nudgeReply();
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

  function openMobileChat() {
    chatMobilePane.set("chat");
    if (!compact()) return;
    const routes = mobileStack.routes();
    if (routes[routes.length - 1] !== "chat") {
      mobileStack.push("chat");
    }
  }

  function selectConversationContext() {
    if (compact()) {
      const routes = mobileStack.routes();
      if (routes[routes.length - 1] === "context") {
        mobileStack.pop();
      } else {
        openConversationContext();
      }
      return;
    }
    if (contextOpen()) {
      contextOpen.set(false);
    } else {
      openConversationContext();
    }
  }

  const showSidebar = computed(
    () => !compact() || chatMobilePane() === "list" || !selected(),
  );
  const showChatPane = computed(
    () => !compact() || (chatMobilePane() === "chat" && !!selected()),
  );
  const canRegenerate = computed(() => {
    const chat = currentChat();
    const messages = chat?.messages ?? [];
    return (
      !sending() &&
      messages.length > 0 &&
      !messages[messages.length - 1].is_user
    );
  });

  const nativeHeaderStyle = {
    backgroundColor: token("card"),
    color: token("card-foreground"),
    tintColor: token("primary"),
  };

  const chatListActions = (): HeaderAction[] => [
    {
      key: "manage-groups",
      testID: "manage-groups",
      label: "群聊管理",
      icon: "more",
      onPress: () => {
        editingIndex.set(-1);
        contextOpen.set(false);
        page.set("library");
        librarySection.set("groups");
        librarySubpage.set(false);
      },
    },
    ...(selected()
      ? [
          {
            key: "import-chat-url",
            testID: "import-chat-url",
            label: "从链接导入聊天",
            icon: "link" as const,
            disabled: sending(),
            onPress: () => {
              editingIndex.set(-1);
              contextOpen.set(false);
              void importChatFromUrl();
            },
          },
          {
            key: "import-chat",
            testID: "import-chat",
            label: "导入聊天",
            icon: "import" as const,
            disabled: sending(),
            onPress: () => {
              editingIndex.set(-1);
              contextOpen.set(false);
              void importChat();
            },
          },
          {
            key: "new-chat",
            testID: "new-chat",
            label: t("chat.newChat"),
            icon: "add" as const,
            disabled: sending(),
            onPress: startNewChat,
          },
        ]
      : []),
    {
      key: "open-search",
      testID: "open-search",
      label: "搜索全部内容",
      icon: "search",
      onPress: () => searchOpen.set(true),
    },
  ];

  const chatHeaderActions = (): HeaderAction[] => [
    ...(!modelReady()
      ? [
          {
            key: "configure-model",
            testID: "configure-model",
            label: t("chat.configureModel"),
            icon: "settings" as const,
            onPress: () => {
              openSettings("model");
            },
          },
        ]
      : []),
    ...(selected()
      ? [
          {
            key: "chat-context",
            testID: "chat-context",
            label: contextOpen()
              ? "收起本次对话信息面板"
              : t("chat.context"),
            icon: "info" as const,
            onPress: selectConversationContext,
          },
        ]
      : []),
    ...(currentChat()
      ? [
          {
            key: "chat-more",
            testID: "chat-more",
            label: "聊天管理",
            icon: "more" as const,
            menu: [
              {
                id: "rename",
                label: "重命名聊天",
                testID: "rename-chat",
                icon: "edit" as const,
                disabled: sending(),
              },
              {
                id: "duplicate",
                label: "复制为新聊天",
                testID: "duplicate-chat",
                icon: "duplicate" as const,
                disabled: sending(),
              },
              {
                id: "export-json",
                label: "导出 JSONL",
                testID: "export-chat",
                icon: "export" as const,
              },
              {
                id: "export-txt",
                label: "导出 TXT",
                testID: "export-chat-txt",
                icon: "export" as const,
              },
              {
                id: "delete",
                label: "删除聊天",
                testID: "delete-chat",
                icon: "delete" as const,
                destructive: true,
                disabled: sending(),
              },
            ],
            onSelect: (id: string) => {
              if (id === "rename") beginRenameChat();
              if (id === "duplicate") duplicateCurrentChat();
              if (id === "export-json") exportCurrentChat();
              if (id === "export-txt") exportCurrentChatTxt();
              if (id === "delete") beginDeleteChat();
            },
          },
        ]
      : []),
  ];

  const chatListHeaderRight = <HeaderToolbar actions={chatListActions} />;

  const chatHeaderRight = <HeaderToolbar actions={chatHeaderActions} />;

  const characterFilterControl = (
    <Select
      testID="character-select"
      items={[
        { value: "all", title: "全部角色" },
        ...chatTargets().map((character) => ({
          value: character.avatar,
          title: isGroupCharacter(character)
            ? `群聊 · ${character.name}`
            : character.name,
        })),
      ]}
      value={characterFilter()}
      searchable
      searchTestID="character-search"
      searchAccessibilityLabel="搜索角色"
      searchPlaceholder="搜索角色"
      accessibilityLabel={
        activeFilterCharacter()
          ? `按角色筛选聊天，当前 ${activeFilterCharacter()!.name}`
          : "按角色筛选聊天，当前全部"
      }
      popupClass="min-w-64 rounded-xl border border-border bg-card p-1.5"
      searchClass="mx-1 mt-1 rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
      itemClass="group rounded-xl focus:bg-muted selected:bg-muted"
      empty={
        <Text class="px-3 py-4 text-center text-xs text-muted-foreground">
          没有匹配的角色
        </Text>
      }
      renderItem={(entry) => {
        const character = chatTargets().find(
          (item) => item.avatar === entry.value,
        );
        return (
          <View
            testID={`character-row-${entry.title}`}
            class="flex-row items-center gap-3 px-3 py-2.5"
          >
            {character ? (
              <CharacterAvatar character={character} size={32} />
            ) : null}
            <View class="flex-1 gap-0.5">
              <Text
                class="text-sm font-medium text-card-foreground"
                style={{ numberOfLines: 1 }}
              >
                {entry.title}
              </Text>
              {character?.creator ? (
                <Text
                  class="text-xs text-muted-foreground"
                  style={{ numberOfLines: 1 }}
                >
                  {character.creator}
                </Text>
              ) : null}
            </View>
            {characterFilter() === entry.value ? (
              <Text class="text-xs text-primary">当前</Text>
            ) : null}
          </View>
        );
      }}
      trigger={
        <View
          testID="character-switcher"
          accessibilityLabel={
            activeFilterCharacter()
              ? `按角色筛选聊天，当前 ${activeFilterCharacter()!.name}`
              : "按角色筛选聊天，当前全部"
          }
          class="h-8 flex-row items-center gap-1.5 rounded-lg px-1.5 active:opacity-70"
        >
          {activeFilterCharacter() ? (
            <CharacterAvatar character={activeFilterCharacter()!} size={22} />
          ) : null}
          <Text
            class="text-sm font-medium text-card-foreground"
            style={{ numberOfLines: 1 }}
          >
            {activeFilterCharacter()?.name ?? t("chat.filterAll")}
          </Text>
          <Text class="text-xs text-muted-foreground">▾</Text>
        </View>
      }
      onChange={(event) => {
        characterFilter.set(event.value ?? "all");
      }}
    />
  );

  const sidebarView = (
        <View
          class={
            compact()
              ? "flex-1 flex-col bg-card"
              : nativeSplit()
                ? "flex-1 flex-col border-r border-border bg-card"
                : "flex-col border-r border-border bg-card"
          }
          style={
            nativeSplit()
              ? undefined
              : { width: compact() ? "100%" : medium() ? 272 : 304 }
          }
        >
          {!nativeSplit() && !compact() ? (
            <View class="px-3 pt-2">{characterFilterControl}</View>
          ) : null}
          <View class="gap-2 px-3 pb-2 pt-2">
            <View class="flex-row items-center justify-between gap-2 px-1 pb-1">
              <View class="flex-row items-center gap-2">
                <Text class="text-xs font-medium text-muted-foreground">
                  {t("chat.sessions")}
                </Text>
                <Text class="text-xs text-muted-foreground">
                  {visibleChatCount()}
                </Text>
              </View>
              {chatTargets().length > 0 && !compact() ? (
                <View class="flex-row items-center gap-1.5">
                  <ActionButton
                    testID="import-chat-url"
                    label={t("chat.link")}
                    tone="outline"
                    disabled={!selected() || sending()}
                    onPress={() => {
                      editingIndex.set(-1);
                      contextOpen.set(false);
                      void importChatFromUrl();
                    }}
                  />
                  <ActionButton
                    testID="import-chat"
                    label={t("chat.import")}
                    tone="outline"
                    disabled={!selected() || sending()}
                    onPress={() => {
                      editingIndex.set(-1);
                      contextOpen.set(false);
                      void importChat();
                    }}
                  />
                  <ActionButton
                    testID="new-chat"
                    label={t("chat.newChat")}
                    tone="primary"
                    disabled={sending()}
                    onPress={startNewChat}
                  />
                </View>
              ) : null}
            </View>

            {chatTargets().length > 0 ? (
              <Input
                testID="chat-search"
                accessibilityLabel={t("chat.searchChats")}
                value={chatQuery()}
                placeholder={t("chat.searchPlaceholder")}
                onChange={(event: { value: string }) =>
                  chatQuery.set(event.value)
                }
                class="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
              />
            ) : null}
          </View>

          {chatTargets().length > 0 && chatQuery().trim() !== "" ? (
            <List
              testID="chat-list"
              each={filteredChats()}
              keyExtractor={(entry) =>
                `${entry.character.avatar}:${entry.chat.file_name}`
              }
              estimatedItemSize={78}
              class="flex-1"
              contentClass="gap-1 px-2 pb-4"
              empty={
                <Text class="px-2 py-3 text-xs text-muted-foreground">
                  {visibleChatCount() === 0 ? "还没有聊天" : "没有匹配的聊天"}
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
                    accessibilityLabel={`${entry().chat.file_name}，${entry().chat.chat_items} 条消息`}
                    accessibilityState={{
                      selected: !compact() && entry().current,
                    }}
                    onPress={() =>
                      pickChat(entry().character, entry().chat)
                    }
                    class={`flex-row items-center gap-3 px-2 py-2.5 ${
                      !compact() && entry().current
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
                        {entry().chat.file_name}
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
          ) : chatTargets().length > 0 ? (
            <List
              testID="chat-list"
              each={chatRows()}
              keyExtractor={(row) =>
                `${row.character.avatar}:${row.chat.file_name}`
              }
              estimatedItemSize={78}
              class="flex-1"
              contentClass="gap-1 px-2 pb-4"
              empty={
                <Text class="px-2 py-3 text-xs text-muted-foreground">
                  {visibleChatCount() === 0 ? "还没有聊天" : "没有匹配的聊天"}
                </Text>
              }
            >
              {(row) =>
                chatContextMenu(
                  row().character,
                  row().chat,
                  <View
                    class={`flex-row items-center gap-1 px-2 py-2.5 ${
                      !compact() && row().current
                        ? "rounded-xl bg-muted"
                        : ""
                    }`}
                    style={{ paddingLeft: 8 + row().depth * 14 }}
                  >
                    {row().childCount > 0 ? (
                      <ActionButton
                        testID={`chat-toggle-${row().chat.file_name}`}
                        label={row().expanded ? "▾" : "▸"}
                        tone="ghost"
                        accessibilityLabel={
                          row().expanded ? "折叠子分支" : "展开子分支"
                        }
                        class="h-6 px-1.5"
                        onPress={() =>
                          toggleChatExpanded(
                            row().character,
                            row().chat.file_name,
                          )
                        }
                      />
                    ) : (
                      <View style={{ width: 22 }} />
                    )}
                    <View
                      testID={`chat-row-${row().chat.file_name}`}
                      role="button"
                      accessibilityLabel={`${row().chat.file_name}，${row().chat.chat_items} 条消息`}
                      accessibilityState={{
                        selected: !compact() && row().current,
                      }}
                      onPress={() => pickChat(row().character, row().chat)}
                      class="flex-1 flex-row items-center gap-3"
                    >
                      <CharacterAvatar character={row().character} size={40} />
                      <View class="flex-1 gap-0.5">
                        <Text
                          class="text-sm font-medium text-card-foreground"
                          style={{ numberOfLines: 1 }}
                        >
                          {row().chat.file_name}
                        </Text>
                        <Text
                          class="text-xs text-muted-foreground"
                          style={{ numberOfLines: 1 }}
                        >
                          {row().chat.chat_items} 条 ·{" "}
                          {row().chat.last_message}
                        </Text>
                        {row().chat.parent_id ? (
                          <Text
                            class="text-xs text-muted-foreground"
                            style={{ numberOfLines: 1 }}
                          >
                            分支 · 从第{" "}
                            {(row().chat.branch_index ?? 0) + 1} 条
                            {row().chat.branch_label
                              ? ` · ${row().chat.branch_label}`
                              : ""}
                          </Text>
                        ) : null}
                        {row().childCount > 0 ? (
                          <Text
                            testID={`chat-child-count-${row().chat.file_name}`}
                            class="text-xs text-muted-foreground"
                          >
                            {row().expanded
                              ? `子分支 ${row().childCount}`
                              : `子分支 ${row().childCount}（已折叠）`}
                          </Text>
                        ) : null}
                        {row().chat.snippet ? (
                          <Text
                            testID={`chat-snippet-${row().chat.file_name}`}
                            class="text-xs text-muted-foreground"
                            style={{ numberOfLines: 2 }}
                          >
                            {row().chat.snippet}
                          </Text>
                        ) : null}
                      </View>
                      <Text class="text-xs text-muted-foreground">›</Text>
                    </View>
                  </View>,
                )
              }
            </List>
          ) : null}
        </View>
  );
  const chatView = (
        <View class="flex-1 bg-background">
          {selected() ? (
            <View class="flex-1 flex-row">
              <View class="flex-1 flex-col">
                {compact() || nativeSystemHeader() ? (
                  currentChatPath().length > 1 ? (
                    <View
                      testID="chat-breadcrumb"
                      class="flex-row flex-wrap items-center gap-1 border-b border-border bg-card px-2.5 py-1.5"
                    >
                      <Each
                        of={currentChatPath()}
                        key={(node) => node.file_name}
                      >
                        {(node, index) => (
                          <View class="flex-row items-center gap-1">
                            {index() > 0 ? (
                              <Text class="text-xs text-muted-foreground">
                                /
                              </Text>
                            ) : null}
                            <ActionButton
                              testID={`chat-breadcrumb-${index()}`}
                              label={chatStem(node().file_name)}
                              tone={
                                node().file_name === currentChat()?.file_name
                                  ? "primary"
                                  : "ghost"
                              }
                              class="h-6 px-1.5"
                              onPress={() => pickChat(selected()!, node())}
                            />
                          </View>
                        )}
                      </Each>
                    </View>
                  ) : null
                ) : (
                  <View class="gap-3 border-b border-border bg-card px-4 py-3">

                  <View
                    class={
                      compact()
                        ? "flex-row items-center justify-between gap-1.5"
                        : "flex-row flex-wrap items-center justify-between gap-3"
                    }
                  >
                    <View
                      class={
                        compact()
                          ? "flex-1 flex-row items-center gap-2"
                          : "flex-1 flex-row items-center gap-3"
                      }
                      style={{ minWidth: compact() ? 0 : 180 }}
                    >
                      <CharacterAvatar
                        character={selected()!}
                        size={compact() ? 26 : 36}
                      />
                      <View class="flex-1 gap-0.5">
                        <Text
                          class={
                            compact()
                              ? "text-sm font-semibold text-foreground"
                              : "text-base font-semibold text-foreground"
                          }
                          style={{ numberOfLines: 1 }}
                        >
                          {selected()!.name}
                        </Text>
                        {compact() ? null : (
                          <Text
                            class="text-xs text-muted-foreground"
                            style={{ numberOfLines: 1 }}
                          >
                            {currentChat()?.file_name ?? "选择或创建聊天"}
                          </Text>
                        )}
                      </View>
                    </View>
                    <View
                      class={
                        compact()
                          ? "flex-row items-center gap-1"
                          : "flex-row flex-wrap items-center gap-2"
                      }
                    >
                      {!modelReady() ? (
                        <ActionButton
                          testID="configure-model"
                          label={compact() ? t("chat.configureCompact") : t("chat.configureModel")}
                          tone="primary"
                          onPress={() => {
                            openSettings("model");
                          }}
                        />
                      ) : null}
                      {selected() ? (
                        <ActionButton
                          testID="chat-context"
                          label={compact() ? t("chat.contextCompact") : t("chat.context")}
                          hitSlop={compact() ? 8 : undefined}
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
                        <MoreMenu
                          testID="chat-more"
                          accessibilityLabel="聊天管理"
                          label={compact() ? "⋯" : t("chat.more")}
                          items={[
                            { id: "rename", label: "重命名聊天", testID: "rename-chat", disabled: sending() },
                            { id: "duplicate", label: "复制为新聊天", testID: "duplicate-chat", disabled: sending() },
                            { id: "checkpoints", label: "检查点", testID: "open-checkpoints", disabled: sending() },
                            { id: "export-json", label: "导出 JSONL", testID: "export-chat" },
                            { id: "export-txt", label: "导出 TXT", testID: "export-chat-txt" },
                            { id: "delete", label: "删除聊天", testID: "delete-chat", destructive: true, disabled: sending() },
                          ]}
                          onSelect={(id) => {
                            if (id === "rename") beginRenameChat();
                            if (id === "duplicate") duplicateCurrentChat();
                            if (id === "checkpoints") void openCheckpointsDialog(-1);
                            if (id === "export-json") exportCurrentChat();
                            if (id === "export-txt") exportCurrentChatTxt();
                            if (id === "delete") beginDeleteChat();
                          }}
                        />
                      ) : null}
                    </View>
                  </View>
                  {currentChatPath().length > 1 ? (
                    <View
                      testID="chat-breadcrumb"
                      class="flex-row flex-wrap items-center gap-1"
                    >
                      <Each
                        of={currentChatPath()}
                        key={(node) => node.file_name}
                      >
                        {(node, index) => (
                          <View class="flex-row items-center gap-1">
                            {index() > 0 ? (
                              <Text class="text-xs text-muted-foreground">
                                /
                              </Text>
                            ) : null}
                            <ActionButton
                              testID={`chat-breadcrumb-${index()}`}
                              label={chatStem(node().file_name)}
                              tone={
                                node().file_name === currentChat()?.file_name
                                  ? "primary"
                                  : "ghost"
                              }
                              class="h-6 px-1.5"
                              onPress={() => pickChat(selected()!, node())}
                            />
                          </View>
                        )}
                      </Each>
                    </View>
                  ) : null}
                  </View>
                )}

                <View class="flex-1" style={{ position: "relative" }}>
                <Scroll
                  testID="chat-messages"
                  class="flex-1"
                  keyboardDismissMode="interactive"
                  keyboardShouldPersistTaps="handled"
                  ref={(node) => (messageScroll = node)}
                  onScroll={handleMessageScroll}
                >
                  <View
                    testID="chat-messages-inner"
                    class={
                      compactMessages()
                        ? compact()
                          ? "gap-1.5 py-2"
                          : "gap-2.5 py-3"
                        : compact()
                          ? "gap-2.5 py-3"
                          : "gap-4 py-5"
                    }
                    style={{
                      ...chatWidthStyle(),
                      width: "100%",
                      alignSelf: "center",
                      paddingLeft: compact() ? 12 : 24,
                      paddingRight: compact() ? 12 : 24,
                    }}
                  >
                    <Each
                      of={messageRows()}
                      key={(row) => String(row.index)}
                    >
                      {(row) => (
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
                                : row().message.is_user
                                  ? "flex-end"
                                  : "flex-start",
                          }}
                        >
                          <View
                            class={
                              compactMessages()
                                ? compact()
                                  ? "gap-1 rounded-2xl border px-2.5 py-1.5"
                                  : "gap-1.5 rounded-2xl border px-3 py-2"
                                : compact()
                                  ? "gap-1.5 rounded-2xl border px-3 py-2"
                                  : "gap-2 rounded-2xl border px-4 py-3"
                            }
                            style={{
                              maxWidth: "100%",
                              backgroundColor: row().message.is_user
                                ? token("primary")
                                : token("card"),
                              borderWidth: row().message.is_user ? 0 : 1,
                              borderColor: token("border"),
                            }}
                          >
                            <View class="flex-row flex-wrap items-center gap-2">
                              {!row().message.is_user ? (
                                <CharacterAvatar
                                  character={
                                    groupSpeakerCharacter(row().message) ??
                                    selected()!
                                  }
                                  size={messageAvatarSize()}
                                  testID={
                                    spriteForMessage(
                                      row().message,
                                      characterSprites(),
                                    )
                                      ? `message-sprite-${row().index}`
                                      : `message-avatar-${row().index}`
                                  }
                                  overrideSrc={
                                    spriteForMessage(
                                      row().message,
                                      characterSprites(),
                                    )?.data_url
                                  }
                                />
                              ) : null}
                              <Text
                                class="text-xs font-medium"
                                style={{
                                  color: row().message.is_user
                                    ? token("primary-foreground")
                                    : token("muted-foreground"),
                                  opacity: 0.85,
                                }}
                              >
                                {row().message.is_user
                                  ? "你"
                                  : isGroupCharacter(selected())
                                    ? row().message.name ||
                                      groupActiveSpeakerName() ||
                                      selected()?.name
                                    : selected()?.name ?? row().message.name}
                              </Text>
                              {preferences().show_timestamps &&
                              row().message.send_date ? (
                                <Text
                                  testID={`message-timestamp-${row().index}`}
                                  class="text-[11px]"
                                  style={{
                                    color: row().message.is_user
                                      ? token("primary-foreground")
                                      : token("muted-foreground"),
                                    opacity: 0.7,
                                  }}
                                >
                                  {row().message.send_date}
                                </Text>
                              ) : null}
                              {messageVisibility(row().message) !==
                              "visible" ? (
                                <Text
                                  testID={`message-visibility-${row().index}`}
                                  class="rounded-full border border-border px-1.5 py-0.5 text-xs text-muted-foreground"
                                >
                                  {messageVisibility(row().message) ===
                                  "hidden"
                                    ? "隐藏"
                                    : "仅提示词"}
                                </Text>
                              ) : null}
                            </View>

                            {editingIndex() === row().index ? (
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
                                      const target = row().index;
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
                            ) : row().message.is_user ? (
                              <Text
                                class="text-sm"
                                style={{ color: token("primary-foreground") }}
                              >
                                {messageDisplayText(row().message, row().index)}
                              </Text>
                            ) : (
                              <TextView
                                class="text-sm"
                                markdown={messageDisplayText(row().message, row().index)}
                                selectable
                                options={{ streaming: isStreamingTarget(row().index) }}
                                streamingCaret={
                                  isStreamingTarget(row().index) ? (
                                    <Text class="text-sm text-muted-foreground">▍</Text>
                                  ) : undefined
                                }
                              />
                            )}
                            {translatingMessageIndex() === row().index ? (
                              <Text
                                testID={`translation-busy-${row().index}`}
                                class="text-xs text-muted-foreground"
                              >
                                {t("chat.translating")}
                              </Text>
                            ) : null}
                            {row().message.extra?.translation?.text ? (
                              <View
                                testID={`message-translation-${row().index}`}
                                class="gap-0.5 border-t border-border/60 pt-1.5"
                              >
                                <Text
                                  class="text-[11px] font-medium"
                                  style={{
                                    color: row().message.is_user
                                      ? token("primary-foreground")
                                      : token("muted-foreground"),
                                    opacity: 0.75,
                                  }}
                                >
                                  {t("chat.translation.label")}
                                  {row().message.extra?.translation?.target_language
                                    ? ` · ${row().message.extra?.translation?.target_language}`
                                    : ""}
                                </Text>
                                <Text
                                  class="text-sm"
                                  style={{
                                    color: row().message.is_user
                                      ? token("primary-foreground")
                                      : token("card-foreground"),
                                  }}
                                >
                                  {row().message.extra?.translation?.text}
                                </Text>
                              </View>
                            ) : null}
                            {messageAttachmentTray(row().message, row().index)}
                          </View>

                          {editingIndex() !== row().index ? (
                            <View
                              class="flex-row flex-wrap items-center gap-1"
                              style={{
                                justifyContent: row().message.is_user
                                  ? "flex-end"
                                  : "flex-start",
                              }}
                            >
                              {!row().message.is_user &&
                              swipeList(row().message).length > 1 ? (
                                <View class="flex-row items-center gap-0.5">
                                  <ActionButton
                                    testID={`swipe-prev-${row().index}`}
                                    label="‹"
                                    tone="ghost"
                                    accessibilityLabel="上一个候选回复"
                                    hitSlop={8}
                                    class="h-7 px-2"
                                    disabled={
                                      sending() || swipePosition(row().message) === 0
                                    }
                                    onPress={() => {
                                      const character = selected();
                                      const chat = currentChat();
                                      if (!character || !chat) return;
                                      const position = swipePosition(row().message);
                                      if (position > 0) {
                                        void switchSwipe(
                                          character,
                                          chat.file_name,
                                          row().index,
                                          position - 1,
                                        );
                                      }
                                    }}
                                  />
                                  <Text
                                    testID={`swipe-indicator-${row().index}`}
                                    class="text-xs text-muted-foreground"
                                  >
                                    {`${swipePosition(row().message) + 1}/${swipeList(row().message).length}`}
                                  </Text>
                                  <ActionButton
                                    testID={`swipe-next-${row().index}`}
                                    label="›"
                                    tone="ghost"
                                    accessibilityLabel="下一个候选回复"
                                    hitSlop={8}
                                    class="h-7 px-2"
                                    disabled={
                                      sending() ||
                                      swipePosition(row().message) >=
                                        swipeList(row().message).length - 1
                                    }
                                    onPress={() => {
                                      const character = selected();
                                      const chat = currentChat();
                                      if (!character || !chat) return;
                                      const position = swipePosition(row().message);
                                      if (
                                        position <
                                        swipeList(row().message).length - 1
                                      ) {
                                        void switchSwipe(
                                          character,
                                          chat.file_name,
                                          row().index,
                                          position + 1,
                                        );
                                      }
                                    }}
                                  />
                                </View>
                              ) : null}
                              <MoreMenu
                                testID={`message-more-${row().index}`}
                                label="⋯"
                                tone="ghost"
                                accessibilityLabel="消息操作"
                                class="h-7 px-2"
                                items={messageActionItems(
                                  row().index,
                                  row().message,
                                  row().index ===
                                    (currentChat()?.messages.length ?? 0) - 1,
                                )}
                                onSelect={(id) =>
                                  runMessageAction(
                                    row().index,
                                    row().message,
                                    row().index ===
                                      (currentChat()?.messages.length ?? 0) - 1,
                                    id,
                                  )
                                }
                              />
                            </View>
                          ) : null}
                        </View>
                      )}
                    </Each>

                    {showStreamingBubble() ? (
                      <View
                        class="gap-2 rounded-2xl border border-border px-4 py-3"
                        style={{
                          maxWidth: compact() ? "92%" : "82%",
                          alignSelf: "flex-start",
                          backgroundColor: token("card"),
                        }}
                      >
                        <View class="flex-row items-center gap-2">
                          <CharacterAvatar
                            character={
                              groupActiveSpeakerCharacter() ?? selected()!
                            }
                            size={messageAvatarSize()}
                          />
                          <Text class="text-xs font-medium text-muted-foreground">
                            {isGroupCharacter(selected())
                              ? groupActiveSpeakerName() || selected()?.name
                              : selected()?.name}
                          </Text>
                        </View>
                        {streamingText() ? (
                          <TextView
                            class="text-sm"
                            markdown={displayText(streamingText(), 2, 0)}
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
                        class={compact() ? "py-6" : "py-12"}
                      />
                    ) : null}
                  </View>
                </Scroll>
                {!followOutput() &&
                (currentChat()?.messages.length ?? 0) > 0 ? (
                  <View
                    style={{
                      position: "absolute",
                      right: compact() ? 12 : 20,
                      bottom: compact() ? 10 : 16,
                    }}
                  >
                    <ActionButton
                      testID="scroll-to-bottom"
                      label="↓ 回到底部"
                      tone="outline"
                      onPress={scrollToBottom}
                    />
                  </View>
                ) : null}
                </View>

                <View
                  class={
                    compact()
                      ? "gap-1.5 border-t border-border bg-card px-2.5 py-2"
                      : "gap-2 border-t border-border bg-card px-4 py-3"
                  }
                >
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
                  {pendingAttachments().length > 0 ? (
                    <View
                      testID="pending-attachments"
                      class="flex-row flex-wrap gap-2"
                    >
                      <Each of={pendingAttachments()} key={(attachment) => attachment.id}>
                        {(attachment, index) => (
                          <View
                            testID={`pending-attachment-${index()}`}
                            class="flex-row items-center gap-2 rounded-xl border border-border bg-background px-2 py-1.5"
                          >
                            {isImageAttachment(attachment()) &&
                            attachment().data_url ? (
                              <Image
                                testID={`pending-attachment-image-${index()}`}
                                src={attachment().data_url!}
                                class="overflow-hidden rounded-lg"
                                style={{ width: 30, height: 30 }}
                              />
                            ) : null}
                            <View class="gap-0.5">
                              <Text
                                class="text-xs text-card-foreground"
                                style={{ numberOfLines: 1 }}
                              >
                                {attachment().name}
                              </Text>
                              <Text class="text-[10px] text-muted-foreground">
                                {formatAttachmentSize(attachment().size)}
                              </Text>
                            </View>
                            <ActionButton
                              testID={`remove-pending-attachment-${index()}`}
                              label="×"
                              tone="ghost"
                              accessibilityLabel="移除待发送附件"
                              hitSlop={6}
                              class="h-7 px-2"
                              disabled={sending()}
                              onPress={() =>
                                removePendingAttachment(attachment().id)
                              }
                            />
                          </View>
                        )}
                      </Each>
                    </View>
                  ) : null}
                  <View class="flex-row items-end gap-2">
                    <MoreMenu
                      testID="chat-input-actions"
                      accessibilityLabel={t("chat.quickActions")}
                      label="⋯"
                      tone="outline"
                      size="md"
                      class={compact() ? "h-10 w-10 px-0" : undefined}
                      items={[
                        {
                          id: "regenerate",
                          label: "重新生成回复",
                          testID: "input-action-regenerate",
                          disabled: !canRegenerate(),
                        },
                        {
                          id: "continue",
                          label: "续写",
                          testID: "input-action-continue",
                          disabled:
                            sending() ||
                            !currentChat() ||
                            (currentChat()?.messages.length ?? 0) === 0,
                        },
                        {
                          id: "impersonate",
                          label: "代写",
                          testID: "input-action-impersonate",
                          disabled: sending() || !currentChat(),
                        },
                        {
                          id: "nudge",
                          label: "旁白推进",
                          testID: "input-action-nudge",
                          disabled: sending() || !currentChat(),
                        },
                        {
                          id: "context",
                          label: t("chat.context"),
                          testID: "input-action-context",
                        },
                        ...(nonVisibleMessageCount() > 0
                          ? [
                              {
                                id: "hidden",
                                label: showHiddenMessages()
                                  ? `收起隐藏消息 (${nonVisibleMessageCount()})`
                                  : `显示隐藏消息 (${nonVisibleMessageCount()})`,
                                testID: "input-action-hidden",
                              },
                            ]
                          : []),
                        {
                          id: "transcribe",
                          label: t("chat.transcribe"),
                          testID: "input-action-transcribe",
                          disabled: sending() || transcribing(),
                        },
                      ]}
                      onSelect={(id) => {
                        if (id === "regenerate") void regenerateReply();
                        if (id === "continue") runQuickAction("continue");
                        if (id === "impersonate") runQuickAction("impersonate");
                        if (id === "nudge") runQuickAction("nudge");
                        if (id === "context") selectConversationContext();
                        if (id === "hidden") {
                          showHiddenMessages.set(!showHiddenMessages());
                        }
                        if (id === "transcribe") void transcribeAudioFile();
                      }}
                    />
                    <ActionButton
                      testID="attach-button"
                      label="📎"
                      tone="outline"
                      size="md"
                      accessibilityLabel={t("chat.attach")}
                      disabled={sending()}
                      class={compact() ? "h-10 w-10 px-0" : "h-9 w-9 px-0"}
                      onPress={() => void pickAttachment()}
                    />
                    <Input
                      testID="message-input"
                      accessibilityLabel="输入消息"
                      value={draft()}
                      placeholder={t("chat.inputPlaceholder", {
                        name: selected()?.name ?? "角色",
                      })}
                      multiline
                      submitBehavior={platform.desktop ? "submit" : "newline"}
                      returnKeyType={platform.desktop ? "send" : "default"}
                      ios={{
                        keyboardAppearance: colorScheme(),
                        inputAccessoryViewID: "chat-input-accessory",
                      }}
                      onSubmit={submitDraft}
                      onChange={(event: { value: string }) =>
                        draft.set(event.value)
                      }
                      class={
                        compact()
                          ? "flex-1 rounded-xl border border-border bg-background px-3 py-1.5 text-sm text-foreground"
                          : "flex-1 rounded-2xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
                      }
                      style={{
                        minHeight: compact() ? 40 : 44,
                        maxHeight: compact() ? 110 : 140,
                      }}
                    />
                    {sending() ? (
                      <ActionButton
                        testID="cancel-button"
                        label={t("chat.stop")}
                        tone="destructive"
                        size="md"
                        hitSlop={compact() ? 4 : undefined}
                        onPress={cancelGeneration}
                      />
                    ) : (
                      <ActionButton
                        testID="send-button"
                        label={t("chat.send")}
                        tone="primary"
                        size="md"
                        hitSlop={compact() ? 4 : undefined}
                        class={compact() ? "h-10 px-3.5" : undefined}
                        disabled={
                          draft().trim() === "" &&
                          pendingAttachments().length === 0
                        }
                        onPress={submitDraft}
                      />
                    )}
                  </View>
                </View>
              </View>

              {!compact() && contextOpen() ? (
                <ConversationContext onClose={() => contextOpen.set(false)} />
              ) : null}
            </View>
          ) : (
            <EmptyState
              glyph="💬"
              title={t("chat.emptyTitle")}
              class="flex-1"
            >
              <ActionButton
                label={t("chat.importCharacter")}
                tone="primary"
                size="md"
                disabled={importing()}
                onPress={importCharacter}
              />
            </EmptyState>
          )}
          <AppDialog
            open={imageDialogOpen()}
            testID="image-gen-dialog"
            accessibilityLabel={t("chat.imageDialogTitle")}
            width={520}
            panelClass="gap-3"
            onCancel={() => {
              if (!imageBusy()) imageDialogOpen.set(false);
            }}
          >
            <Text class="text-sm font-semibold text-card-foreground">
              {t("chat.imageDialogTitle")}
            </Text>
            <Field
              label={t("chat.imagePrompt")}
              testID="image-prompt-input"
              value={imagePrompt()}
              multiline
              minHeight={96}
              onChange={(value) => imagePrompt.set(value)}
            />
            <View class="flex-row flex-wrap items-center justify-end gap-2">
              <ActionButton
                testID="image-generate-cancel"
                label="取消"
                tone="outline"
                disabled={imageBusy()}
                onPress={() => imageDialogOpen.set(false)}
              />
              <ActionButton
                testID="image-generate-confirm"
                label={
                  imageBusy()
                    ? t("chat.generatingImage")
                    : t("chat.imageConfirm")
                }
                tone="primary"
                disabled={imageBusy()}
                onPress={() => void confirmGenerateImage()}
              />
            </View>
          </AppDialog>
        </View>
  );

  return (
    <View
      class="flex-1 bg-background"
      style={{ flexDirection: compact() ? "column" : "row" }}
    >
      {nativeSplit() ? (
        <SplitView
          testID="chat-split"
          class="flex-1"
          sidebarWidth={{
            min: 240,
            ideal: medium() ? 272 : 304,
            max: 420,
          }}
          sidebar={
            <NavStack
              testID="chat-sidebar-stack"
              class="flex-1"
              state={sidebarStack}
            >
              {() => (
                <NavPage
                  testID="chat-sidebar-page"
                  title="聊天"
                  header={
                    <DesktopNavHeader
                      title="聊天"
                      leading={characterFilterControl}
                    />
                  }
                  headerLeft={characterFilterControl}
                  headerRight={chatListHeaderRight}
                  headerStyle={nativeHeaderStyle}
                  headerVisible={nativeSystemHeader()}
                >
                  {sidebarView}
                </NavPage>
              )}
            </NavStack>
          }
          detail={
            <NavStack
              testID="chat-detail-stack"
              class="flex-1"
              state={chatDetailStack}
            >
              {() => (
                <NavPage
                  testID="chat-detail-page"
                  title={selected()?.name ?? "聊天"}
                  headerRight={chatHeaderRight}
                  headerStyle={nativeHeaderStyle}
                  headerVisible={nativeSystemHeader()}
                >
                  {chatView}
                </NavPage>
              )}
            </NavStack>
          }
        />
      ) : compact() ? (
        <NavStack
          testID="chat-nav"
          class="flex-1"
          state={mobileStack}
          onChange={(event) => {
            const top = event.routes[event.routes.length - 1];
            if (top === "chat" || top === "context") {
              chatMobilePane.set("chat");
            } else {
              chatMobilePane.set("list");
              editingIndex.set(-1);
              messageMenu.set(-1);
              contextOpen.set(false);
            }
          }}
        >
          {(route) =>
            route === "list" ? (
              <NavPage
                testID="chat-list-page"
                title="聊天"
                headerStyle={nativeHeaderStyle}
                headerLeft={characterFilterControl}
                headerRight={chatListHeaderRight}
                ios={
                  nativeIOSHeader()
                    ? { headerRightItems: headerItems(chatListActions()) }
                    : undefined
                }
              >
                {sidebarView}
              </NavPage>
            ) : route === "context" ? (
              <NavPage
                testID="context-page"
                title={t("chat.context")}
                headerStyle={nativeHeaderStyle}
                hidesBottomBarWhenPushed
              >
                <ConversationContext
                  compactMode
                  onClose={closeConversationContext}
                />
              </NavPage>
            ) : (
              <NavPage
                testID="chat-page"
                title={selected()?.name ?? "聊天"}
                headerStyle={nativeHeaderStyle}
                headerRight={chatHeaderRight}
                ios={
                  nativeIOSHeader()
                    ? { headerRightItems: headerItems(chatHeaderActions()) }
                    : undefined
                }
                hidesBottomBarWhenPushed
              >
                {chatView}
              </NavPage>
            )
          }
        </NavStack>
      ) : (
        <>
          {showSidebar() ? sidebarView : null}
          {showChatPane() ? chatView : null}
        </>
      )}

      {newChatPickerOpen() ? (
        <AppDialog
          open={newChatPickerOpen()}
          animation="fade"
          testID="new-chat-character-dialog"
          accessibilityLabel="选择角色开始新聊天"
          width={compact() ? "100%" : 360}
          top={64}
          panelTestID="new-chat-character-panel"
          panelClass="gap-3"
          onCancel={() => newChatPickerOpen.set(false)}
        >
          <Text class="text-base font-semibold text-card-foreground">
            选择角色开始新聊天
          </Text>
          <List
            testID="new-chat-character-list"
            each={chatTargets()}
            keyExtractor={(character) => character.avatar}
            estimatedItemSize={56}
            style={{
              height: Math.min(320, Math.max(72, chatTargets().length * 64)),
            }}
            contentClass="gap-1"
            empty={
              <Text class="px-2 py-3 text-xs text-muted-foreground">
                还没有角色
              </Text>
            }
          >
            {(character) => (
              <View
                testID={`new-chat-character-${character().name}`}
                role="button"
                accessibilityLabel={`用 ${character().name} 开始新聊天`}
                onPress={() => beginNewChatWith(character())}
                class="flex-row items-center gap-3 rounded-xl px-2 py-2.5 active:opacity-80"
              >
                <CharacterAvatar character={character()} size={36} />
                <View class="flex-1 gap-0.5">
                  <Text
                    class="text-sm font-medium text-card-foreground"
                    style={{ numberOfLines: 1 }}
                  >
                    {character().name}
                  </Text>
                  {character().creator ? (
                    <Text
                      class="text-xs text-muted-foreground"
                      style={{ numberOfLines: 1 }}
                    >
                      {character().creator}
                    </Text>
                  ) : null}
                </View>
                <Text class="text-xs text-muted-foreground">›</Text>
              </View>
            )}
          </List>
          <View class="flex-row justify-end">
            <ActionButton
              testID="cancel-new-chat-character"
              label="取消"
              tone="outline"
              onPress={() => newChatPickerOpen.set(false)}
            />
          </View>
        </AppDialog>
      ) : null}

      {checkpointsOpen() && currentChat() ? (
        <AppDialog
          open={checkpointsOpen()}
          animation="fade"
          testID="checkpoints-dialog"
          accessibilityLabel="聊天检查点"
          width={compact() ? "100%" : 420}
          top={56}
          panelTestID="checkpoints-panel"
          panelClass="gap-4"
          onCancel={closeCheckpointsDialog}
        >
          <View class="flex-row items-start justify-between gap-2">
            <View class="flex-1 gap-0.5">
              <Text class="text-base font-semibold text-card-foreground">
                聊天检查点
              </Text>
              <Text class="text-xs text-muted-foreground">
                {checkpointPosition() >= 0
                  ? `快照到第 ${checkpointPosition() + 1} 条消息`
                  : "快照当前全部消息与元数据"}
              </Text>
            </View>
            <ActionButton
              testID="close-checkpoints"
              label="关闭"
              tone="ghost"
              onPress={closeCheckpointsDialog}
            />
          </View>
          <View class="gap-2 rounded-xl border border-border bg-background p-2.5">
            <Input
              testID="checkpoint-name-input"
              accessibilityLabel="检查点名称"
              value={checkpointName()}
              placeholder="检查点名称（留空自动命名）"
              onChange={(event: { value: string }) =>
                checkpointName.set(event.value)
              }
              class="w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground"
            />
            <View class="flex-row justify-end">
              <ActionButton
                testID="save-checkpoint"
                label={checkpointSaving() ? "保存中…" : "保存检查点"}
                tone="primary"
                disabled={checkpointSaving() || sending()}
                onPress={() => void saveCheckpointFromDialog()}
              />
            </View>
          </View>
          <Scroll class="max-h-72">
            <View class="gap-2">
              {checkpoints().length === 0 ? (
                <Text class="py-3 text-center text-xs text-muted-foreground">
                  还没有检查点
                </Text>
              ) : null}
              <Each of={checkpoints()} key={(item) => item.id}>
                {(item, index) => (
                  <View
                    testID={`checkpoint-row-${index()}`}
                    class="gap-2 rounded-xl border border-border bg-background p-2.5"
                  >
                    <View class="gap-0.5">
                      <Text class="text-sm font-medium text-card-foreground">
                        {item().name}
                      </Text>
                      <Text class="text-xs text-muted-foreground">
                        {`${item().message_count} 条消息 · ${
                          item().preview || "无预览"
                        }`}
                      </Text>
                    </View>
                    {confirmRestoreCheckpoint() === item().id ? (
                      <View class="gap-2 rounded-lg border border-destructive bg-card p-2">
                        <Text class="text-xs text-muted-foreground">
                          恢复会覆盖当前消息；恢复前会自动保存一份「恢复前自动备份」。
                        </Text>
                        <View class="flex-row flex-wrap justify-end gap-2">
                          <ActionButton
                            testID={`confirm-restore-checkpoint-${index()}`}
                            label="确认恢复"
                            tone="destructive"
                            disabled={sending()}
                            onPress={() =>
                              void restoreCheckpointFromDialog(item().id)
                            }
                          />
                          <ActionButton
                            testID={`cancel-restore-checkpoint-${index()}`}
                            label="取消"
                            tone="outline"
                            onPress={() => confirmRestoreCheckpoint.set("")}
                          />
                        </View>
                      </View>
                    ) : (
                      <View class="flex-row flex-wrap justify-end gap-2">
                        <ActionButton
                          testID={`restore-checkpoint-${index()}`}
                          label="恢复"
                          tone="outline"
                          disabled={sending()}
                          onPress={() =>
                            confirmRestoreCheckpoint.set(item().id)
                          }
                        />
                        <ActionButton
                          testID={`delete-checkpoint-${index()}`}
                          label="删除"
                          tone="ghost"
                          disabled={sending()}
                          onPress={() =>
                            void deleteCheckpointFromDialog(item().id)
                          }
                        />
                      </View>
                    )}
                  </View>
                )}
              </Each>
            </View>
          </Scroll>
        </AppDialog>
      ) : null}

      {chatManagerOpen() && currentChat() ? (
        <AppDialog
          open={chatManagerOpen()}
          animation="fade"
          testID="chat-manager-dialog"
          accessibilityLabel={renamingChat() ? "重命名聊天" : "删除聊天"}
          width={compact() ? "100%" : 380}
          top={56}
          panelTestID="chat-manager-panel"
          panelClass="gap-4"
          onCancel={closeChatManager}
        >
          <View class="flex-row items-start justify-between gap-2">
            <View class="flex-1 gap-0.5">
              <Text class="text-base font-semibold text-card-foreground">
                {renamingChat() ? "重命名聊天" : "删除聊天"}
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
                  onPress={closeChatManager}
                />
              </View>
            </View>
          ) : confirmDeleteChat() ? (
            currentChildCount() > 0 ? (
              <View class="gap-2 rounded-xl border border-destructive bg-background p-2.5">
                <Text class="text-xs text-muted-foreground">
                  当前聊天有 {currentChildCount()} 个子分支，请选择删除方式：
                </Text>
                <ActionButton
                  testID="confirm-delete-chat"
                  label="仅删除当前分支（子分支上移）"
                  tone="destructive"
                  disabled={sending()}
                  onPress={() => deleteCurrentChat("promote")}
                  class="w-full"
                />
                <ActionButton
                  testID="confirm-delete-chat-tree"
                  label="删除整个分支树"
                  tone="destructive"
                  disabled={sending()}
                  onPress={() => deleteCurrentChat("tree")}
                  class="w-full"
                />
                <ActionButton
                  testID="cancel-delete-chat"
                  label="取消"
                  tone="outline"
                  onPress={closeChatManager}
                  class="w-full"
                />
              </View>
            ) : (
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
                    onPress={() => deleteCurrentChat("simple")}
                  />
                  <ActionButton
                    testID="cancel-delete-chat"
                    label="取消"
                    tone="outline"
                    onPress={closeChatManager}
                  />
                </View>
              </View>
            )
          ) : null}
        </AppDialog>
      ) : null}




    </View>
  );
}
