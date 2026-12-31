import { computed, Scroll, signal, Text, token, View } from "nsh";
import { Dialog, Input, TextView } from "nsh/base";
import { ActionButton, FormActions, MoreMenu } from "../../components/ui";
import { AppIcon } from "../../icons";
import { CharacterAvatar } from "../../components/CharacterAvatar";
import {
  chatError,
  currentChat,
  editMessage,
  generationAction,
  generationTargetIndex,
  isGroupCharacter,
  roxyToolDetail,
  roxyToolLabel,
  selected,
  sending,
  streamingText,
  switchSwipe,
  translatingMessageIndex,
} from "../../store";
import type { ChatMessage } from "../../types";
import { t } from "../../i18n";
import { parseReasoningBlocks } from "../chatText";
import { messageAvatarSize, preferences } from "../../preferences";
import { characterSprites, spriteForMessage, stripEmotionMarkers } from "../../sprites";
import { dialogAnimation, isCompact, isTerminalIdiom } from "../../adaptation";
import {
  swipeList,
  swipePosition,
  type MessageRowData,
  type MessageReasoningRowData,
  type MessageTextRowData,
  type MessageToolRowData,
} from "./chatModel";
import {
  applyTokenAlternative,
  messageActionItems,
  runMessageAction,
} from "./messageActions";
import { MessageAttachmentTray } from "./MessageAttachments";
import { GenerationActivity } from "./GenerationActivity";
import { groupSpeakerCharacter, groupActiveSpeakerName } from "./chatGroup";
import { useChat } from "./context";
import { chat, surface, type, continuous } from "../../styles";

export interface MessageRowProps {
  row: () => MessageRowData;
}

export function MessageRow(props: MessageRowProps) {
  const row = () => props.row();
  return (
    <>
      <If when={row().kind === "reasoning"}>
        {() => (
          <ReasoningRow row={() => row() as MessageReasoningRowData} />
        )}
      </If>
      <If when={row().kind === "tool"}>
        {() => (
          <ToolCallRow row={() => row() as MessageToolRowData} />
        )}
      </If>
      <If when={row().kind === "message"}>
        {() => (
          <TextMessageRow row={() => row() as MessageTextRowData} />
        )}
      </If>
    </>
  );
}

function ReasoningRow(props: { row: () => MessageReasoningRowData }) {
  const row = () => props.row();
  return (
    <View
      class="gap-1"
      style={{
        maxWidth: isCompact() ? "92%" : "82%",
        alignSelf: "flex-start",
      }}
    >
      <View
        testID={`reasoning-block-${row().index}`}
        class={chat.reasoning}
      >
        <View class="flex-row items-center gap-1.5">
          <AppIcon name="sparkles" size={13} color={token("secondary-label")} />
          <Text class={`${type.caption1} font-semibold text-secondary-label`}>
            思考过程
          </Text>
        </View>
        <TextView
          testID={`reasoning-text-${row().index}`}
          class={`${type.footnote} text-secondary-label`}
          markdown={row().text}
          selectable
          options={{ streaming: row().streaming }}
          streamingCaret={
            row().streaming ? (
              <Text class={`${type.footnote} text-secondary-label`}>▍</Text>
            ) : undefined
          }
        />
      </View>
    </View>
  );
}

