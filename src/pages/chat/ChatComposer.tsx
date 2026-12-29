import { colorScheme, Image, Scroll, safeArea, Text, View } from "nsh";
import { Input } from "nsh/base";
import { ActionButton, Field, MoreMenu } from "../../components/ui";
import {
  cancelGeneration,
  currentChat,
  deletedMessage,
  dismissDeletedMessage,
  draft,
  pendingAttachments,
  removePendingAttachment,
  restoreDeletedMessage,
  selected,
  sending,
} from "../../store";
import { t } from "../../i18n";
import { chatInputKeyProps, isCompact, isTerminalIdiom, keyboardHeight, usesLiquidGlass, usesPageSafeArea } from "../../adaptation";
import { chatWidthStyle } from "../../preferences";
import { formatAttachmentSize, isImageAttachment } from "../../attachments";
import { executeQuickReply } from "../../slashCommands";
import { useChat } from "./context";

export function ChatComposer() {
  const chat = useChat();
  const insets = safeArea;
  const composerDockStyle = () => {
    const keyboard = isCompact() ? keyboardHeight() : 0;
    const side = usesPageSafeArea() ? insets() : { left: 0, right: 0, bottom: 0 };
    const base = {
      paddingLeft: (isCompact() ? 10 : 16) + side.left,
      paddingRight: (isCompact() ? 10 : 16) + side.right,
      paddingBottom: isCompact()
        ? keyboard > 0
          ? 8
          : 8 + insets().bottom
        : 12 + side.bottom,
    };
    if (isTerminalIdiom) {
      return { ...base, paddingTop: 4 };
    }
    return {
      ...base,
      position: "absolute" as const,
      left: 0,
      right: 0,
      bottom: keyboard,
      pointerEvents: "box-none" as const,
      zIndex: 10,
    };
  };

  const composerFallbackStyle = () => {
    const dark = colorScheme() === "dark";
    return {
      borderWidth: 1,
      borderColor: dark ? "rgba(255,255,255,0.18)" : "rgba(255,255,255,0.72)",
      backgroundColor: dark ? "rgba(32,32,36,0.52)" : "rgba(255,255,255,0.48)",
      backdropFilter: "blur(32px) saturate(190%)",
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
  const composerGlassStyle = () => {
    const dark = colorScheme() === "dark";
    return {
      glassTintColor: dark
        ? "rgba(32,32,36,0.52)"
        : "rgba(255,255,255,0.48)",
      backdropFilter: "blur(32px) saturate(190%)",
      glassEffect: "regular" as const,
      overflow: "hidden" as const,
    };
  };


  return (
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
                  {chat.media.imageDialogOpen() && currentChat() ? (
                    <View
                      testID="image-gen-dialog"
                      class="gap-2 rounded-2xl border border-border bg-card p-3"
                    >
                      <Text class="text-sm font-semibold text-card-foreground">
                        {t("chat.imageDialogTitle")}
                      </Text>
                      <Field
                        label={t("chat.imagePrompt")}
                        testID="image-prompt-input"
                        value={chat.media.imagePrompt()}
                        multiline
                        minHeight={72}
                        onChange={(value) => chat.media.imagePrompt.set(value)}
                      />
                      <View class="flex-row flex-wrap items-center justify-end gap-2">
                        <ActionButton
                          testID="image-generate-cancel"
                          label="取消"
                          tone="outline"
                          disabled={chat.media.imageBusy()}
                          onPress={() => chat.media.imageDialogOpen.set(false)}
                        />
                        <ActionButton
                          testID="image-generate-confirm"
                          label={
                            chat.media.imageBusy()
                              ? t("chat.generatingImage")
                              : t("chat.imageConfirm")
                          }
                          tone="primary"
                          disabled={chat.media.imageBusy()}
                          onPress={() => void chat.media.confirmGenerateImage()}
                        />
                      </View>
                    </View>
                  ) : null}
                  {chat.ui.quickTrayOpen() && currentChat() ? (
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
                      {chat.data.quickItems().length === 0 ? (
                        <Text class="text-xs text-muted-foreground">
                          还没有启用的快捷回复，可在面板的「快捷回复」中添加。
                        </Text>
                      ) : (
                        <Scroll
                          horizontal
                          scrollbar={false}
                          bounces={false}
                          keyboardShouldPersistTaps="handled"
                          class="w-full"
                        >
                          <View class="flex-row items-center gap-1.5 pr-1">
                            <Each of={chat.data.quickItems()} key={(item) => item.id}>
                              {(item) => (
                                <ActionButton
                                  testID={`composer-quick-reply-${item().id}`}
                                  label={item().label}
                                  tone="outline"
                                  class="rounded-full"
                                  onPress={() => {
                                    void executeQuickReply(item().message);
                                    chat.ui.quickTrayOpen.set(false);
                                  }}
                                />
                              )}
                            </Each>
                          </View>
                        </Scroll>
                      )}
                    </View>
                  ) : null}
                  {chat.scroll.showScrollToBottom() &&
                    (currentChat()?.messages.length ?? 0) > 0 ? (
                      <View class="flex-row justify-end">
                        <ActionButton
                          testID="scroll-to-bottom"
                          label="↓ 回到底部"
                          tone="outline"
                          class="rounded-full"
                          onPress={() => chat.scroll.scrollToBottom()}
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
                    class={`gap-2 rounded-[28px] p-1.5 ${
                      usesLiquidGlass() ? "" : "border"
                    }`}
                    style={
                      usesLiquidGlass()
                        ? composerGlassStyle()
                        : composerFallbackStyle()
                    }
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
                          id: "attach",
                          label: t("chat.attach"),
                          symbol: "paperclip",
                          testID: "input-action-attach",
                          disabled: sending(),
                        },
                        {
                          id: "quickreplies",
                          label: "快捷回复",
                          symbol: "bolt",
                          testID: "input-action-quickreplies",
                          disabled: !currentChat(),
                        },
                        {
                          id: "regenerate",
                          label: "重新生成回复",
                          symbol: "arrow.clockwise",
                          testID: "input-action-regenerate",
                          disabled: !chat.header.canRegenerate(),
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
                        ...(chat.data.nonVisibleMessageCount() > 0
                          ? [
                              {
                                id: "hidden",
                                label: chat.ui.showHiddenMessages()
                                  ? `收起隐藏消息 (${chat.data.nonVisibleMessageCount()})`
                                  : `显示隐藏消息 (${chat.data.nonVisibleMessageCount()})`,
                                symbol: chat.ui.showHiddenMessages() ? "eye.slash" : "eye",
                                testID: "input-action-hidden",
                              },
                            ]
                          : []),
                        {
                          id: "transcribe",
                          label: t("chat.transcribe"),
                          symbol: "mic",
                          testID: "input-action-transcribe",
                          disabled: sending() || chat.media.transcribing(),
                        },
                      ]}
                      onSelect={(id) => chat.actions.runInputAction(id)}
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
                      onSubmit={chat.actions.submitDraft}
                      onChange={(event: { value: string }) => {
                        draft.set(event.value);
                        if (event.value === "/") chat.ui.quickTrayOpen.set(true);
                      }}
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
                        onPress={chat.actions.submitDraft}
                      />
                    )}
                  </View>
                  </View>
                  </View>
                </View>
  );
}
