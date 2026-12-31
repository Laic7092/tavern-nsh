import { Text, View } from "nsh";
import {
  Button,
  Carousel,
  CarouselContent,
  CarouselItem,
} from "nsh/base";
import { CharacterAvatar } from "./CharacterAvatar";
import { allChats } from "../store";
import type { CharacterChatEntry } from "../store";
import { chatDisplayName } from "../pages/chatText";
import { continuous, surface, type } from "../styles";

function SessionGalleryCard(props: {
  entry: () => CharacterChatEntry;
  onSelect?: (entry: CharacterChatEntry) => void;
}) {
  const title = () => chatDisplayName(props.entry().chat.file_name);
  const preview = () => {
    const text = (props.entry().chat.snippet || "").replace(/\s+/g, " ").trim();
    return text || "还没有消息";
  };

  return (
    <Button
      testID={`chat-row-${props.entry().chat.file_name}`}
      accessibilityLabel={`${props.entry().character.name} · ${title()}`}
      onPress={() => props.onSelect?.(props.entry())}
      class={`w-full flex-row items-center gap-3 p-3 active:opacity-80 ${surface.cardOutlined}`}
      style={continuous}
    >
      <CharacterAvatar
        character={props.entry().character}
        size={56}
        class="rounded-control"
      />
      <View class="flex-1 gap-0.5">
        {title() && title() !== "默认会话" ? (
          <Text
            testID={`session-gallery-title-${props.entry().chat.file_name}`}
            class={`${type.footnote} text-secondary-label`}
            style={{ numberOfLines: 1 }}
          >
            {title()}
          </Text>
        ) : null}
        <Text
          testID={`session-gallery-context-${props.entry().chat.file_name}`}
          class={`${type.footnote} text-secondary-label`}
          style={{ numberOfLines: 2 }}
        >
          {preview()}
        </Text>
      </View>
    </Button>
  );
}

/** iOS 首页「继续上次」原生 Carousel 卡片画廊。 */
export function SessionGallery(props: {
  entries?: CharacterChatEntry[];
  onSelect?: (entry: CharacterChatEntry) => void;
  testID?: string;
}) {
  const items = () => {
    const source = props.entries ?? allChats();
    return [...source].sort(
      (left, right) =>
        (right.chat.last_message_date ?? 0) -
        (left.chat.last_message_date ?? 0),
    );
  };

  return (
    <Carousel accessibilityLabel="继续上次" class="w-full">
      <CarouselContent testID={props.testID ?? "session-gallery"} class="gap-3 px-4 pb-2">
        <Each
          of={items()}
          key={(entry) => `${entry.character.avatar}:${entry.chat.file_name}`}
        >
          {(entry) => (
            <CarouselItem
              class="w-[268px]"
              accessibilityLabel={`${entry().character.name} · ${chatDisplayName(entry().chat.file_name)}`}
            >
              <SessionGalleryCard entry={entry} onSelect={props.onSelect} />
            </CarouselItem>
          )}
        </Each>
      </CarouselContent>
    </Carousel>
  );
}