function ToolCallRow(props: { row: () => MessageToolRowData }) {
  const row = () => props.row();
  const call = () => row().call;
  const result = () => row().result;
  const expanded = signal(false);
  const label = () => roxyToolLabel(call().tool_name ?? "");
  const detail = computed(() => {
    let args: Record<string, unknown> = {};
    try {
      const parsed = JSON.parse(call().arguments || "{}") as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        args = parsed as Record<string, unknown>;
      }
    } catch {
      args = {};
    }
    return roxyToolDetail(call().tool_name ?? "", args);
  });
  const statusLabel = () => {
    if (!result()) return "运行中…";
    return result()!.ok === false ? "失败" : "完成";
  };
  const resultText = computed(() => result()?.content ?? "");
  const resultPreview = computed(() => {
    const text = resultText();
    if (text.length <= 180) return text;
    return `${text.slice(0, 180)}…`;
  });
  return (
    <View
      class="gap-1"
      style={{
        maxWidth: isCompact() ? "92%" : "82%",
        alignSelf: "flex-start",
      }}
    >
      <View
        testID={`tool-call-${row().index}`}
        class="gap-1.5 rounded-control border-[0.5px] border-separator bg-card px-3 py-(--space-2)"
        style={continuous}
      >
        <View class="flex-row items-center gap-2">
          <AppIcon name="wand" size={13} color={token("primary")} />
          <Text class={`${type.footnote} font-semibold text-card-foreground`}>
            {label()}
          </Text>
          <Text
            testID={`tool-call-status-${row().index}`}
            class={`${type.caption2} text-secondary-label`}
          >
            {statusLabel()}
          </Text>
        </View>
        {detail() ? (
          <Text
            testID={`tool-call-detail-${row().index}`}
            class={`${type.caption2} text-secondary-label`}
            style={{ numberOfLines: 2 }}
          >
            {detail()}
          </Text>
        ) : null}
        <If when={result() !== undefined}>
          {() => (
            <View class="gap-1 border-t-[0.5px] border-separator pt-2">
              <View class="flex-row items-start gap-2">
                <Text
                  class={`flex-1 ${type.caption2} text-secondary-label`}
                  style={{ numberOfLines: expanded() ? undefined : 2 }}
                >
                  {expanded() ? resultText() : resultPreview()}
                </Text>
                <ActionButton
                  testID={`tool-result-toggle-${row().index}`}
                  label={expanded() ? "收起" : "展开"}
                  tone="ghost"
                  class="min-h-8 px-2"
                  onPress={() => expanded.set(!expanded())}
                />
              </View>
            </View>
          )}
        </If>
      </View>
    </View>
  );
}

