import { List, Text, View, safeArea, token } from "nsh";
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
import { isCompact, isTerminalIdiom, keyboardHeight, usesPageSafeArea } from "../../adaptation";
import { chatWidthStyle, messageAvatarSize } from "../../preferences";
import { renderMacros } from "../../macros";
import { parseReasoningBlocks } from "../chatText";
import { stripEmotionMarkers } from "../../sprites";
import { MessageRow } from "./MessageRow";
import { GenerationActivity } from "./GenerationActivity";
import {
  groupActiveSpeakerCharacter,
  groupActiveSpeakerName,
} from "./chatGroup";
import { useChat } from "./context";
import { chat, type } from "../../styles";

export function ChatMessageList() {
  const chatSession = useChat();
  const insets = safeArea;
  // Inline JSX slot expressions so List re-evaluates them as signals change;
  // function slots are invoked once and would freeze the streaming bubble.
  const showEmptyStreamingBubble = () => chatSession.data.showStreamingBubble();
  const showFooterStreamingBubble = () =>
    chatSession.data.messageRows().length > 0 &&
    chatSession.data.showStreamingBubble();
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
          each={chatSession.data.messageRows()}
          keyExtractor={(row) => row.key}
          estimatedItemSize={isTerminalIdiom ? 96 : 140}
          initialScrollAtEnd
          maintainVisibleContentPosition={{ autoscrollToBottomThreshold: 0 }}
          contentStyle={{
            paddingLeft: 20 + (usesPageSafeArea() ? insets().left : 0),
            paddingRight: 20 + (usesPageSafeArea() ? insets().right : 0),
            paddingTop: 20,
            paddingBottom: isTerminalIdiom
              ? 20
              : isCompact()
                ? 104 + insets().bottom + keyboardHeight()
                : 116,
            gap: 14,
          }}
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          ref={(node) => chatSession.scroll.setMessageScroll(node)}
          onScroll={chatSession.scroll.handleMessageScroll}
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
      class={chat.bubbleAssistant}
      style={{
        maxWidth: isCompact() ? "92%" : "82%",
        alignSelf: "flex-start",
      }}
    >
      <View class="flex-row items-center gap-2">
        <CharacterAvatar
          character={groupActiveSpeakerCharacter() ?? selected()!}
          size={messageAvatarSize()}
        />
        <Text class={chat.metaAssistant}>
          {isGroupCharacter(selected())
            ? groupActiveSpeakerName() || selected()?.name
            : selected()?.name}
        </Text>
      </View>
      {streaming().reasoning ? (
        <View testID="streaming-reasoning" class={chat.reasoning}>
          <Text class={`${type.caption1} font-semibold text-secondary-label`}>
            思考过程
          </Text>
          <Text
            testID="streaming-reasoning-text"
            class={`${type.footnote} text-secondary-label`}
          >
            {streaming().reasoning}
          </Text>
        </View>
      ) : null}
      {streaming().content ? (
        <TextView
          testID="streaming-content"
          class={`${type.body} text-card-foreground`}
          markdown={streaming().content}
          options={{ streaming: true }}
          streamingCaret={
            <Text class={`${type.body} text-secondary-label`}>▍</Text>
          }
        />
      ) : null}
      <GenerationActivity
        statusTestID="streaming-status"
        stepsTestID="streaming-steps"
      />
    </View>
  );
}

function ChatWelcome() {
  return (
    <View
      testID="chat-welcome"
      class="items-center gap-4 self-center rounded-card border border-separator bg-card px-6 py-8"
      style={{ maxWidth: 520, width: "100%" }}
    >
      <CharacterAvatar character={selected()!} size={76} class="rounded-card" />
      <View class="items-center gap-1">
        <Text class={`${type.title2} text-card-foreground`}>
          {selected()?.name}
        </Text>
        <Text class={`${type.footnote} text-secondary-label`}>
          这段对话还没有开始
        </Text>
      </View>
      {selected()?.first_mes?.trim() ? (
        <View class="gap-2 self-stretch rounded-control bg-fill-tertiary px-4 py-3.5">
          <Text class={`${type.caption1} font-semibold text-secondary-label`}>
            开场白
          </Text>
          <TextView
            testID="chat-welcome-greeting"
            class={`${type.body} text-card-foreground`}
            markdown={renderMacros(
              selected()!.first_mes,
              selected()!.name,
              config().user_name,
            )}
          />
        </View>
      ) : (
        <Text class={`${type.subhead} text-secondary-label`}>
          在下方输入消息，开始这段对话
        </Text>
      )}
      <View class="flex-row items-center gap-1.5">
        <Text class={`${type.caption1} text-tertiary-label`}>
          输入
        </Text>
        <View class="rounded-control bg-fill-tertiary px-2 py-0.5">
          <Text class={`${type.caption1} font-medium text-secondary-label`}>
            /
          </Text>
        </View>
        <Text class={`${type.caption1} text-tertiary-label`}>
          使用快捷回复
        </Text>
      </View>
    </View>
  );
}
