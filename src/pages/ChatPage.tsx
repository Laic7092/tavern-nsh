import {
  AudioPlayer,
  Clipboard,
  colorScheme,
  computed,
  effect,
  Image,
  keymap,
  List,
  Scroll,
  signal,
  Text,
  token,
  View,
  type ScrollEvent,
  type ScrollRef,
} from "nsh";
import {
  AlertDialog,
  Button,
  ContextMenu,
  Input,
  Menu,
  MenuItem,
  MenuSeparator,
  NavPage,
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
  chatStack,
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
  importChatLore,
  importing,
  loadAllChatLists,
  loadChatBindings,
  loadPromptPresets,
  loadChatCheckpoints,
  loadPromptPreviewDetail,
  loadWorldBooks,
  messageOf,
  notice,
  openSettings,
  openSearch,
  nudgeReply,
  openChat,
  openChatPane,
  openLibrarySection,
  openContextAsset,
  openContextSettings,
  openCharacterDetail,
  openManage,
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
  sendGroupTurn,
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
import type {
  CharacterItem,
  ChatCheckpointItem,
  ChatItem,
  ChatMessage,
  MessageAttachment,
  PromptPreviewDetail,
} from "../types";
import {
  executeQuickReply,
  executeSlashScript,
  isSlashCommand,
} from "../slashCommands";
import type { CharacterChatEntry } from "../store";
import { CharacterAvatar } from "../components/CharacterAvatar";
import { HeaderToolbar, headerItems, type HeaderAction } from "../headerActions";
import { ListDetailLayout } from "../components/ListDetail";
import { ActionButton, AppDialog, AppSelect, confirmDelete as confirmDestructiveDelete, DesktopNavHeader, DialogScroll, EmptyState, Field, MoreMenu } from "../components/ui";
import { chatInputKeyProps, isCompact, isTerminalIdiom, keyboardHeight, usesNativeIOSHeader, usesSystemHeader } from "../adaptation";
import { toastSignal } from "../toast";
import { renderMacros } from "../macros";
import { Tavern } from "tavern-nsh-native";
import {
  chatWidthStyle,
  messageAvatarSize,
  preferences,
} from "../preferences";
import { t } from "../i18n";
import { AppIcon } from "../icons";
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
import { pickImport } from "../filePicker";
import { fileFilter, fileStem } from "../fileFormats";
import { speakerModeLabel } from "../groupPresentation";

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

function chatKey(chat: { chat_id?: string | null; file_name: string }): string {
  return chat.chat_id ?? chat.file_name;
}

function chatStem(fileName: string): string {
  return fileStem(fileName);
}

/** Hide auto-generated chat names behind a short date/time label; legacy millis names still parse. */
function chatDisplayName(fileName: string): string {
  const stem = fileStem(fileName);
  const auto = /^default_.+? - (\d{4})-(\d{2})-(\d{2})@(\d{2})h(\d{2})m(\d{2})s$/.exec(stem);
  if (auto) return `${auto[2]}-${auto[3]} ${auto[4]}:${auto[5]}`;
  const millis = /^(?:default_.+?|.+?) - (\d{13})(?: \((\d+)\))?$/.exec(stem);
  if (millis) {
    const date = new Date(Number(millis[1]));
    const pad = (value: number) => String(value).padStart(2, "0");
    const label = `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
    return millis[2] ? `${label} (${millis[2]})` : label;
  }
  const plain = /^default_.+?((?: \(\d+\))?)$/.exec(stem);
  if (plain) return plain[1] ? `默认会话${plain[1]}` : "默认会话";
  return stem;
}

function chatPathLabel(fileName: string, list: ChatItem[]): string {
  const chain: string[] = [];
  const seen = new Set<string>();
  let cursor = list.find((chat) => chat.file_name === fileName);
  while (cursor && !seen.has(cursor.file_name)) {
    seen.add(cursor.file_name);
    chain.push(chatDisplayName(cursor.file_name));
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
              {currentChat() ? ` · ${chatDisplayName(currentChat()!.file_name)}` : ""}
            </Text>
            <Text class="text-[11px] text-muted-foreground">
              只调整本次对话；全局资产从下方入口编辑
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
          {selected() ? (
            <View
              testID="context-assets-panel"
              class="gap-2 rounded-xl border border-border bg-background p-3"
            >
              <View class="flex-row items-center justify-between gap-2">
                <View class="flex-1 gap-0.5">
                  <Text class="text-xs font-semibold text-card-foreground">
                    角色与资产
                  </Text>
                  <Text
                    class="text-xs text-muted-foreground"
                    style={{ numberOfLines: 1 }}
                  >
                    {isGroupCharacter(selected())
                      ? `群聊 · ${selected()!.name}`
                      : selected()!.name}
                  </Text>
                </View>
                <ActionButton
                  testID="context-edit-character"
                  label="编辑角色"
                  tone="outline"
                  onPress={() =>
                    openCharacterDetail(selected(), { contextual: true })
                  }
                />
              </View>
              <View class="flex-row flex-wrap gap-1.5">
                <ActionButton
                  testID="context-open-worldinfo"
                  label="世界书"
                  tone="ghost"
                  onPress={() => openContextAsset("worldinfo")}
                />
                <ActionButton
                  testID="context-open-prompts"
                  label="提示词预设"
                  tone="ghost"
                  onPress={() => openContextAsset("prompts")}
                />
                <ActionButton
                  testID="context-open-persona"
                  label="人设"
                  tone="ghost"
                  onPress={() => openContextAsset("persona")}
                />
                <ActionButton
                  testID="context-open-quickreplies"
                  label="快捷回复"
                  tone="ghost"
                  onPress={() => openContextAsset("quickreplies")}
                />
                <ActionButton
                  testID="context-open-regex"
                  label="正则"
                  tone="ghost"
                  onPress={() => openContextAsset("regex")}
                />
              </View>
              <View class="flex-row flex-wrap items-center gap-1.5 border-t border-border pt-2">
                {isGroupCharacter(selected()) ? (
                  <ActionButton
                    testID="context-open-groups"
                    label="群聊管理"
                    tone="ghost"
                    onPress={() => openContextAsset("groups")}
                  />
                ) : null}
                <ActionButton
                  testID="context-open-settings"
                  label="模型与生成设置"
                  tone="ghost"
                  onPress={() => openContextSettings("model")}
                />
              </View>
            </View>
          ) : null}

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
                模式：{speakerModeLabel(activeGroup()!.speaker_mode)}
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
                (config().user_name)}
              {chatBindings()?.persona_id ? "（聊天指定）" : "（跟随全局）"}
            </Text>
            <AppSelect
              testID="chat-persona-select"
              triggerTestID="chat-persona-trigger"
              pickerTitle="聊天人设"
              items={[
                {
                  value: "",
                  title: `跟随全局（${config().user_name}）`,
                },
                ...(config().personas ?? []).map((persona) => ({
                  value: persona.id,
                  title: persona.name,
                })),
              ]}
              value={chatBindings()?.persona_id ?? ""}
              accessibilityLabel="聊天人设"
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
            <AppSelect
              testID="chat-preset-select"
              triggerTestID="chat-preset-trigger"
              pickerTitle="聊天提示词预设"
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
              <View class="flex-row items-center gap-2">
                <Text class="flex-1 text-xs text-muted-foreground">
                  还没有世界书，可从「世界书」入口导入。
                </Text>
                <ActionButton
                  testID="chat-open-worldinfo"
                  label="管理世界书"
                  tone="outline"
                  onPress={() => openContextAsset("worldinfo")}
                />
              </View>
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
            <AppSelect
              testID="chat-lore-select"
              triggerTestID="chat-lore-trigger"
              pickerTitle="聊天世界书"
              items={[
                { value: "", title: "未绑定聊天世界书" },
                ...worldBooks().map((book) => ({
                  value: book.file_id,
                  title: book.name || book.file_id,
                })),
              ]}
              value={chatBindings()?.chat_lore ?? ""}
              accessibilityLabel="聊天世界书"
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
              上下文用量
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

        </View>
      </Scroll>
    </View>
  );
}

export function ChatPage() {
  const chatQuery = signal("");
  const newChatPickerOpen = signal(false);
  const chatManagerOpen = signal(false);
  const renamingChat = signal(false);
  const renameDraft = signal("");
  const editingIndex = signal(-1);
  const editingText = signal("");
  const expandedReasoningIndex = signal(-1);
  const contextOpen = signal(false);
  const sidebarCollapsed = signal(false);
  const collapsedCharacter = signal("");
  const quickTrayOpen = signal(false);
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
  let messageScroll: ScrollRef | null = null;
  let lastScrollContentHeight = 0;
  let lastScrollOffset = 0;
  let scrollFrame: number | null = null;
  const modelReady = () => config().base_url !== "" && config().model !== "";
  const tokenDialogIndex = signal(-1);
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

  toastSignal(() => notice(), () => notice.set(""), {
    testID: "notice-text",
    when: () => page() === "chat",
  });

  toastSignal(() => chatError(), () => chatError.set(""), { tone: "error", testID: "chat-error" });

  toastSignal(() => charactersError(), () => charactersError.set(""), {
    tone: "error",
    testID: "characters-error",
    when: () => page() === "chat",
  });

  toastSignal(() => groupError(), () => groupError.set(""), {
    tone: "error",
    testID: "group-error",
    when: () => page() === "chat",
  });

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
    const selectedCharacter = selected();
    const currentFile = currentChat()?.file_name ?? "";
    const entries = allChats();
    return chatSearchResults().map((entry) => {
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

  const visibleChatCount = computed(() => allChats().length);

  const characterChatCounts = computed(() => {
    const counts = new Map<string, number>();
    for (const entry of allChats()) {
      counts.set(
        entry.character.avatar,
        (counts.get(entry.character.avatar) ?? 0) + 1,
      );
    }
    return counts;
  });

  const chatRows = computed(() => {
    const character = selected();
    if (!character) {
      return [] as {
        character: CharacterItem;
        chat: ChatItem;
        depth: number;
        childCount: number;
        expanded: boolean;
        current: boolean;
      }[];
    }
    const list = allChats()
      .filter((entry) => entry.character.avatar === character.avatar)
      .map((entry) => entry.chat);
    if (list.length === 0) return [];
    const currentFile = currentChat()?.file_name ?? "";
    const currentKey = currentFile
      ? chatRowKey(character, currentFile)
      : "";
    const expanded = new Set(expandedChats());
    const collapsedState = collapsedChats();
    const collapsed = new Set(
      collapsedState.file === currentKey ? collapsedState.nodes : [],
    );
    const ancestors = currentAncestorFiles();
    const { children, roots } = buildChatTree(list);
    const rows: {
      character: CharacterItem;
      chat: ChatItem;
      depth: number;
      childCount: number;
      expanded: boolean;
      current: boolean;
    }[] = [];
    const seen = new Set<string>();
    const walk = (chat: ChatItem, depth: number) => {
      if (seen.has(chat.file_name)) return;
      seen.add(chat.file_name);
      const key = chatRowKey(character, chat.file_name);
      const kids = children.get(chat.file_name) ?? [];
      const isExpanded =
        (expanded.has(key) || ancestors.has(chat.file_name)) &&
        !collapsed.has(key);
      rows.push({
        character,
        chat,
        depth,
        childCount: kids.length,
        expanded: isExpanded,
        current: currentFile === chat.file_name,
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
          showHiddenMessages() || row.message.visibility === "visible",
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

  const recentChat = computed(() => {
    const entries = allChats();
    if (entries.length === 0) return null;
    return [...entries].sort(
      (left, right) =>
        (right.chat.last_message_date ?? 0) -
        (left.chat.last_message_date ?? 0),
    )[0];
  });


  const nonVisibleMessageCount = computed(
    () =>
      (currentChat()?.messages ?? []).filter(
        (message) => message.visibility !== "visible",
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
      config().user_name,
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
    return displayText(raw, message.display_placement, message.display_depth);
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
    if (keyboardHeight() > 0) scheduleScrollToEnd();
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

  let lastBindingKey = "";
  effect(() => {
    const character = selected();
    const chat = currentChat();
    const key = `${character?.avatar ?? ""}:${chat?.file_name ?? ""}`;
    if (!character || !chat || key === lastBindingKey) return;
    lastBindingKey = key;
    void loadChatBindings().catch(() => undefined);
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

  let wasSending = false;
  let autoGroupTimer: ReturnType<typeof setTimeout> | undefined;
  effect(() => {
    const isSending = sending();
    const character = selected();
    const chat = currentChat();
    const group = character ? groupForCharacter(character) : undefined;
    if (autoGroupTimer) {
      clearTimeout(autoGroupTimer);
      autoGroupTimer = undefined;
    }
    const finished = wasSending && !isSending;
    wasSending = isSending;
    if (!finished || !group || group.auto_mode !== true || !chat) return;
    const last = chat.messages[chat.messages.length - 1];
    if (!last || last.is_user) return;
    const delayMs = Math.max(1, group.auto_mode_delay ?? 5) * 1000;
    autoGroupTimer = setTimeout(() => {
      autoGroupTimer = undefined;
      void sendGroupTurn(group.id);
    }, delayMs);
    return () => {
      if (autoGroupTimer) {
        clearTimeout(autoGroupTimer);
        autoGroupTimer = undefined;
      }
    };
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
    if (isCompact()) {
      const routes = chatStack.routes();
      if (routes[routes.length - 1] !== "context") chatStack.push("context");
    } else {
      contextOpen.set(true);
    }
  }

  function closeConversationContext() {
    if (isCompact()) {
      const routes = chatStack.routes();
      if (routes[routes.length - 1] === "context") chatStack.pop();
    } else {
      contextOpen.set(false);
    }
  }

  function pickChat(character: CharacterItem, chat: ChatItem) {
    if (sending()) return;
    editingIndex.set(-1);
    messageMenu.set(-1);
    if (isCompact()) contextOpen.set(false);
    followOutput.set(true);
    openChatPane();
    void openChat(chat, character);
  }

  function beginNewChatWith(character: CharacterItem) {
    if (sending()) return;
    newChatPickerOpen.set(false);
    editingIndex.set(-1);
    messageMenu.set(-1);
    if (isCompact()) contextOpen.set(false);
    followOutput.set(true);
    openChatPane();
    void startNewChatFor(character);
  }

  function startNewChat() {
    if (sending()) return;
    const current = selected();
    if (current) {
      beginNewChatWith(current);
      return;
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
    chatManagerOpen.set(true);
  }

  function closeChatManager() {
    chatManagerOpen.set(false);
    renamingChat.set(false);
  }

  async function openChatManagerFor(
    character: CharacterItem,
    chat: ChatItem,
    mode: "default" | "rename" = "default",
  ) {
    if (sending()) return;
    editingIndex.set(-1);
    messageMenu.set(-1);
    if (isCompact()) contextOpen.set(false);
    followOutput.set(true);
    await openChat(chat, character);
    if (currentChat()?.file_name !== chat.file_name) return;
    if (selected()?.avatar !== character.avatar) return;
    if (isCompact()) openChatPane();
    renamingChat.set(false);
    chatManagerOpen.set(true);
    if (mode === "rename") {
      renameDraft.set(fileStem(chat.file_name));
      renamingChat.set(true);
    }
  }

  async function confirmDeleteChatFor(
    character: CharacterItem,
    chat: ChatItem,
  ) {
    if (sending()) return;
    editingIndex.set(-1);
    messageMenu.set(-1);
    const related = allChats()
      .filter((entry) => entry.character.avatar === character.avatar)
      .map((entry) => entry.chat);
    const childCount = (buildChatTree(related).children.get(chat.file_name) ?? []).length;
    if (childCount > 0) {
      const result = await AlertDialog.show({
        title: "删除聊天",
        description: `当前聊天有 ${childCount} 个子分支，请选择删除方式。`,
        actions: [
          { id: "cancel", label: "取消", role: "cancel" },
          { id: "promote", label: "仅删除当前分支", role: "destructive" },
          { id: "tree", label: "删除整个分支树", role: "destructive" },
        ],
      });
      if (result.action === "promote") void deleteChat(character, chat.file_name, "promote");
      else if (result.action === "tree") void deleteChat(character, chat.file_name, "tree");
      return;
    }
    const ok = await confirmDestructiveDelete({
      title: "删除聊天",
      description: "删除后无法恢复，确定删除当前聊天吗？",
      confirmLabel: "确认删除",
    });
    if (ok) void deleteChat(character, chat.file_name);
  }

  function beginRenameChat() {
    const chat = currentChat();
    if (!chat) return;
    renameDraft.set(fileStem(chat.file_name));
    renamingChat.set(true);
    chatManagerOpen.set(true);
  }

  async function beginDeleteChat() {
    if (!currentChat() || sending()) return;
    renamingChat.set(false);
    if (currentChildCount() > 0) {
      const result = await AlertDialog.show({
        title: "删除聊天",
        description: `当前聊天有 ${currentChildCount()} 个子分支，请选择删除方式。`,
        actions: [
          { id: "cancel", label: "取消", role: "cancel" },
          { id: "promote", label: "仅删除当前分支", role: "destructive" },
          { id: "tree", label: "删除整个分支树", role: "destructive" },
        ],
      });
      if (result.action === "promote") deleteCurrentChat("promote");
      else if (result.action === "tree") deleteCurrentChat("tree");
      return;
    }
    const ok = await confirmDestructiveDelete({
      title: "删除聊天",
      description: "删除后无法恢复，确定删除当前聊天吗？",
      confirmLabel: "确认删除",
    });
    if (ok) deleteCurrentChat("simple");
  }

  function messageActionItems(
    index: number,
    message: ChatMessage,
    isLast: boolean,
  ) {
    const visibility = message.visibility;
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
    if ((message.extra?.token_probabilities?.length ?? 0) > 0) {
      items.push({
        id: "token-probabilities",
        label: "Token 概率 / 局部候选",
        testID: `token-prob-${index}`,
      });
    }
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
      const picked = await pickImport({
        title: t("chat.transcribe"),
        filters: [fileFilter("audio")],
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

  function applyTokenAlternative(
    messageIndex: number,
    tokenIndex: number,
    replacement: string,
  ) {
    const character = selected();
    const chat = currentChat();
    const message = chat?.messages[messageIndex];
    const tokens = message?.extra?.token_probabilities ?? [];
    if (!character || !chat || tokens.length === 0 || sending()) return;
    const text = tokens
      .map((entry, index) =>
        index === tokenIndex ? replacement : entry.token,
      )
      .join("");
    tokenDialogIndex.set(-1);
    void editMessage(character, chat.file_name, messageIndex, text);
    notice.set("已应用候选 Token");
  }

  function runMessageAction(
    index: number,
    message: ChatMessage,
    isLast: boolean,
    action: string,
  ) {
    const localActions: Record<string, () => void> = {
      copy: () => {
        void Clipboard.writeText(message.mes);
        notice.set("已复制消息");
      },
      edit: () => {
        editingText.set(message.mes);
        editingIndex.set(index);
      },
      "token-probabilities": () => tokenDialogIndex.set(index),
    };
    const local = localActions[action];
    if (local) {
      local();
      return;
    }
    const character = selected();
    const chat = currentChat();
    if (!character || !chat) return;
    const actions: Record<string, () => void> = {
      branch: () => void branchChat(character, chat.file_name, index),
      checkpoint: () => void openCheckpointsDialog(index),
      translate: () =>
        void translateMessage(character, chat.file_name, index),
      "clear-translation": () =>
        void clearMessageTranslation(character, chat.file_name, index),
      "generate-image": () => openImageDialog(message, index),
      speak: () => void speakMessage(message),
      "visibility-visible": () =>
        void setMessageVisibility(character, chat.file_name, index, "visible"),
      "visibility-prompt-only": () =>
        void setMessageVisibility(
          character,
          chat.file_name,
          index,
          "prompt_only",
        ),
      "visibility-hidden": () =>
        void setMessageVisibility(character, chat.file_name, index, "hidden"),
      regenerate: () => {
        if (isLast) void regenerateReply();
      },
      "delete-swipe": () =>
        void deleteSwipe(
          character,
          chat.file_name,
          index,
          swipePosition(message),
        ),
      delete: () => void deleteMessage(character, chat.file_name, index),
    };
    actions[action]?.();
  }

  function runChatMenuAction(
    character: CharacterItem,
    chat: ChatItem,
    action: string,
  ) {
    const actions: Record<string, () => void> = {
      open: () => pickChat(character, chat),
      rename: () => void openChatManagerFor(character, chat, "rename"),
      duplicate: () => {
        void (async () => {
          await openChat(chat, character);
          await duplicateChat(character, chat.file_name);
        })();
      },
      "export-json": () => void exportChat(character, chat.file_name),
      "export-txt": () => void exportChatTxt(character, chat.file_name),
      delete: () => void confirmDeleteChatFor(character, chat),
    };
    actions[action]?.();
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
          onSelect={() => void confirmDeleteChatFor(character, chat)}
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
    const actions: Record<"continue" | "impersonate" | "nudge", () => void> = {
      continue: () => void continueReply(),
      impersonate: () => void impersonateReply(),
      nudge: () => void nudgeReply(),
    };
    actions[action]();
  }

  function runChatManageAction(id: string) {
    const actions: Record<string, () => void> = {
      rename: beginRenameChat,
      duplicate: duplicateCurrentChat,
      checkpoints: () => void openCheckpointsDialog(-1),
      "export-json": exportCurrentChat,
      "export-txt": exportCurrentChatTxt,
      delete: () => void beginDeleteChat(),
    };
    actions[id]?.();
  }

  function runInputAction(id: string) {
    const actions: Record<string, () => void> = {
      regenerate: () => void regenerateReply(),
      continue: () => runQuickAction("continue"),
      impersonate: () => runQuickAction("impersonate"),
      nudge: () => runQuickAction("nudge"),
      context: selectConversationContext,
      hidden: () => showHiddenMessages.set(!showHiddenMessages()),
      transcribe: () => void transcribeAudioFile(),
    };
    actions[id]?.();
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

  function selectConversationContext() {
    if (isCompact()) {
      const routes = chatStack.routes();
      if (routes[routes.length - 1] === "context") {
        chatStack.pop();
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

  const contextPanelOpen = computed(() => {
    if (!isCompact()) return contextOpen();
    const routes = chatStack.routes();
    return routes[routes.length - 1] === "context";
  });
  const canRegenerate = computed(() => {
    const chat = currentChat();
    const messages = chat?.messages ?? [];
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
        key: "open-search",
        testID: "open-search",
        label: t("shell.search"),
        icon: "search",
        onPress: () => openSearch(),
      },
      {
        key: "open-manage",
        testID: "open-manage",
        label: t("shell.manage"),
        icon: "more" as const,
        onPress: () => openManage(),
      },
      {
        key: "open-settings",
        testID: "open-settings",
        label: t("shell.settings"),
        icon: "settings",
        onPress: () => openSettings("home"),
      },
    ];
  };

  const chatListActions = (): HeaderAction[] => [
    ...(isCompact() ? globalOverlayActions() : []),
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
              openContextSettings("model");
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
            onPress: selectConversationContext,
          },
        ]
      : []),
  ];

  const chatListHeaderRight = () => <HeaderToolbar actions={chatListActions} />;

  const chatHeaderRight = () => <HeaderToolbar actions={chatHeaderActions} />;

  function focusCharacter(character: CharacterItem) {
    if (sending()) return;
    if (selected()?.avatar === character.avatar) {
      collapsedCharacter.update((current) =>
        current === character.avatar ? "" : character.avatar,
      );
      return;
    }
    collapsedCharacter.set("");
    editingIndex.set(-1);
    messageMenu.set(-1);
    if (isCompact()) contextOpen.set(false);
    void selectCharacter(character);
  }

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
            onPress={() => sidebarCollapsed.set(true)}
          />
        </View>
      ) : null}
      {chatQuery().trim() === "" ? (
        <Each
          of={recentChat() ? [recentChat()!] : []}
          key={(entry) => `${entry.character.avatar}:${entry.chat.file_name}`}
        >
          {(entry) =>
            isCompact() ? (
              <View class="px-3 pt-3 pb-1">
                <View
                  testID="continue-chat-card"
                  role="button"
                  accessibilityLabel={`继续上次对话：${entry().character.name}`}
                  onPress={() => pickChat(entry().character, entry().chat)}
                  class="gap-3 rounded-2xl border border-border bg-card p-4 active:opacity-85"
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
                  accessibilityLabel={`继续上次对话：${entry().character.name}`}
                  onPress={() => pickChat(entry().character, entry().chat)}
                  class="flex-row items-center gap-3 rounded-xl border border-border bg-muted/60 px-3 py-2.5 active:opacity-85"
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
            value={chatQuery()}
            placeholder={t("chat.searchPlaceholder")}
            onChange={(event: { value: string }) =>
              chatQuery.set(event.value)
            }
            class="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
          />
        </View>
      ) : null}

      <View testID="chat-list" class="flex-1 flex-col">
        {chatTargets().length > 0 && chatQuery().trim() !== "" ? (
          <List
            testID="chat-search-list"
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
                    selected: !isCompact() && entry().current,
                  }}
                  onPress={() => pickChat(entry().character, entry().chat)}
                  class={`flex-row items-center gap-3 px-2 py-2.5 ${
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
          <Scroll class="flex-1">
            <View class="gap-1 px-2 pb-4">
              <Each of={chatTargets()} key={(character) => character.avatar}>
                {(character) => {
                  const active = () =>
                    selected()?.avatar === character().avatar;
                  const expanded = () =>
                    active() &&
                    collapsedCharacter() !== character().avatar;
                  const count = () =>
                    characterChatCounts().get(character().avatar) ?? 0;
                  return (
                    <View class="gap-1">
                      <View
                        testID={`character-row-${character().name}`}
                        role="button"
                        accessibilityLabel={`角色 ${character().name}，${count()} 个会话`}
                        accessibilityState={{
                          selected: active(),
                          expanded: expanded(),
                        }}
                        onPress={() => focusCharacter(character())}
                        class={`flex-row items-center gap-3 rounded-xl px-2 py-2 active:opacity-80 ${
                          active() ? "bg-muted" : "bg-transparent"
                        }`}
                      >
                        <CharacterAvatar
                          character={character()}
                          size={36}
                        />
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
                                editingIndex.set(-1);
                                if (isCompact()) contextOpen.set(false);
                                void importChat();
                              }}
                            />
                            <ActionButton
                              testID="new-chat"
                              label={t("chat.newChat")}
                              tone="primary"
                              disabled={sending()}
                              class="h-7 px-2"
                              onPress={() => beginNewChatWith(character())}
                            />
                          </View>
                        ) : null}
                        <Text class="text-xs text-muted-foreground">
                          {expanded() ? "▾" : "▸"}
                        </Text>
                      </View>

                      {expanded() ? (
                        <View
                          testID={`character-sessions-${character().name}`}
                          class="ml-4 gap-1 border-l border-border pl-2"
                        >
                          {chatRows().length > 0 ? (
                            <Each
                              of={chatRows()}
                              key={(row) =>
                                `${row.character.avatar}:${row.chat.file_name}`
                              }
                            >
                              {(row) =>
                                chatContextMenu(
                                  row().character,
                                  row().chat,
                                  <View
                                    class={`flex-row items-center gap-1 rounded-xl px-1.5 py-2.5 ${
                                      !isCompact() && row().current
                                        ? "bg-card"
                                        : ""
                                    }`}
                                    style={{
                                      paddingLeft: 4 + row().depth * 12,
                                    }}
                                  >
                                    {row().childCount > 0 ? (
                                      <ActionButton
                                        testID={`chat-toggle-${row().chat.file_name}`}
                                        label={row().expanded ? "▾" : "▸"}
                                        tone="ghost"
                                        accessibilityLabel={
                                          row().expanded
                                            ? "折叠子分支"
                                            : "展开子分支"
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
                                      <View style={{ width: 18 }} />
                                    )}
                                    <View
                                      testID={`chat-row-${row().chat.file_name}`}
                                      role="button"
                                      accessibilityLabel={`${row().chat.file_name}，${row().chat.chat_items} 条消息`}
                                      accessibilityState={{
                                        selected: !isCompact() && row().current,
                                      }}
                                      onPress={() =>
                                        pickChat(row().character, row().chat)
                                      }
                                      class="flex-1 gap-0.5"
                                    >
                                      <Text
                                        class={`text-sm text-card-foreground ${
                                          !isCompact() && row().current
                                            ? "font-semibold"
                                            : "font-medium"
                                        }`}
                                        style={{ numberOfLines: 1 }}
                                      >
                                        {chatDisplayName(row().chat.file_name)}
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
                                  </View>,
                                )
                              }
                            </Each>
                          ) : (
                            <View class="items-center gap-2 px-2 py-4">
                              <Text class="text-xs text-muted-foreground">
                                这个角色还没有会话
                              </Text>
                            </View>
                          )}
                        </View>
                      ) : null}
                    </View>
                  );
                }}
              </Each>
            </View>
          </Scroll>
        )}
      </View>
      {!isCompact() && !sidebarCollapsed() ? (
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
            testID="open-manage"
            accessibilityLabel={t("shell.manage")}
            onPress={() => openManage()}
            class="w-full flex-row items-center gap-2.5 rounded-lg px-2.5 py-2 active:opacity-80"
          >
            <AppIcon name="books" size={16} color={token("muted-foreground")} />
            <Text class="text-xs font-medium text-card-foreground">
              {t("shell.manage")}
            </Text>
          </Button>
          <Button
            testID="open-settings"
            accessibilityLabel={t("shell.settings")}
            onPress={() => openSettings("home")}
            class="w-full flex-row items-center gap-2.5 rounded-lg px-2.5 py-2 active:opacity-80"
          >
            <AppIcon
              name="settings"
              size={16}
              color={token("muted-foreground")}
            />
            <Text class="text-xs font-medium text-card-foreground">
              {t("shell.settings")}
            </Text>
          </Button>
        </View>
      ) : null}
    </View>
  );

  const composerDockStyle = () => {
    const base = {
      paddingLeft: isCompact() ? 10 : 16,
      paddingRight: isCompact() ? 10 : 16,
      paddingBottom: isCompact() ? 8 : 12,
    };
    if (isTerminalIdiom) {
      return { ...base, paddingTop: 4 };
    }
    return {
      ...base,
      position: "absolute" as const,
      left: 0,
      right: 0,
      bottom: 0,
      pointerEvents: "box-none" as const,
      zIndex: 10,
    };
  };

  const composerGlassStyle = () => {
    const dark = colorScheme() === "dark";
    return {
      borderWidth: 1,
      borderColor: dark ? "rgba(255,255,255,0.18)" : "rgba(255,255,255,0.72)",
      backgroundColor: dark ? "rgba(32,32,36,0.52)" : "rgba(255,255,255,0.48)",
      backdropFilter: "blur(32px) saturate(190%)",
      glassEffect: "regular" as const,
      overflow: "hidden" as const,
      boxShadow: [
        {
          x: 0,
          y: 12,
          blur: 32,
          spread: 0,
          color: dark ? "rgba(0,0,0,0.42)" : "rgba(15,23,42,0.18)",
        },
        {
          x: 0,
          y: 1,
          blur: 1,
          spread: 0,
          color: dark ? "rgba(255,255,255,0.10)" : "rgba(255,255,255,0.65)",
        },
      ],
    };
  };

  const chatView = (
        <View class="flex-1 bg-background">
          {selected() ? (
            <View class="flex-1 flex-row">
              {!isCompact() && sidebarCollapsed() ? (
                <View
                  testID="chat-sidebar-rail"
                  class="items-center gap-1 border-r border-border bg-card px-1.5 py-2"
                >
                  <ActionButton
                    testID="toggle-sidebar"
                    label="展开侧栏"
                    icon="sidebar"
                    hideLabel
                    tone="ghost"
                    accessibilityLabel="展开侧栏"
                    selected={false}
                    onPress={() => sidebarCollapsed.set(false)}
                  />
                  <View class="my-1 h-px w-5 bg-border" />
                  <View class="flex-1" />
                  <ActionButton
                    testID="open-search"
                    label={t("shell.search")}
                    icon="search"
                    hideLabel
                    tone="ghost"
                    accessibilityLabel={t("shell.search")}
                    selected={false}
                    onPress={() => openSearch()}
                  />
                  <ActionButton
                    testID="open-manage"
                    label={t("shell.manage")}
                    icon="books"
                    hideLabel
                    tone="ghost"
                    accessibilityLabel={t("shell.manage")}
                    selected={false}
                    onPress={() => openManage()}
                  />
                  <ActionButton
                    testID="open-settings"
                    label={t("shell.settings")}
                    icon="settings"
                    hideLabel
                    tone="ghost"
                    accessibilityLabel={t("shell.settings")}
                    selected={false}
                    onPress={() => openSettings("home")}
                  />
                </View>
              ) : null}
              <View class="flex-1 flex-col" style={{ position: "relative" }}>
                {isCompact() || usesSystemHeader() ? (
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
                              label={chatDisplayName(node().file_name)}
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
                    <View class="flex-row flex-wrap items-center justify-between gap-3">
                      <View
                        testID="chat-character-detail"
                        role="button"
                        accessibilityLabel={`查看角色 ${selected()!.name} 详情`}
                        onPress={() =>
                          openCharacterDetail(selected(), { contextual: true })
                        }
                        class="flex-1 flex-row items-center gap-3 rounded-xl px-1 py-1 active:opacity-75"
                        style={{ minWidth: 180 }}
                      >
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
                            {currentChat() ? chatDisplayName(currentChat()!.file_name) : "选择或创建聊天"}
                          </Text>
                        </View>
                      </View>
                      <View class="flex-row items-center gap-2">
                        {!modelReady() ? (
                          <ActionButton
                            testID="configure-model"
                            label={t("chat.configureModel")}
                            tone="primary"
                            onPress={() => {
                              openContextSettings("model");
                            }}
                          />
                        ) : null}
                        {selected() ? (
                          <ActionButton
                            testID="chat-context"
                            label={t("chat.context")}
                            icon="info"
                            tone={contextOpen() ? "primary" : "ghost"}
                            selected={contextOpen()}
                            expanded={contextOpen()}
                            accessibilityLabel={
                              contextOpen() ? "收起本次对话" : "查看本次对话"
                            }
                            onPress={selectConversationContext}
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
                              label={chatDisplayName(node().file_name)}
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
                    class="gap-4"
                    style={{
                      ...chatWidthStyle(),
                      width: "100%",
                      alignSelf: "center",
                      paddingLeft: 24,
                      paddingRight: 24,
                      paddingTop: 20,
                      paddingBottom: isTerminalIdiom
                        ? 20
                        : isCompact()
                          ? 96
                          : 108,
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
                              isTerminalIdiom
                                ? undefined
                                : isCompact()
                                  ? "92%"
                                  : "82%",
                            alignSelf:
                              isTerminalIdiom
                                ? "stretch"
                                : row().message.is_user
                                  ? "flex-end"
                                  : "flex-start",
                          }}
                        >
                          <View
                            class="gap-2 rounded-2xl border px-4 py-3"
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
                              {row().message.visibility !== "visible" ? (
                                <Text
                                  testID={`message-visibility-${row().index}`}
                                  class="rounded-full border border-border px-1.5 py-0.5 text-xs text-muted-foreground"
                                >
                                  {row().message.visibility === "hidden"
                                    ? "隐藏"
                                    : "仅提示词"}
                                </Text>
                              ) : null}
                            </View>

                            {row().message.extra?.reasoning ? (
                              <View
                                testID={`message-reasoning-${row().index}`}
                                class="gap-1 rounded-lg border border-border/70 bg-background/40 p-2"
                              >
                                <ActionButton
                                  testID={`toggle-reasoning-${row().index}`}
                                  label={
                                    expandedReasoningIndex() === row().index
                                      ? "收起思考过程"
                                      : "查看思考过程"
                                  }
                                  tone="ghost"
                                  onPress={() =>
                                    expandedReasoningIndex.set(
                                      expandedReasoningIndex() === row().index
                                        ? -1
                                        : row().index,
                                    )
                                  }
                                />
                                {expandedReasoningIndex() === row().index ? (
                                  <Text class="text-xs text-muted-foreground">
                                    {row().message.extra?.reasoning}
                                  </Text>
                                ) : null}
                              </View>
                            ) : null}
                            {editingIndex() === row().index ? (
                              <View
                                class="gap-2"
                                style={{ width: 420, maxWidth: "100%" }}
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
                          maxWidth: isCompact() ? "92%" : "82%",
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
                      <View
                        testID="chat-welcome"
                        class="items-center gap-3 self-center rounded-3xl border border-border bg-card px-6 py-7"
                        style={{ maxWidth: 520, width: "100%" }}
                      >
                        <CharacterAvatar character={selected()!} size={72} />
                        <View class="items-center gap-1">
                          <Text class="text-lg font-semibold text-card-foreground">
                            {selected()?.name}
                          </Text>
                          <Text class="text-xs text-muted-foreground">
                            这段对话还没有开始
                          </Text>
                        </View>
                        {selected()?.first_mes?.trim() ? (
                          <View class="gap-2 self-stretch rounded-2xl bg-muted px-4 py-3">
                            <Text class="text-xs font-medium text-muted-foreground">
                              开场白
                            </Text>
                            <TextView
                              testID="chat-welcome-greeting"
                              class="text-sm"
                              markdown={renderMacros(
                                selected()!.first_mes,
                                selected()!.name,
                                config().user_name,
                              )}
                            />
                          </View>
                        ) : (
                          <Text class="text-sm text-muted-foreground">
                            在下方输入消息，开始这段对话
                          </Text>
                        )}
                        <Text class="text-xs text-muted-foreground">
                          或者点输入框旁的 ⚡ 使用快捷回复
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </Scroll>
                </View>

                <View style={composerDockStyle()}>
                  <View
                    class="gap-2"
                    style={{
                      ...chatWidthStyle(),
                      width: "100%",
                      alignSelf: "center",
                      pointerEvents: "box-none",
                    }}
                  >
                  {quickTrayOpen() && currentChat() ? (
                    <View
                      testID="composer-quick-tray"
                      class="gap-2 rounded-2xl border border-border bg-card p-3"
                    >
                      <View class="flex-row items-center justify-between gap-2">
                        <Text class="text-xs font-semibold text-card-foreground">
                          快捷回复
                        </Text>
                        <Text class="text-[11px] text-muted-foreground">
                          点按使用
                        </Text>
                      </View>
                      {quickItems().length === 0 ? (
                        <View class="flex-row items-center gap-2">
                          <Text class="flex-1 text-xs text-muted-foreground">
                            还没有启用的快捷回复，可在「快捷回复」管理中添加。
                          </Text>
                          <ActionButton
                            testID="quick-open-manage"
                            label="管理快捷回复"
                            tone="outline"
                            onPress={() => openContextAsset("quickreplies")}
                          />
                        </View>
                      ) : (
                        <Scroll
                          horizontal
                          scrollbar={false}
                          bounces={false}
                          keyboardShouldPersistTaps="handled"
                          class="w-full"
                        >
                          <View class="flex-row items-center gap-1.5 pr-1">
                            <Each of={quickItems()} key={(item) => item.id}>
                              {(item) => (
                                <ActionButton
                                  testID={`composer-quick-reply-${item().id}`}
                                  label={item().label}
                                  tone="outline"
                                  class="rounded-full"
                                  onPress={() => {
                                    void executeQuickReply(item().message);
                                    quickTrayOpen.set(false);
                                  }}
                                />
                              )}
                            </Each>
                          </View>
                        </Scroll>
                      )}
                    </View>
                  ) : null}
                  {!followOutput() &&
                    (currentChat()?.messages.length ?? 0) > 0 ? (
                      <View class="flex-row justify-end">
                        <ActionButton
                          testID="scroll-to-bottom"
                          label="↓ 回到底部"
                          tone="outline"
                          class="rounded-full"
                          onPress={scrollToBottom}
                        />
                      </View>
                    ) : null}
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
                  <View
                    testID="chat-composer"
                    class="gap-2 rounded-[28px] border p-1.5"
                    style={composerGlassStyle()}
                  >
                  {pendingAttachments().length > 0 ? (
                    <View
                      testID="pending-attachments"
                      class="flex-row flex-wrap gap-2 px-1 pt-1"
                    >
                      <Each of={pendingAttachments()} key={(attachment) => attachment.id}>
                        {(attachment, index) => (
                          <View
                            testID={`pending-attachment-${index()}`}
                            class="flex-row items-center gap-2 rounded-xl border border-border/70 bg-background/75 px-2 py-1.5"
                            style={{ maxWidth: "100%" }}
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
                            <View class="gap-0.5" style={{ minWidth: 0, flexShrink: 1 }}>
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
                  <View class="flex-row items-end gap-1">
                    <MoreMenu
                      testID="chat-input-actions"
                      accessibilityLabel={t("chat.quickActions")}
                      tone="ghost"
                      size="md"
                      class="h-10 w-10 rounded-full px-0"
                      items={[
                        {
                          id: "regenerate",
                          label: "重新生成回复",
                          symbol: "arrow.clockwise",
                          testID: "input-action-regenerate",
                          disabled: !canRegenerate(),
                        },
                        {
                          id: "continue",
                          label: "续写",
                          symbol: "arrow.right.circle",
                          testID: "input-action-continue",
                          disabled:
                            sending() ||
                            !currentChat() ||
                            (currentChat()?.messages.length ?? 0) === 0,
                        },
                        {
                          id: "impersonate",
                          label: "代写",
                          symbol: "square.and.pencil",
                          testID: "input-action-impersonate",
                          disabled: sending() || !currentChat(),
                        },
                        {
                          id: "nudge",
                          label: "旁白推进",
                          symbol: "text.bubble",
                          testID: "input-action-nudge",
                          disabled: sending() || !currentChat(),
                        },
                        ...(nonVisibleMessageCount() > 0
                          ? [
                              {
                                id: "hidden",
                                label: showHiddenMessages()
                                  ? `收起隐藏消息 (${nonVisibleMessageCount()})`
                                  : `显示隐藏消息 (${nonVisibleMessageCount()})`,
                                symbol: showHiddenMessages() ? "eye.slash" : "eye",
                                testID: "input-action-hidden",
                              },
                            ]
                          : []),
                        {
                          id: "transcribe",
                          label: t("chat.transcribe"),
                          symbol: "mic",
                          testID: "input-action-transcribe",
                          disabled: sending() || transcribing(),
                        },
                      ]}
                      onSelect={(id) => runInputAction(id)}
                    />
                    <ActionButton
                      testID="attach-button"
                      label={t("chat.attach")}
                      icon="attach"
                      hideLabel
                      tone="ghost"
                      size="md"
                      accessibilityLabel={t("chat.attach")}
                      disabled={sending()}
                      class="h-10 w-10 rounded-full px-0"
                      onPress={() => void pickAttachment()}
                    />
                    <ActionButton
                      testID="composer-quick-toggle"
                      label="快捷回复"
                      icon="bolt"
                      hideLabel
                      tone={quickTrayOpen() ? "primary" : "ghost"}
                      selected={quickTrayOpen()}
                      expanded={quickTrayOpen()}
                      size="md"
                      accessibilityLabel="快捷回复"
                      disabled={!currentChat()}
                      class="h-10 w-10 rounded-full px-0"
                      onPress={() => quickTrayOpen.set(!quickTrayOpen())}
                    />
                    <Input
                      testID="message-input"
                      accessibilityLabel="输入消息"
                      value={draft()}
                      placeholder={t("chat.inputPlaceholder", {
                        name: selected()?.name ?? "角色",
                      })}
                      multiline
                      {...chatInputKeyProps}
                      ios={{
                        keyboardAppearance: colorScheme(),
                        inputAccessoryViewID: "chat-input-accessory",
                      }}
                      onSubmit={submitDraft}
                      onChange={(event: { value: string }) =>
                        draft.set(event.value)
                      }
                      class="flex-1 border-0 bg-transparent px-2 py-2 text-sm text-foreground"
                      style={{
                        minHeight: 40,
                        maxHeight: isCompact() ? 110 : 140,
                        minWidth: 0,
                        flexShrink: 1,
                      }}
                    />
                    {sending() ? (
                      <ActionButton
                        testID="cancel-button"
                        label={t("chat.stop")}
                        tone="destructive"
                        size="md"
                        class="h-10 rounded-full px-4"
                        onPress={cancelGeneration}
                      />
                    ) : (
                      <ActionButton
                        testID="send-button"
                        label={t("chat.send")}
                        tone="primary"
                        size="md"
                        class="h-10 rounded-full px-4"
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
                </View>
              </View>

              {!isCompact() && contextOpen() ? (
                <ConversationContext onClose={() => contextOpen.set(false)} />
              ) : null}
            </View>
          ) : (
            <EmptyState
              icon="chat"
              title={t("chat.emptyTitle")}
              class="flex-1"
            >
              <Text class="text-xs text-muted-foreground">
                在左侧选择一个角色开始聊天，或导入角色卡。
              </Text>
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
            size="md"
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
      style={{ flexDirection: isCompact() ? "column" : "row" }}
    >
      <ListDetailLayout
        testID="chat"
        sidebarTitle={t("shell.chat")}
        stack={chatStack}
        compactRoot="list"
        desktopRoot="chat"
        sidebarHidden={() => sidebarCollapsed()}
        onSidebarVisibilityChange={(visible) =>
          sidebarCollapsed.set(!visible)
        }
        list={sidebarView}
        isListRoute={(route) => route === "list"}
        detail={(route) =>
          route === "context" && isCompact() ? (
            <ConversationContext
              compactMode
              onClose={closeConversationContext}
            />
          ) : (
            chatView
          )
        }
        sidebarPage={(content) => (
          <NavPage
            testID="chat-sidebar-page"
            title={t("shell.chat")}
            headerVisible={usesSystemHeader()}
          >
            {content}
          </NavPage>
        )}
        detailPage={(_route, content) => (
          <NavPage
            testID="chat-detail-page"
            title={selected()?.name ?? "聊天"}
            headerRight={chatHeaderRight()}
            
            headerVisible={usesSystemHeader()}
          >
            {content}
          </NavPage>
        )}
        compactPage={(route, content) =>
          route === "list" ? (
            <NavPage
              testID="chat-list-page"
              title={t("shell.chat")}
              header={
                <DesktopNavHeader
                  title={t("shell.chat")}
                  actions={chatListHeaderRight()}
                />
              }
              
                headerRight={chatListHeaderRight()}
              ios={
                usesNativeIOSHeader()
                  ? { headerRightItems: headerItems(chatListActions()) }
                  : undefined
              }
            >
              {content}
            </NavPage>
          ) : route === "context" ? (
            <NavPage
              testID="context-page"
              title={t("chat.context")}
              header={
                <DesktopNavHeader
                  title={t("chat.context")}
                  onBack={closeConversationContext}
                  backTestID="context-back"
                />
              }
              
              hidesBottomBarWhenPushed
            >
              {content}
            </NavPage>
          ) : (
            <NavPage
              testID="chat-page"
              title={selected()?.name ?? "聊天"}
              header={
                <DesktopNavHeader
                  title={selected()?.name ?? "聊天"}
                  onBack={() => chatStack.pop()}
                  backTestID="chat-back"
                  actions={chatHeaderRight()}
                />
              }
              
              headerRight={chatHeaderRight()}
              ios={
                usesNativeIOSHeader()
                  ? { headerRightItems: headerItems(chatHeaderActions()) }
                  : undefined
              }
              hidesBottomBarWhenPushed
            >
              {content}
            </NavPage>
          )
        }
        inline={({ list }) => (
          <>
            {list}
            {chatView}
          </>
        )}
      />

      {newChatPickerOpen() ? (
        <AppDialog
          open={newChatPickerOpen()}
          testID="new-chat-character-dialog"
          accessibilityLabel="选择角色开始新聊天"
          size="sm"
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

      {tokenDialogIndex() >= 0 && currentChat() ? (
        <AppDialog
          open={tokenDialogIndex() >= 0}
          testID="token-probabilities-dialog"
          accessibilityLabel="Token 概率与局部候选"
          size="md"
          panelClass="gap-3"
          onCancel={() => tokenDialogIndex.set(-1)}
        >
          <View class="flex-row items-center justify-between gap-2">
            <Text class="text-base font-semibold text-card-foreground">
              Token 概率与局部候选
            </Text>
            <ActionButton
              testID="close-token-probabilities"
              label="关闭"
              tone="ghost"
              onPress={() => tokenDialogIndex.set(-1)}
            />
          </View>
          <Text class="text-xs text-muted-foreground">
            点击候选 Token 将该位置替换为候选文本并保存消息（局部候选重采样）。
          </Text>
          <DialogScroll>
            <View class="gap-2">
              <Each
                of={
                  currentChat()?.messages[tokenDialogIndex()]?.extra
                    ?.token_probabilities ?? []
                }
                key="index"
              >
                {(entry, tokenIndex) => (
                  <View
                    testID={`token-row-${tokenIndex()}`}
                    class="gap-1 rounded-xl border border-border bg-background p-2"
                  >
                    <View class="flex-row items-center justify-between gap-2">
                      <Text class="text-xs font-medium text-card-foreground">
                        {JSON.stringify(entry().token)}
                      </Text>
                      <Text class="text-xs text-muted-foreground">
                        {(entry().probability * 100).toFixed(1)}%
                      </Text>
                    </View>
                    {(entry().top ?? []).filter(
                      (item) => item.token !== entry().token,
                    ).length > 0 ? (
                      <View class="flex-row flex-wrap gap-1">
                        <Each
                          of={(entry().top ?? []).filter(
                            (item) => item.token !== entry().token,
                          )}
                          key="index"
                        >
                          {(alternative) => (
                            <ActionButton
                              testID={`token-alt-${tokenIndex()}-${alternative().token}`}
                              label={`${JSON.stringify(alternative().token)} ${(alternative().probability * 100).toFixed(1)}%`}
                              tone="outline"
                              disabled={sending()}
                              onPress={() =>
                                applyTokenAlternative(
                                  tokenDialogIndex(),
                                  tokenIndex(),
                                  alternative().token,
                                )
                              }
                            />
                          )}
                        </Each>
                      </View>
                    ) : null}
                  </View>
                )}
              </Each>
            </View>
          </DialogScroll>
        </AppDialog>
      ) : null}

      {checkpointsOpen() && currentChat() ? (
        <AppDialog
          open={checkpointsOpen()}
          testID="checkpoints-dialog"
          accessibilityLabel="聊天检查点"
          size="sm"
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
              placeholder="检查点名称"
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
          testID="chat-manager-dialog"
          accessibilityLabel={renamingChat() ? "重命名聊天" : "删除聊天"}
          size="sm"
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
                {chatDisplayName(currentChat()!.file_name)}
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
                autoFocus={!isCompact()}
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
          ) : null}
        </AppDialog>
      ) : null}




    </View>
  );
}
