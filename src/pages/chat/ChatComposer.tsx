import { Animated, colorScheme, createAnimatedValue, Image, List, reduceMotion, Text, token, View } from "nsh";
import { Button, Dialog, Input } from "nsh/base";
import { InputAccessoryView } from "nsh/mobile";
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
import { dialogAnimation, chatInputKeyProps, isCompact, isTerminalIdiom, usesLiquidGlass } from "../../adaptation";
import { chatWidthStyle } from "../../preferences";
import { formatAttachmentSize, isImageAttachment } from "../../attachments";
import { executeQuickReply } from "../../slashCommands";
import { useChat } from "./context";
import { chat as chatRecipe, surface, type } from "../../styles";

export function ChatComposer(props: {
  onHeightChange?: (height: number) => void;
} = {}) {
  const chat = useChat();
  const composerScale = createAnimatedValue(1);
  const springScale = (
    toValue: number,
    stiffness: number,
    damping: number,
    mass = 0.85,
  ) => {
    if (reduceMotion()) {
      composerScale.set(toValue);
      return;
    }
    void Animated.spring(composerScale, {
      toValue,
      stiffness,
      damping,
      mass,
    }).start();
  };
  const composerDockStyle = () => {
    const side = isCompact() ? 10 : 16;
    return {
      position: "absolute" as const,
      left: 0,
      right: 0,
      bottom: 0,
      zIndex: 10,
      pointerEvents: "box-none" as const,
      paddingLeft: `calc(env(safe-area-inset-left) + ${side}px)` as const,
      paddingRight: `calc(env(safe-area-inset-right) + ${side}px)` as const,
      paddingTop: isTerminalIdiom ? 4 : 0,
      paddingBottom: `calc(env(safe-area-inset-bottom) + ${
        isCompact() ? 8 : 12
      }px)` as const,
    };
  };

  const composerFallbackStyle = () => ({
    backgroundColor: token("glass-background"),
    backdropFilter: "blur(32px) saturate(190%)",
    overflow: "hidden" as const,
    boxShadow: [
      {
        x: 0,
        y: 12,
        blur: 32,
        spread: 0,
        color: token("scrim"),
      },
    ],
  });
  const composerGlassStyle = () => ({
    glassTintColor: token("glass-background"),
    backdropFilter: "blur(32px) saturate(190%)",
    glassEffect: "regular" as const,
    overflow: "hidden" as const,
  });

  return (
                <View
                  class="w-full"
                  style={composerDockStyle()}
                  onLayout={(event) =>
                    props.onHeightChange?.(event.bounds.size.height)
                  }
                >
                  <View
                    class="gap-2"
                    style={{
                      ...chatWidthStyle(),
                      width: "100%",
                      alignSelf: "center",
                    }}
                  >
                  <Dialog
                    testID="image-gen-dialog"
                    open={chat.media.imageDialogOpen() && !!currentChat()}
                    presentation={isCompact() ? "pageSheet" : undefined}
                    animation={dialogAnimation()}
                    accessibilityLabel={t("chat.imageDialogTitle")}
                    class={
                      isCompact()
                        ? "bg-background"
                        : "rounded-sheet border border-separator bg-background shadow-sheet"
                    }
                    style={
                      isCompact()
                        ? { width: "100%", flex: 1 }
                        : { width: 440, maxWidth: "100%", alignSelf: "center" }
                    }
                    backdropClass="bg-scrim"
                    onCancel={() => {
                      if (!chat.media.imageBusy()) {
                        chat.media.imageDialogOpen.set(false);
                      }
                    }}
                    onOpenChange={(event) => {
                      if (!event.open && !chat.media.imageBusy()) {
                        chat.media.imageDialogOpen.set(false);
                      }
                    }}
                  >
                    <View class="gap-3 p-4">
                      <Text class={`${type.headline} text-foreground`}>
                        {t("chat.imageDialogTitle")}
                      </Text>
                      <Field
                        label={t("chat.imagePrompt")}
                        testID="image-prompt-input"
                        value={chat.media.imagePrompt()}
                        multiline
                        minHeight={96}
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
                  </Dialog>
                  <Dialog
                    testID="composer-quick-tray"
                    open={chat.ui.quickTrayOpen() && !!currentChat()}
                    presentation={isCompact() ? "pageSheet" : undefined}
                    animation={dialogAnimation()}
                    accessibilityLabel="快捷回复"
                    class={
                      isCompact()
                        ? "bg-background"
                        : "rounded-sheet border border-separator bg-background shadow-sheet"
                    }
                    style={
                      isCompact()
                        ? { width: "100%", flex: 1 }
                        : { width: 440, maxWidth: "100%", alignSelf: "center", height: 320 }
                    }
                    backdropClass="bg-scrim"
                    onCancel={() => chat.ui.quickTrayOpen.set(false)}
                    onOpenChange={(event) => {
                      if (!event.open) chat.ui.quickTrayOpen.set(false);
                    }}
                  >
                    <View class="flex-1 gap-3 p-4">
                      <View class="flex-row items-center justify-between gap-2">
                        <Text class={`flex-1 ${type.headline} text-foreground`}>
                          快捷回复
                        </Text>
                        <ActionButton
                          testID="close-composer-quick-tray"
                          label="关闭"
                          icon="close"
                          hideLabel
                          accessibilityLabel="关闭快捷回复"
                          tone="ghost"
                          class="h-9 w-9 rounded-full px-0"
                          onPress={() => chat.ui.quickTrayOpen.set(false)}
                        />
                      </View>
                      {chat.data.quickItems().length === 0 ? (
                        <Text class={`${type.footnote} text-secondary-label`}>
                          还没有启用的快捷回复
                        </Text>
                      ) : (
                        <List
                          testID="composer-quick-list"
                          class="flex-1"
                          each={chat.data.quickItems()}
                          keyExtractor={(item) => item.id}
                          contentClass="gap-2 pb-2"
                        >
                          {(item) => (
                            <Button
                              testID={`composer-quick-reply-${item().id}`}
                              accessibilityLabel={item().label}
                              onPress={() => {
                                void executeQuickReply(item().message);
                                chat.ui.quickTrayOpen.set(false);
                              }}
                              class="min-h-11 w-full flex-row items-center gap-2 rounded-control bg-fill-tertiary px-3 py-2.5 active:opacity-70"
                            >
                              <View class="flex-1 gap-0.5">
                                <Text
                                  class={`${type.subhead} font-medium text-card-foreground`}
                                  style={{ numberOfLines: 1 }}
                                >
                                  {item().label}
                                </Text>
                                <Text
                                  class={`${type.caption1} text-secondary-label`}
                                  style={{ numberOfLines: 1 }}
                                >
                                  {item().message}
                                </Text>
                              </View>
                            </Button>
                          )}
                        </List>
                      )}
                    </View>
                  </Dialog>
                  {deletedMessage() &&
                  currentChat()?.file_name === deletedMessage()!.file ? (
                    <View
                      testID="undo-delete-bar"
                      class="flex-row items-center justify-between gap-2 rounded-control border border-separator bg-card px-3 py-2 shadow-overlay"
                    >
                      <Text class={`flex-1 ${type.footnote} text-card-foreground`}>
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
                    class={`${chatRecipe.composer} gap-2`}
                    style={{
                      ...(usesLiquidGlass()
                        ? composerGlassStyle()
                        : composerFallbackStyle()),
                      transform: [{ scale: composerScale }],
                    }}
                  >
                    {pendingAttachments().length > 0 ? (
                      <View
                        testID="pending-attachments"
                        class="flex-row flex-wrap gap-2"
                      >
                        <Each of={pendingAttachments()} key={(attachment) => attachment.id}>
                          {(attachment, index) => (
                            <View
                              testID={`pending-attachment-${index()}`}
                              class="flex-row items-center gap-2 rounded-control bg-card px-2 py-1.5"
                              style={{ maxWidth: "100%" }}
                            >
                              {isImageAttachment(attachment()) &&
                              attachment().data_url ? (
                                <Image
                                  testID={`pending-attachment-image-${index()}`}
                                  src={attachment().data_url!}
                                  class="overflow-hidden rounded-control"
                                  style={{ width: 30, height: 30 }}
                                />
                              ) : null}
                              <View class="gap-0.5" style={{ minWidth: 0, flexShrink: 1 }}>
                                <Text
                                  class={`${type.footnote} text-card-foreground`}
                                  style={{ numberOfLines: 1 }}
                                >
                                  {attachment().name}
                                </Text>
                                <Text class={`${type.caption2} text-tertiary-label`}>
                                  {formatAttachmentSize(attachment().size)}
                                </Text>
                              </View>
                              <ActionButton
                                testID={`remove-pending-attachment-${index()}`}
                                label="移除"
                                icon="close"
                                hideLabel
                                tone="ghost"
                                accessibilityLabel="移除待发送附件"
                                hitSlop={6}
                                class="h-8 w-8 rounded-full px-0"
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
                      onFocus={() => springScale(1.014, 420, 15, 0.75)}
                      onBlur={() => springScale(1, 320, 20, 0.85)}
                      onChange={(event: { value: string }) => {
                        draft.set(event.value);
                      }}
                      class="w-full border-0 bg-transparent px-0 py-0 text-body text-foreground"
                      style={{
                        minHeight: 40,
                        maxHeight: isCompact() ? 110 : 140,
                        minWidth: 0,
                      }}
                    />
                    <View class="flex-row items-center justify-between gap-2">
                      <MoreMenu
                        testID="chat-input-actions"
                        accessibilityLabel={t("chat.quickActions")}
                        tone="outline"
                        size="md"
                        class="h-9 w-9 shrink-0 rounded-full px-0"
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
                      {sending() ? (
                        <ActionButton
                          testID="cancel-button"
                          label={t("chat.stop")}
                          icon="stop"
                          tone="destructive"
                          size="md"
                          accessibilityLabel={t("chat.stop")}
                          class="min-h-10 rounded-full px-4"
                          onPress={cancelGeneration}
                        />
                      ) : (
                        <ActionButton
                          testID="send-button"
                          label={t("chat.send")}
                          icon="send"
                          tone="primary"
                          size="md"
                          accessibilityLabel={t("chat.send")}
                          class="min-h-10 rounded-full px-4"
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
                  <InputAccessoryView
                    nativeID="chat-input-accessory"
                    class="border-b border-separator bg-card"
                  >
                    <View class="flex-row items-center justify-around gap-1 px-2 py-1">
                      <ActionButton
                        testID="accessory-attach"
                        label={t("chat.attach")}
                        icon="attach"
                        hideLabel
                        accessibilityLabel={t("chat.attach")}
                        tone="ghost"
                        disabled={sending()}
                        class="h-9 w-9 rounded-full px-0"
                        onPress={() => chat.actions.runInputAction("attach")}
                      />
                      <ActionButton
                        testID="accessory-quickreplies"
                        label="快捷回复"
                        icon="bolt"
                        hideLabel
                        accessibilityLabel="快捷回复"
                        tone="ghost"
                        disabled={!currentChat()}
                        class="h-9 w-9 rounded-full px-0"
                        onPress={() => chat.actions.runInputAction("quickreplies")}
                      />
                      <ActionButton
                        testID="accessory-regenerate"
                        label="重新生成"
                        icon="reload"
                        hideLabel
                        accessibilityLabel="重新生成回复"
                        tone="ghost"
                        disabled={!chat.header.canRegenerate()}
                        class="h-9 w-9 rounded-full px-0"
                        onPress={() => chat.actions.runInputAction("regenerate")}
                      />
                      <ActionButton
                        testID="accessory-continue"
                        label="续写"
                        icon="send"
                        hideLabel
                        accessibilityLabel="续写"
                        tone="ghost"
                        disabled={
                          sending() ||
                          !currentChat() ||
                          (currentChat()?.messages.length ?? 0) === 0
                        }
                        class="h-9 w-9 rounded-full px-0"
                        onPress={() => chat.actions.runInputAction("continue")}
                      />
                      <ActionButton
                        testID="accessory-impersonate"
                        label="代写"
                        icon="edit"
                        hideLabel
                        accessibilityLabel="代写"
                        tone="ghost"
                        disabled={sending() || !currentChat()}
                        class="h-9 w-9 rounded-full px-0"
                        onPress={() => chat.actions.runInputAction("impersonate")}
                      />
                      <ActionButton
                        testID="accessory-nudge"
                        label="旁白推进"
                        icon="chat"
                        hideLabel
                        accessibilityLabel="旁白推进"
                        tone="ghost"
                        disabled={sending() || !currentChat()}
                        class="h-9 w-9 rounded-full px-0"
                        onPress={() => chat.actions.runInputAction("nudge")}
                      />
                    </View>
                  </InputAccessoryView>
                </View>
  );
}
