import { Text, token, View } from "nsh";
import {
  Button,
  Carousel,
  CarouselContent,
  CarouselItem,
} from "nsh/base";
import { AppIcon } from "../icons";
import { CharacterAvatar } from "./CharacterAvatar";
import { allChats, currentChat } from "../store";
import type { CharacterChatEntry } from "../store";
import { chatDisplayName, relativeTime } from "../pages/chatText";
import { Badge } from "./ui";
import { surface, type } from "../styles";

function SessionGalleryCard(props: {
  entry: () => CharacterChatEntry;
  onSelect?: (entry: CharacterChatEntry) => void;
}) {
  const title = () => chatDisplayName(props.entry().chat.file_name);
  const preview = () => {
    const text = (props.entry().chat.snippet || "")
      .replace(/\s+/g, " ")
      .trim();
    return text || "还没有可预览的消息";
  };
  const time = () => relativeTime(props.entry().chat.last_message_date);
  const active = () =>
    currentChat()?.file_name === props.entry().chat.file_name;

  return (
    <Button
      testID={`chat-row-${props.entry().chat.file_name}`}
      accessibilityLabel={`${props.entry().character.name} · ${title()}`}
      selected={active()}
      onPress={() => props.onSelect?.(props.entry())}
      class={`w-full flex-col items-stretch gap-3 p-4 active:opacity-80 ${
        active() ? surface.cardSelected : surface.cardOutlined
      }`}
    >
      <View class="flex-row items-center gap-3">
        <CharacterAvatar
          character={props.entry().character}
          size={48}
          class="rounded-control"
        />
        <View class="flex-1 gap-0.5">
          <Text
            class={`${type.headline} text-card-foreground`}
            style={{ numberOfLines: 1 }}
          >
            {props.entry().character.name}
          </Text>
          <Text
            testID={`session-gallery-title-${props.entry().chat.file_name}`}
            class={`${type.footnote} text-secondary-label`}
            style={{ numberOfLines: 1 }}
          >
            {title()}
          </Text>
        </View>
        {time() ? (
          <Text class={`${type.caption2} text-tertiary-label`}>{time()}</Text>
        ) : null}
      </View>

      <Text
        testID={`session-gallery-context-${props.entry().chat.file_name}`}
        class={`${type.footnote} text-secondary-label`}
        style={{ numberOfLines: 2 }}
      >
        {preview()}
      </Text>

      <View class="flex-row items-center gap-2 pt-0.5">
        <Text class={`${type.caption2} text-tertiary-label`}>
          {props.entry().chat.chat_items} 条消息
        </Text>
        {active() ? (
          <Badge tone="primary" class="ml-auto">
            <View class="flex-row items-center gap-1">
              <View class="h-1.5 w-1.5 rounded-full bg-primary" />
              <Text class={`${type.caption2} font-semibold text-primary`}>
                当前会话
              </Text>
            </View>
          </Badge>
        ) : (
          <View class="ml-auto">
            <AppIcon
              name="chevronRight"
              size={13}
              color={token("tertiary-label")}
            />
          </View>
        )}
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
              class="w-[288px]"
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
