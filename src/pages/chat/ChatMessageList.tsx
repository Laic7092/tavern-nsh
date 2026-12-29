import { List, Text, View, safeArea, token } from "nsh";
import { TextView } from "nsh/base";
import { CharacterAvatar } from "../../components/CharacterAvatar";
import {
  config,
  currentChat,
  generationStatus,
  isGroupCharacter,
  selected,
  sending,
  streamingText,
} from "../../store";
import { isCompact, isTerminalIdiom, keyboardHeight } from "../../adaptation";
import { chatWidthStyle, messageAvatarSize } from "../../preferences";
import { renderMacros } from "../../macros";
import { parseReasoningBlocks } from "../chatText";
import { stripEmotionMarkers } from "../../sprites";
import { MessageRow } from "./MessageRow";
import {
  groupActiveSpeakerCharacter,
  groupActiveSpeakerName,
} from "./chatGroup";
import { useChat } from "./context";

export function ChatMessageList() {
  const chat = useChat();
  const insets = safeArea;
  // Inline JSX slot expressions so List re-evaluates them as signals change;
  // function slots are invoked once and would freeze the streaming bubble.
  const showEmptyStreamingBubble = () => chat.data.showStreamingBubble();
  const showFooterStreamingBubble = () =>
    chat.data.messageRows().length > 0 && chat.data.showStreamingBubble();
  return (
    <View class="flex-1" style={{ position: "relative" }}>
      <View
        testID="chat-messages-inner"
        class="flex-1"
        style={{
          ...chatWidthStyle(),
          width: "100%",
          alignSelf: "center",
        }}
      >
        <List
          testID="chat-messages"
          class="flex-1"
          each={chat.data.messageRows()}
          keyExtractor={(row) => String(row.index)}
          estimatedItemSize={isTerminalIdiom ? 96 : 140}
          initialScrollAtEnd
          maintainVisibleContentPosition={{ autoscrollToBottomThreshold: 0 }}
          contentStyle={{
            paddingLeft: 24,
            paddingRight: 24,
            paddingTop: 20,
            paddingBottom: isTerminalIdiom
              ? 20
              : isCompact()
                ? 96 + insets().bottom + keyboardHeight()
                : 108,
            gap: 16,
          }}
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          ref={(node) => chat.scroll.setMessageScroll(node)}
          onScroll={chat.scroll.handleMessageScroll}
          empty={
            showEmptyStreamingBubble() ? (
              <ChatStreamingBubble />
            ) : currentChat() &&
              currentChat()!.messages.length === 0 &&
              !sending() ? (
              <ChatWelcome />
            ) : null
          }
          footer={
            showFooterStreamingBubble() ? <ChatStreamingBubble /> : null
          }
        >
          {(row) => <MessageRow row={row} />}
        </List>
      </View>
    </View>
  );
}

function ChatStreamingBubble() {
  const streaming = () => {
    const parsed = parseReasoningBlocks(streamingText());
    return { ...parsed, content: stripEmotionMarkers(parsed.content) };
  };
  return (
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
          character={groupActiveSpeakerCharacter() ?? selected()!}
          size={messageAvatarSize()}
        />
        <Text class="text-xs font-medium text-muted-foreground">
          {isGroupCharacter(selected())
            ? groupActiveSpeakerName() || selected()?.name
            : selected()?.name}
        </Text>
      </View>
      {generationStatus() ? (
        <Text
          testID="streaming-status"
          class="text-xs font-medium text-muted-foreground"
        >
          {generationStatus()}
        </Text>
      ) : null}
      {streaming().reasoning ? (
        <View
          testID="streaming-reasoning"
          class="gap-1 rounded-lg border border-border/70 bg-background/40 p-2"
        >
          <Text class="text-xs font-medium text-muted-foreground">
            思考过程
          </Text>
          <Text
            testID="streaming-reasoning-text"
            class="text-xs text-muted-foreground"
          >
            {streaming().reasoning}
          </Text>
        </View>
      ) : null}
      {streaming().content ? (
        <TextView
          testID="streaming-content"
          class="text-sm"
          markdown={streaming().content}
          options={{ streaming: true }}
          streamingCaret={
            <Text class="text-sm text-muted-foreground">▍</Text>
          }
        />
      ) : streaming().reasoning || generationStatus() ? null : (
        <Text class="text-sm text-muted-foreground">正在思考…</Text>
      )}
    </View>
  );
}

function ChatWelcome() {
  return (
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
        <Text class="text-xs text-muted-foreground">这段对话还没有开始</Text>
      </View>
      {selected()?.first_mes?.trim() ? (
        <View class="gap-2 self-stretch rounded-2xl bg-muted px-4 py-3">
          <Text class="text-xs font-medium text-muted-foreground">开场白</Text>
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
  );
}
