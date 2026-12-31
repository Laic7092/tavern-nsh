import { dialogAnimation } from "../adaptation";
import { computed, List, signal, Text, View } from "nsh";
import { Dialog, TextView } from "nsh/base";
import { roleLabel, chatDisplayName, promptPreviewText } from "./chatText";
import {
  chatBindings,
  chatError,
  clearChatSummary,
  config,
  contextStats,
  currentChat,
  exportChatLore,
  groupForCharacter,
  isGroupCharacter,
  importChatLore,
  loadChatBindings,
  loadPromptPresets,
  loadPromptPreviewDetail,
  loadWorldBooks,
  messageOf,
  notice,
  openPanelSection,
  openCharacterDetail,
  promptPresets,
  resetBuiltinAssistantChat,
  saveChatSummary,
  selected,
  setGroupSpeaker,
  sending,
  summarizeChatWithModel,
  updateChatBindings,
  worldBooks,
} from "../store";
import type { PromptPreviewDetail } from "../types";
import { ActionButton, AppSelect, Field, FormActions, GroupCard, confirmDelete } from "../components/ui";
import { isCompact } from "../adaptation";
import { layout, surface, type, continuous } from "../styles";
import { toastSignal } from "../toast";
import { speakerModeLabel } from "../groupPresentation";
import { isBuiltinAssistantCharacter } from "../roxy";

