import { computed, Text, token, View } from "nsh";
import { Input, TextView } from "nsh/base";
import { ActionButton, MoreMenu } from "../../components/ui";
import { CharacterAvatar } from "../../components/CharacterAvatar";
import {
  chatError,
  currentChat,
  editMessage,
  generationAction,
  generationStatus,
  generationTargetIndex,
  isGroupCharacter,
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
import { isCompact, isTerminalIdiom } from "../../adaptation";
import { swipeList, swipePosition, type MessageRowData } from "./chatModel";
import {
  applyTokenAlternative,
  messageActionItems,
  runMessageAction,
} from "./messageActions";
import { MessageAttachmentTray } from "./MessageAttachments";
import { groupSpeakerCharacter, groupActiveSpeakerName } from "./chatGroup";
import { useChat } from "./context";

export interface MessageRowProps {
  row: () => MessageRowData;
}

export function MessageRow(props: MessageRowProps) {
  const session = useChat();
  const row = () => props.row();
  const message = () => row().message;
  const index = () => row().index;
  const isLast = () => row().isLast;

  const isStreamingRow = computed(() => {
    if (!sending() || generationTargetIndex() !== index()) return false;
    const action = generationAction();
    return action === "continue" || action === "regenerate";
  });
  const liveReasoning = computed(() => {
    if (!isStreamingRow()) return "";
    return parseReasoningBlocks(streamingText()).reasoning;
  });
  const display = computed(() => {
      const current = message();
      if (isStreamingRow()) {
        const action = generationAction();
        const streaming = stripEmotionMarkers(
          parseReasoningBlocks(streamingText()).content,
        );
        if (action === "continue") return current.mes + streaming;
        if (action === "regenerate") return streaming || current.mes;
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
        class="gap-1"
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
                : isGroupCharacter(selected())
                  ? message().name ||
                    groupActiveSpeakerName() ||
                    selected()?.name
                  : selected()?.name ?? message().name}
            </Text>
            {preferences().show_timestamps && message().send_date ? (
              <Text
                testID={`message-timestamp-${index()}`}
                class="text-[11px]"
                style={{
                  color: message().is_user
                    ? token("primary-foreground")
                    : token("muted-foreground"),
                  opacity: 0.7,
                }}
              >
                {message().send_date}
              </Text>
            ) : null}
            {message().visibility !== "visible" ? (
              <Text
                testID={`message-visibility-${index()}`}
                class="rounded-full border border-border px-1.5 py-0.5 text-xs text-muted-foreground"
              >
                {message().visibility === "hidden" ? "隐藏" : "仅提示词"}
              </Text>
            ) : null}
          </View>

          {isStreamingRow() && generationStatus() ? (
            <Text
              testID={`message-status-${index()}`}
              class="text-xs font-medium text-muted-foreground"
            >
              {generationStatus()}
            </Text>
          ) : null}
          {liveReasoning() ? (
            <View
              testID={`message-reasoning-${index()}`}
              class="gap-1 rounded-lg border border-border/70 bg-background/40 p-2"
            >
              <Text class="text-xs font-medium text-muted-foreground">
                思考过程
              </Text>
              <Text
                testID={`message-reasoning-live-${index()}`}
                class="text-xs text-muted-foreground"
              >
                {liveReasoning()}
              </Text>
            </View>
          ) : message().extra?.reasoning ? (
            <View
              testID={`message-reasoning-${index()}`}
              class="gap-1 rounded-lg border border-border/70 bg-background/40 p-2"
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
                <Text class="text-xs text-muted-foreground">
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
                  onPress={() => session.ui.editingIndex.set(-1)}
                />
              </View>
            </View>
          ) : message().is_user ? (
            <Text
              class="text-sm"
              style={{ color: token("primary-foreground") }}
            >
              {display()}
            </Text>
          ) : (
            <TextView
              class="text-sm"
              markdown={display()}
              selectable
              options={{ streaming: isStreamingRow() }}
              streamingCaret={
                isStreamingRow() ? (
                  <Text class="text-sm text-muted-foreground">▍</Text>
                ) : undefined
              }
            />
          )}
          {isTranslating() ? (
            <Text
              testID={`translation-busy-${index()}`}
              class="text-xs text-muted-foreground"
            >
              {t("chat.translating")}
            </Text>
          ) : null}
          {message().extra?.translation?.text ? (
            <View
              testID={`message-translation-${index()}`}
              class="gap-0.5 border-t border-border/60 pt-1.5"
            >
              <Text
                class="text-[11px] font-medium"
                style={{
                  color: message().is_user
                    ? token("primary-foreground")
                    : token("muted-foreground"),
                  opacity: 0.75,
                }}
              >
                {t("chat.translation.label")}
                {message().extra?.translation?.target_language
                  ? ` · ${message().extra?.translation?.target_language}`
                  : ""}
              </Text>
              <Text
                class="text-sm"
                style={{
                  color: message().is_user
                    ? token("primary-foreground")
                    : token("card-foreground"),
                }}
              >
                {message().extra?.translation?.text}
              </Text>
            </View>
          ) : null}
          {attachments().length > 0 ? (
            <MessageAttachmentTray message={message} index={index} />
          ) : null}
        </View>

        {!isEditing() ? (
          <View
            class="flex-row flex-wrap items-center gap-1"
            style={{
              justifyContent: message().is_user ? "flex-end" : "flex-start",
            }}
          >
            {!message().is_user && swipes().length > 1 ? (
              <View class="flex-row items-center gap-0.5">
                <ActionButton
                  testID={`swipe-prev-${index()}`}
                  label="‹"
                  tone="ghost"
                  accessibilityLabel="上一个候选回复"
                  hitSlop={8}
                  class="h-7 px-2"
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
                  class="text-xs text-muted-foreground"
                >
                  {`${swipePos() + 1}/${swipes().length}`}
                </Text>
                <ActionButton
                  testID={`swipe-next-${index()}`}
                  label="›"
                  tone="ghost"
                  accessibilityLabel="下一个候选回复"
                  hitSlop={8}
                  class="h-7 px-2"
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
            <ActionButton
              testID={`message-copy-${index()}`}
              label="复制"
              tone="ghost"
              class="h-7 px-2"
              onPress={() => runAction("copy")}
            />
            {!message().is_user && isLast() && !sending() ? (
              <ActionButton
                testID={`message-regenerate-${index()}`}
                label="重新生成"
                tone="ghost"
                class="h-7 px-2"
                onPress={() => runAction("regenerate")}
              />
            ) : null}
            <MoreMenu
              testID={`message-more-${index()}`}
              tone="ghost"
              accessibilityLabel="消息操作"
              class="h-7 px-2"
              items={actionItems()}
              onSelect={runAction}
            />
          </View>
        ) : null}
        {tokenDialogOpen() ? (
          <View
            testID="token-probabilities-dialog"
            class="gap-2 rounded-xl border border-border bg-card p-2.5"
            style={{ width: 380, maxWidth: "100%" }}
          >
            <View class="flex-row items-center justify-between gap-2">
              <Text class="text-xs font-semibold text-card-foreground">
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
            <Text class="text-xs text-muted-foreground">
              点击候选 Token 替换该位置并保存消息。
            </Text>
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
                                  (value: number) => session.ui.tokenDialogIndex.set(value),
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
        ) : null}
      </View>
    );
}
