import { computed, resource, Scroll, Text, View } from "nsh";
import { Tavern } from "tavern-nsh-native";
import { CharacterAvatar } from "./CharacterAvatar";
import {
  allChats,
  characterId,
  chatBindingsRevision,
  config,
  currentChat,
  loadWorldBooks,
  sending,
  worldBooks,
} from "../store";
import type { CharacterChatEntry } from "../store";
import type { ChatBindingsView } from "../types";
import { chatDisplayName } from "../pages/chatText";

function SessionGalleryCard(props: {
  entry: CharacterChatEntry;
  active: boolean;
  onSelect?: (entry: CharacterChatEntry) => void;
}) {
  const key = () =>
    [
      characterId(props.entry.character),
      props.entry.chat.file_name,
      chatBindingsRevision(),
      config().active_prompt_preset_id ?? "",
      config().prompt_preset?.name ?? "",
      config().active_persona_id ?? "",
      config().active_world_books.join(","),
    ].join("\u0000");
  const bindings = resource<string, ChatBindingsView | null>(
    key,
    async (source) => {
      const [character, file] = source.split("\u0000");
      try {
        const raw = await Tavern.getChatBindings(character, file);
        return JSON.parse(raw) as ChatBindingsView;
      } catch {
        return null;
      }
    },
  );

  const title = () => chatDisplayName(props.entry.chat.file_name);
  const presetName = () => {
    const view = bindings();
    return (
      view?.effective_prompt_preset_name ??
      config().prompt_preset?.name ??
      "内置默认分层"
    );
  };
  const personaName = () => {
    const view = bindings();
    return view?.effective_persona_name ?? config().user_name ?? "未设置";
  };
  const worldNames = computed(() => {
    const view = bindings();
    if (!view) return "读取中…";
    const books = worldBooks();
    const names = view.active_world_books.map(
      (id) => books.find((book) => book.file_id === id)?.name ?? id,
    );
    if (names.length === 0) {
      return view.chat_lore ? view.chat_lore : "无";
    }
    const extra = view.chat_lore && !names.includes(view.chat_lore)
      ? [view.chat_lore]
      : [];
    const all = [...names, ...extra];
    if (all.length <= 2) return all.join("、");
    return `${all.slice(0, 2).join("、")} 等 ${all.length} 本`;
  });

  return (
    <View
      testID={`session-gallery-card-${props.entry.chat.file_name}`}
      role="button"
      disabled={sending()}
      accessibilityLabel={`${props.entry.character.name} · ${title()}`}
      accessibilityState={{ selected: props.active }}
      onPress={() => props.onSelect?.(props.entry)}
      class={`w-64 shrink-0 flex-row items-start gap-2.5 rounded-2xl border bg-card p-2.5 active:opacity-80 disabled:opacity-50 ${
        props.active ? "border-primary" : "border-border"
      }`}
    >
      <CharacterAvatar
        character={props.entry.character}
        size={48}
        class="rounded-xl"
      />
      <View class="flex-1 gap-0.5">
        <Text
          testID={`session-gallery-title-${props.entry.chat.file_name}`}
          class="text-sm font-semibold text-card-foreground"
          style={{ numberOfLines: 1 }}
        >
          {title()}
        </Text>
        <Text
          testID={`session-gallery-context-${props.entry.chat.file_name}`}
          class="text-[11px] text-muted-foreground"
          style={{ numberOfLines: 1 }}
        >
          预设：{presetName()}
        </Text>
        <Text
          testID={`session-gallery-world-${props.entry.chat.file_name}`}
          class="text-[11px] text-muted-foreground"
          style={{ numberOfLines: 1 }}
        >
          世界书：{worldNames()}
        </Text>
        <Text
          testID={`session-gallery-persona-${props.entry.chat.file_name}`}
          class="text-[11px] text-muted-foreground"
          style={{ numberOfLines: 1 }}
        >
          人设：{personaName()}
        </Text>
      </View>
    </View>
  );
}

/**
 * 首页会话卡画廊：每张卡展示角色封面、会话名与该会话的上下文配置摘要。
 */
export function SessionGallery(props: {
  entries?: CharacterChatEntry[];
  onSelect?: (entry: CharacterChatEntry) => void;
  testID?: string;
  class?: string;
}) {
  void loadWorldBooks();
  const items = () => {
    const source = props.entries ?? allChats();
    return [...source].sort(
      (left, right) =>
        (right.chat.last_message_date ?? 0) -
        (left.chat.last_message_date ?? 0),
    );
  };
  const isActive = (entry: CharacterChatEntry) =>
    currentChat()?.file_name === entry.chat.file_name;

  return (
    <Scroll
      testID={props.testID ?? "session-gallery"}
      horizontal
      scrollbar={false}
      bounces={false}
      keyboardShouldPersistTaps="handled"
      class={props.class ?? "w-full"}
      contentClass="flex-row items-stretch gap-2 p-1"
    >
      <Each
        of={items()}
        key={(entry) => `${entry.character.avatar}:${entry.chat.file_name}`}
      >
        {(entry) => (
          <SessionGalleryCard
            entry={entry()}
            active={isActive(entry())}
            onSelect={props.onSelect}
          />
        )}
      </Each>
    </Scroll>
  );
}