export function ConversationContext(props: {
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
  const resettingChat = signal(false);

  async function resetAssistantConversation() {
    if (resettingChat() || sending()) return;
    const ok = await confirmDelete({
      title: "重置对话",
      description:
        "将清空当前内置助手模式的全部消息并恢复开场白；预设、世界书和对话绑定会保留。",
      confirmLabel: "确认重置",
    });
    if (!ok) return;
    resettingChat.set(true);
    try {
      await resetBuiltinAssistantChat();
    } finally {
      resettingChat.set(false);
    }
  }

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

  async function patchBindings(patch: Record<string, unknown>) {
    if (bindingsSaving()) return;
    try {
      bindingsSaving.set(true);
      chatError.set("");
      await updateChatBindings(patch);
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
          ? "flex-1 bg-background"
          : "flex-col border-l-[0.5px] border-separator bg-sidebar"
      }
      style={props.compactMode ? undefined : { width: 344 }}
    >
      {props.compactMode ? null : (
        <View class={`min-h-14 flex-row items-center justify-between gap-2 px-4 py-3 ${surface.chrome}`}>
          <View class="flex-1 gap-0.5">
            <Text class={`${type.title3} text-foreground`}>
              本次对话
            </Text>
            <Text
              class={`${type.footnote} text-secondary-label`}
              style={{ numberOfLines: 1 }}
            >
              {selected()?.name ?? "未选择角色"}
              {currentChat() ? ` · ${chatDisplayName(currentChat()!.file_name)}` : ""}
            </Text>
          </View>
          <ActionButton
            testID="close-context"
            label="关闭"
            icon="close"
            hideLabel
            accessibilityLabel="关闭"
            tone="ghost"
            class="h-9 w-9 rounded-full px-0"
            onPress={props.onClose}
          />
        </View>
      )}
      <List
        class="flex-1"
        each={[0]}
        keyExtractor={(index) => String(index)}
        estimatedItemSize={900}
        contentClass="p-4"
      >
        {() => (
        <View class="gap-4">
          {selected() ? (
            <GroupCard
              testID="context-character-panel"
              class="flex-row items-center gap-3"
            >
              <View class="flex-1 gap-0.5">
                <Text class={`${type.subhead} font-semibold text-card-foreground`}>
                  {isGroupCharacter(selected()) ? "当前群聊" : "当前角色"}
                </Text>
                <Text
                  class={`${type.footnote} text-secondary-label`}
                  style={{ numberOfLines: 1 }}
                >
                  {selected()!.name}
                </Text>
              </View>
              <View class="flex-row items-center gap-2">
                {isBuiltinAssistantCharacter(selected()) ? (
                  <ActionButton
                    testID="context-reset-chat"
                    label={resettingChat() ? "重置中…" : "重置对话"}
                    tone="outline"
                    disabled={resettingChat() || sending()}
                    onPress={() => void resetAssistantConversation()}
                  />
                ) : null}
                <ActionButton
                  testID="context-edit-character"
                  label="角色详情"
                  tone="outline"
                  onPress={() => openCharacterDetail(selected())}
                />
              </View>
            </GroupCard>
          ) : null}

          <GroupCard>
            <View class="flex-row items-center justify-between gap-2">
              <Text class={`${type.subhead} font-semibold text-card-foreground`}>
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
            <Text class={`${type.footnote} text-secondary-label`}>
              {config().prompt_preset?.name ?? "内置默认分层"}
            </Text>
            {promptOpen() ? (
              <View testID="prompt-preview-panel" class="gap-2">
                <View class="flex-row items-center justify-between gap-2">
                  <Text
                    class={`flex-1 ${type.footnote} text-secondary-label`}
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
                        <View class="gap-1.5 rounded-control bg-fill-tertiary p-(--space-3)" style={continuous}>
                          <Text class={`${type.caption1} font-semibold text-secondary-label`}>
                            {roleLabel(message().role)}
                          </Text>
                          <TextView
                            class={`${type.footnote} text-card-foreground`}
                            markdown={message().content}
                            selectable
                          />
                        </View>
                      )}
                    </Each>
                  </View>
                ) : promptLoading() ? (
                  <Text class={`${type.footnote} text-secondary-label`}>读取中…</Text>
                ) : null}
              </View>
            ) : null}
          </GroupCard>

          {activeGroup() ? (
            <GroupCard testID="group-speaker-panel">
              <Text class={`${type.subhead} font-semibold text-card-foreground`}>
                群聊发言者
              </Text>
              <Text class={`${type.footnote} text-secondary-label`}>
                模式：{speakerModeLabel(activeGroup()!.speaker_mode)}
              </Text>
              <View class="gap-1.5">
                <Each of={activeGroup()!.members} key={(member) => member.character}>
                  {(member) => (
                    <View class="flex-row items-center gap-2">
                      <Text
                        class={`flex-1 ${type.footnote} text-card-foreground`}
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
            </GroupCard>
          ) : null}

          <GroupCard testID="chat-summary-panel">
            <View class="flex-row items-center justify-between gap-2">
              <Text class={`${type.subhead} font-semibold text-card-foreground`}>
                聊天摘要
              </Text>
              <Text class={`${type.footnote} text-secondary-label`}>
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
                <FormActions>
                  <ActionButton
                    testID="save-summary"
                    label="保存摘要"
                    tone="primary"
                    fullWidth
                    disabled={sending()}
                    onPress={() => void submitSummary()}
                  />
                  <ActionButton
                    testID="cancel-summary"
                    label="取消"
                    tone="outline"
                    fullWidth
                    onPress={() => editingSummary.set(false)}
                  />
                </FormActions>
              </View>
            ) : (
              <Text
                testID="chat-summary-text"
                class={`${type.footnote} text-secondary-label`}
              >
                {currentChat()?.summary?.trim()
                  ? currentChat()!.summary
                  : "还没有摘要"}
              </Text>
            )}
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
          </GroupCard>

          <Dialog
            testID="clear-summary-dialog"
            open={confirmClearSummary()}
            presentation={isCompact() ? "pageSheet" : undefined}
            animation={dialogAnimation()}
            accessibilityLabel="清除聊天摘要"
            class={
              isCompact()
                ? "bg-background"
                : "rounded-sheet border-[0.5px] border-separator bg-background shadow-sheet"
            }
            style={
              isCompact()
                ? { width: "100%", flex: 1 }
                : { ...continuous, width: 420, maxWidth: "100%", alignSelf: "center" }
            }
            backdropClass="bg-scrim"
            onCancel={() => confirmClearSummary.set(false)}
            onOpenChange={(event) => {
              if (!event.open) confirmClearSummary.set(false);
            }}
          >
            <View class="gap-3 p-4">
              <Text class={`${type.headline} text-foreground`}>清除聊天摘要</Text>
              <Text class={`${type.footnote} text-secondary-label`}>
                确定清除当前聊天的摘要吗？
              </Text>
              <FormActions>
                <ActionButton
                  testID="confirm-clear-summary"
                  label="确认清除"
                  tone="destructive"
                  fullWidth
                  disabled={sending()}
                  onPress={() => void removeSummary()}
                />
                <ActionButton
                  testID="cancel-clear-summary"
                  label="取消"
                  tone="outline"
                  fullWidth
                  disabled={sending()}
                  onPress={() => confirmClearSummary.set(false)}
                />
              </FormActions>
            </View>
          </Dialog>

          <GroupCard testID="chat-bindings-panel">
            <Text class={`${type.subhead} font-semibold text-card-foreground`}>
              本次对话绑定
            </Text>
            <Text
              testID="chat-effective-persona"
              class={`${type.footnote} text-secondary-label`}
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
                void patchBindings({ persona_id: event.value || null });
              }}
            />
            <Text
              testID="chat-effective-preset"
              class={`${type.footnote} text-secondary-label`}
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
                void patchBindings({ prompt_preset_id: event.value || null });
              }}
            />
            <Text class={`${type.footnote} text-secondary-label`}>
              世界书：{chatBindings()?.active_world_books.length ?? config().active_world_books.length} 本
              {chatBindings()?.active_world_books_override ? "（聊天指定）" : "（跟随全局）"}
              {chatBindings()?.chat_lore
                ? ` · 聊天世界书：${chatBindings()!.chat_lore}`
                : ""}
            </Text>
            {worldBooks().length === 0 ? (
              <View class="flex-row items-center gap-2">
                <Text class={`flex-1 ${type.footnote} text-secondary-label`}>
                  还没有世界书
                </Text>
                <ActionButton
                  testID="chat-open-worldinfo"
                  label="管理世界书"
                  tone="outline"
                  onPress={() => openPanelSection("worldinfo")}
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
                          class={`flex-1 ${type.footnote} text-card-foreground`}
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
                            void patchBindings({ active_world_books: next });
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
                      void patchBindings({
                        active_world_books: null,
                        chat_lore: null,
                      })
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
                void patchBindings({ chat_lore: event.value || null });
              }}
            />
            <Field
              label="聊天附加提示词"
              testID="chat-prompt-override"
              value={promptOverrideDraft()}
              placeholder="附加系统指令"
              multiline
              minHeight={72}
              onChange={(value) => promptOverrideDraft.set(value)}
            />
            <FormActions>
              <ActionButton
                testID="save-chat-prompt-override"
                label="保存附加提示词"
                tone="outline"
                fullWidth
                disabled={bindingsSaving()}
                onPress={() =>
                  void patchBindings({
                    prompt_override:
                      promptOverrideDraft().trim() === ""
                        ? null
                        : promptOverrideDraft().trim(),
                  })
                }
              />
            </FormActions>
          </GroupCard>

          <GroupCard>
            <Text class={`${type.subhead} font-semibold text-card-foreground`}>
              生成
            </Text>
            <View class="gap-1.5">
              <View class="flex-row justify-between gap-2">
                <Text class={`${type.footnote} text-secondary-label`}>模型</Text>
                <Text
                  class={`flex-1 text-right ${type.footnote} text-card-foreground`}
                  style={{ numberOfLines: 1 }}
                >
                  {config().model || "未配置"}
                </Text>
              </View>
              <View class="flex-row justify-between gap-2">
                <Text class={`${type.footnote} text-secondary-label`}>上下文</Text>
                <Text class={`${type.footnote} text-card-foreground`}>
                  {String(config().context_window ?? 8192)}
                </Text>
              </View>
              <View class="flex-row justify-between gap-2">
                <Text class={`${type.footnote} text-secondary-label`}>temperature</Text>
                <Text class={`${type.footnote} text-card-foreground`}>
                  {String(config().temperature ?? "默认")}
                </Text>
              </View>
              <View class="flex-row justify-between gap-2">
                <Text class={`${type.footnote} text-secondary-label`}>max_tokens</Text>
                <Text class={`${type.footnote} text-card-foreground`}>
                  {String(config().max_tokens ?? "默认")}
                </Text>
              </View>
            </View>
          </GroupCard>

          <GroupCard testID="context-usage-panel">
            <Text class={`${type.subhead} font-semibold text-card-foreground`}>
              上下文用量
            </Text>
            <Text
              testID="context-usage"
              class={`${type.footnote} text-secondary-label`}
            >
              {contextUsage()}
            </Text>
            {contextStats()?.over_budget ? (
              <Text testID="context-warning" class={`${type.footnote} text-destructive`}>
                {`超出预算，将截断 ${contextStats()!.trimmed_messages} 条较早历史`}
              </Text>
            ) : null}
          </GroupCard>

        </View>
        )}
      </List>
    </View>
  );
}

