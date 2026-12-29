import { Scroll, safeArea, Text, token, View } from "nsh";
import { TextView } from "nsh/base";
import { CharacterAvatar } from "../../components/CharacterAvatar";
import {
  config,
  currentChat,
  isGroupCharacter,
  selected,
  sending,
  streamingText,
} from "../../store";
import { isCompact, isTerminalIdiom, keyboardHeight } from "../../adaptation";
import { chatWidthStyle, messageAvatarSize } from "../../preferences";
import { renderMacros } from "../../macros";
import type { ScrollEvent, ScrollRef } from "nsh";
import type { ChatMessage } from "../../types";
import { MessageRow } from "./MessageRow";
import type { MessageRowData } from "./chatModel";
import { groupActiveSpeakerCharacter, groupActiveSpeakerName } from "./chatGroup";
import { useChat } from "./context";

export function ChatMessageList() {
  const chat = useChat();
  const insets = safeArea;
  return (
                    <View class="flex-1" style={{ position: "relative" }}>
                    <Scroll
                      testID="chat-messages"
                      class="flex-1"
                      keyboardDismissMode="interactive"
                      keyboardShouldPersistTaps="handled"
                      ref={(node) => (chat.scroll.setMessageScroll(node))}
                      onScroll={chat.scroll.handleMessageScroll}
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
                              ? 96 + insets().bottom + keyboardHeight()
                              : 108,
                        }}
                      >
                        <Each
                          of={chat.data.messageRows()}
                          key={(row) => String(row.index)}
                        >
                          {(row) => (
                            <MessageRow row={row} />
                          )}
                        </Each>
                        {chat.data.showStreamingBubble() ? (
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
                              或者输入 / 使用快捷回复
                            </Text>
                          </View>
                        ) : null}
                      </View>
                    </Scroll>
                    </View>
  );
}
