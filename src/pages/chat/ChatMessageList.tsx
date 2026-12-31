import { List, Text, View, token } from "nsh";
import { TextView } from "nsh/base";
import { CharacterAvatar } from "../../components/CharacterAvatar";
import { ActionButton, GroupCard } from "../../components/ui";
import {
  config,
  currentChat,
  isGroupCharacter,
  selected,
  sending,
  streamingText,
} from "../../store";
import { isCompact, isTerminalIdiom } from "../../adaptation";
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
import { chat, type, continuous } from "../../styles";

export function ChatMessageList(props: {
  composerHeight?: () => number;
} = {}) {
  const chatSession = useChat();
  const reservedBottom = () => Math.max(16, props.composerHeight?.() ?? 0);
  // Inline JSX slot expressions so List re-evaluates them as signals change;
  // function slots are invoked once and would freeze the streaming bubble.
  const showEmptyStreamingBubble = () => chatSession.data.showStreamingBubble();
  const showFooterStreamingBubble = () =>
    chatSession.data.messageRows().length > 0 &&
    chatSession.data.showStreamingBubble();
  return (
    <View
      class="flex-1"
      style={{
        position: "relative",
        paddingLeft: "env(safe-area-inset-left)",
        paddingRight: "env(safe-area-inset-right)",
      }}
    >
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
            paddingLeft: 20,
            paddingRight: 20,
            paddingTop: 20,
            paddingBottom: isTerminalIdiom ? 20 : reservedBottom() + 16,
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
      {chatSession.scroll.showScrollToBottom() &&
      (currentChat()?.messages.length ?? 0) > 0 ? (
        <View
          class="absolute right-4"
          style={{ bottom: reservedBottom() + 12 }}
        >
          <ActionButton
            testID="scroll-to-bottom"
            label="回到底部"
            icon="arrowDown"
            tone="outline"
            hideLabel
            class="h-11 w-11 rounded-full px-0 shadow-overlay"
            onPress={() => chatSession.scroll.scrollToBottom()}
          />
        </View>
      ) : null}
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
        ...continuous,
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
    <GroupCard
      testID="chat-welcome"
      class="w-full max-w-[520px] items-center gap-4 self-center px-6 py-8"
    >
      <CharacterAvatar character={selected()!} size={76} class="rounded-card" />
      <Text class={`${type.title2} text-card-foreground`}>
        {selected()?.name}
      </Text>
      {selected()?.first_mes?.trim() ? (
        <View class="gap-(--space-2) self-stretch rounded-control bg-fill-tertiary px-(--space-4) py-(--space-3)" style={continuous}>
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
      ) : null}
    </GroupCard>
  );
}