function TextMessageRow(props: { row: () => MessageTextRowData }) {
  const session = useChat();
  const row = () => props.row();
  const message = () => row().message;
  const index = () => row().index;
  const isLast = () => row().isLast;

  const isLive = () => row().live === true;
  const isStreamingRow = computed(() => {
    if (isLive()) return row().streaming === true;
    if (!sending() || generationTargetIndex() !== index()) return false;
    const action = generationAction();
    return (
      action === "continue" ||
      action === "regenerate" ||
      action === "send" ||
      action === "nudge"
    );
  });
  const liveReasoning = computed(() => {
    if (!isStreamingRow() || isLive()) return "";
    return parseReasoningBlocks(streamingText()).reasoning;
  });
  const regenerating = computed(
    () =>
      !isLive() &&
      isStreamingRow() &&
      generationAction() === "regenerate",
  );
  const display = computed(() => {
    const current = message();
    if (isLive()) {
      const text = row().text;
      if (isStreamingRow()) {
        return stripEmotionMarkers(text);
      }
      return session.data.displayText(
        text,
        current.display_placement,
        current.display_depth,
      );
    }
    if (isStreamingRow()) {
      const action = generationAction();
      const streaming = stripEmotionMarkers(
        parseReasoningBlocks(streamingText()).content,
      );
      if (action === "continue") return current.mes + streaming;
      if (action === "regenerate" || action === "send" || action === "nudge") {
        return streaming;
      }
    }
    return session.data.displayText(
      current.mes,
      current.display_placement,
      current.display_depth,
    );
  });
    const avatarCharacter = computed(
    () => groupSpeakerCharacter(message()) ?? selected()!,
    );
    const sprite = computed(() =>
      spriteForMessage(message(), characterSprites()),
    );
    const swipes = computed(() => swipeList(message()));
    const swipePos = computed(() => swipePosition(message()));
  const isEditing = computed(() => session.ui.editingIndex() === index());
  const reasoningExpanded = computed(
    () => session.ui.expandedReasoningIndex() === index(),
  );
  const isTranslating = computed(
    () => translatingMessageIndex() === index(),
  );
  const tokenDialogOpen = computed(() => session.ui.tokenDialogIndex() === index());
  const cacheHitLabel = computed(() => {
    const rate = message().extra?.usage?.cache_hit_rate;
    if (rate == null) return "";
    const percent = Math.round(Math.max(0, Math.min(1, rate)) * 100);
    return `CH: ${percent}%`;
  });
  const attachments = computed(() => message().extra?.attachments ?? []);
  const actionItems = computed(() =>
    messageActionItems(index(), message(), isLast(), swipes().length, {
      imageBusy: session.media.imageBusy(),
      ttsBusy: session.media.ttsBusy(),
    }),
  );
  function runAction(action: string) {
    runMessageAction(index(), message(), isLast(), action, {
      openCheckpoints: (position: number) =>
        void session.checkpoints.openCheckpointsDialog(position),
      openImageDialog: session.media.openImageDialog,
      speakMessage: session.media.speakMessage,
      setEditingIndex: (value: number) => session.ui.editingIndex.set(value),
      setEditingText: (value: string) => session.ui.editingText.set(value),
      setTokenDialogIndex: (value: number) =>
        session.ui.tokenDialogIndex.set(value),
    });
  }

    return (
      <View
        class="gap-1.5"
        style={{
          maxWidth: isTerminalIdiom
            ? undefined
            : isCompact()
              ? "92%"
              : "82%",
          alignSelf: isTerminalIdiom
            ? "stretch"
            : message().is_user
              ? "flex-end"
              : "flex-start",
        }}
      >
        <View
          class={message().is_user ? chat.bubbleUser : chat.bubbleAssistant}
          style={{ ...continuous, maxWidth: "100%" }}
        >
          <View class="flex-row flex-wrap items-center gap-2">
            {!message().is_user ? (
              <CharacterAvatar
                character={avatarCharacter()}
                size={messageAvatarSize()}
                testID={
                  sprite()
                    ? `message-sprite-${index()}`
                    : `message-avatar-${index()}`
                }
                overrideSrc={sprite()?.data_url}
              />
            ) : null}
            <Text
              class={message().is_user ? chat.metaUser : chat.metaAssistant}
            >
              {message().is_user
                ? "你"
                : isGroupCharacter(selected())
                  ? message().name ||
                    groupActiveSpeakerName() ||
                    selected()?.name
                  : selected()?.name ?? message().name}
            </Text>
            {preferences().show_timestamps && message().send_date ? (
              <Text
                testID={`message-timestamp-${index()}`}
                class={`${type.caption2} ${
                  message().is_user ? "text-primary-foreground" : "text-tertiary-label"
                }`}
              >
                {message().send_date}
              </Text>
            ) : null}
            {message().visibility !== "visible" ? (
              <Text
                testID={`message-visibility-${index()}`}
                class={`rounded-full bg-fill px-2 py-0.5 ${type.caption2} text-secondary-label`}
              >
                {message().visibility === "hidden" ? "隐藏" : "仅提示词"}
              </Text>
            ) : null}
          </View>

          {liveReasoning() ? (
            <View
              testID={`message-reasoning-${index()}`}
              class={chat.reasoning}
            >
              <Text class={`${type.caption1} font-semibold text-secondary-label`}>
                思考过程
              </Text>
              <Text
                testID={`message-reasoning-live-${index()}`}
                class={`${type.footnote} text-secondary-label`}
              >
                {liveReasoning()}
              </Text>
            </View>
          ) : !regenerating() && message().extra?.reasoning ? (
            <View
              testID={`message-reasoning-${index()}`}
              class={chat.reasoning}
            >
              <ActionButton
                testID={`toggle-reasoning-${index()}`}
                label={
                  reasoningExpanded()
                    ? "收起思考过程"
                    : "查看思考过程"
                }
                tone="ghost"
                onPress={() =>
                  session.ui.expandedReasoningIndex.set(
                    reasoningExpanded() ? -1 : index(),
                  )
                }
              />
              {reasoningExpanded() ? (
                <Text class={`${type.footnote} text-secondary-label`}>
                  {message().extra?.reasoning}
                </Text>
              ) : null}
            </View>
          ) : null}
          {isEditing() ? (
            <View class="gap-2" style={{ width: 420, maxWidth: "100%" }}>
              <Input
                testID="message-edit-input"
                accessibilityLabel="编辑消息"
                autoFocus
                value={session.ui.editingText()}
                multiline
                onChange={(event: { value: string }) =>
                  session.ui.editingText.set(event.value)
                }
                class="w-full rounded-control bg-fill-tertiary px-3 py-2 text-body text-foreground"
                style={{ ...continuous, minHeight: 88 }}
              />
              <FormActions>
                <ActionButton
                  testID="save-message-edit"
                  label="保存修改"
                  tone="primary"
                  fullWidth
                  disabled={sending()}
                  onPress={() => {
                    const character = selected();
                    const chat = currentChat();
                    if (!character || !chat) return;
                    const target = index();
                    const text = session.ui.editingText();
                    if (!text.trim()) {
                      chatError.set("消息内容不能为空");
                      return;
                    }
                    session.ui.editingIndex.set(-1);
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
                  fullWidth
                  onPress={() => session.ui.editingIndex.set(-1)}
                />
              </FormActions>
            </View>
          ) : message().is_user ? (
            <Text class={`${type.body} text-primary-foreground`}>
              {display()}
            </Text>
          ) : (
            <TextView
              class={`${type.body} text-card-foreground`}
              markdown={display()}
              selectable
              options={{ streaming: isStreamingRow() }}
              streamingCaret={
                isStreamingRow() ? (
                  <Text class={`${type.body} text-secondary-label`}>▍</Text>
                ) : undefined
              }
            />
          )}
          {isStreamingRow() && !isLive() ? (
            <GenerationActivity
              statusTestID={`message-status-${index()}`}
              stepsTestID={`message-steps-${index()}`}
            />
          ) : null}
          {isTranslating() ? (
            <Text
              testID={`translation-busy-${index()}`}
              class={`${type.footnote} text-secondary-label`}
            >
              {t("chat.translating")}
            </Text>
          ) : null}
          {message().extra?.translation?.text ? (
            <View
              testID={`message-translation-${index()}`}
              class={`gap-1 border-t-[0.5px] pt-2 ${
                message().is_user ? "border-primary-foreground/25" : "border-separator"
              }`}
            >
              <Text
                class={`${type.caption2} font-medium ${
                  message().is_user ? "text-primary-foreground" : "text-secondary-label"
                }`}
              >
                {t("chat.translation.label")}
                {message().extra?.translation?.target_language
                  ? ` · ${message().extra?.translation?.target_language}`
                  : ""}
              </Text>
              <Text
                class={`${type.subhead} ${
                  message().is_user ? "text-primary-foreground" : "text-card-foreground"
                }`}
              >
                {message().extra?.translation?.text}
              </Text>
            </View>
          ) : null}
          {attachments().length > 0 ? (
            <MessageAttachmentTray message={message} index={index} />
          ) : null}
          {!isEditing() && !row().live && !message().is_user && swipes().length > 1 ? (
            <View class="flex-row items-center justify-end gap-1">
              <ActionButton
                testID={`swipe-prev-${index()}`}
                label="上一个"
                icon="chevronLeft"
                hideLabel
                tone="ghost"
                size="lg"
                accessibilityLabel="上一个候选回复"
                hitSlop={4}
                class="h-10 w-10 rounded-full px-0"
                disabled={sending() || swipePos() === 0}
                onPress={() => {
                  const character = selected();
                  const chat = currentChat();
                  if (!character || !chat) return;
                  const position = swipePos();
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
                class={`${type.footnote} font-medium text-secondary-label`}
              >
                {`${swipePos() + 1}/${swipes().length}`}
              </Text>
              <ActionButton
                testID={`swipe-next-${index()}`}
                label="下一个"
                icon="chevronRight"
                hideLabel
                tone="ghost"
                size="lg"
                accessibilityLabel="下一个候选回复"
                hitSlop={4}
                class="h-10 w-10 rounded-full px-0"
                disabled={sending() || swipePos() >= swipes().length - 1}
                onPress={() => {
                  const character = selected();
                  const chat = currentChat();
                  if (!character || !chat) return;
                  const position = swipePos();
                  if (position < swipes().length - 1) {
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
        </View>

        {!isEditing() && !row().live ? (
          <View
            class={`${chat.actionBar} ${
              message().is_user ? "justify-end" : "justify-start"
            }`}
          >
            {!message().is_user && cacheHitLabel() ? (
              <Text
                testID={`message-cache-hit-${index()}`}
                class={`px-1 ${type.caption2} text-tertiary-label`}
              >
                {cacheHitLabel()}
              </Text>
            ) : null}
            <ActionButton
              testID={`message-copy-${index()}`}
              label="复制"
              tone="ghost"
              class="min-h-8 px-2"
              onPress={() => runAction("copy")}
            />
            {!message().is_user && isLast() && !sending() ? (
              <ActionButton
                testID={`message-regenerate-${index()}`}
                label="重新生成"
                tone="ghost"
                class="min-h-8 px-2"
                onPress={() => runAction("regenerate")}
              />
            ) : null}
            <MoreMenu
              testID={`message-more-${index()}`}
              tone="ghost"
              accessibilityLabel="消息操作"
              class="min-h-11 px-2"
              items={actionItems()}
              onSelect={runAction}
            />
          </View>
        ) : null}
        <Dialog
          testID="token-probabilities-dialog"
          open={tokenDialogOpen()}
          presentation={isCompact() ? "pageSheet" : undefined}
          animation={dialogAnimation()}
          accessibilityLabel="Token 概率与局部候选"
          class={
            isCompact()
              ? "bg-background"
              : "rounded-sheet border-[0.5px] border-separator bg-background shadow-sheet"
          }
          style={
            isCompact()
              ? { width: "100%", flex: 1 }
              : { ...continuous, width: 440, maxWidth: "100%", alignSelf: "center" }
          }
          backdropClass="bg-scrim"
          onCancel={() => session.ui.tokenDialogIndex.set(-1)}
          onOpenChange={(event) => {
            if (!event.open) session.ui.tokenDialogIndex.set(-1);
          }}
        >
          <View class="gap-3 p-4">
            <View class="flex-row items-center justify-between gap-2">
              <Text class={`${type.headline} text-foreground`}>
                Token 概率与局部候选
              </Text>
              <ActionButton
                testID="close-token-probabilities"
                label="关闭"
                tone="ghost"
                size="sm"
                onPress={() => session.ui.tokenDialogIndex.set(-1)}
              />
            </View>
            <Text class={`${type.footnote} text-secondary-label`}>
              点击候选 Token 替换该位置并保存消息。
            </Text>
            <Scroll style={{ maxHeight: 420 }}>
              <View class="gap-(--space-2)">
                <Each
                  of={message().extra?.token_probabilities ?? []}
                  key="index"
                >
                  {(entry, tokenIndex) => {
                    const alternatives = computed(() =>
                      (entry().top ?? []).filter(
                        (item) => item.token !== entry().token,
                      ),
                    );
                    return (
                      <View
                        testID={`token-row-${tokenIndex()}`}
                        class="gap-1.5 rounded-control bg-fill-tertiary p-(--space-3)"
                        style={continuous}
                      >
                        <View class="flex-row items-center justify-between gap-2">
                          <Text class={`${type.footnote} font-medium text-card-foreground`}>
                            {JSON.stringify(entry().token)}
                          </Text>
                          <Text class={`${type.footnote} text-secondary-label`}>
                            {(entry().probability * 100).toFixed(1)}%
                          </Text>
                        </View>
                        {alternatives().length > 0 ? (
                          <View class="flex-row flex-wrap gap-1">
                            <Each of={alternatives()} key="index">
                              {(alternative) => (
                                <ActionButton
                                  testID={`token-alt-${tokenIndex()}-${alternative().token}`}
                                  label={`${JSON.stringify(alternative().token)} ${(alternative().probability * 100).toFixed(1)}%`}
                                  tone="outline"
                                  disabled={sending()}
                                  onPress={() =>
                                    applyTokenAlternative(
                                      index(),
                                      tokenIndex(),
                                      alternative().token,
                                      (value: number) =>
                                        session.ui.tokenDialogIndex.set(value),
                                    )
                                  }
                                />
                              )}
                            </Each>
                          </View>
                        ) : null}
                      </View>
                    );
                  }}
                </Each>
              </View>
            </Scroll>
          </View>
        </Dialog>
      </View>
    );
}
