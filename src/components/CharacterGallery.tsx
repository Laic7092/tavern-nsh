import { Scroll, View } from "nsh";
import { CharacterAvatar } from "./CharacterAvatar";
import { characters as charactersSignal, selected, startChatWith } from "../store";
import type { CharacterItem } from "../types";

/**
 * 角色卡画廊：原生 Scroll 单行横向排列，每项仅一张封面头像。
 */
export function CharacterGallery(props: {
  characters?: CharacterItem[];
  onSelect?: (character: CharacterItem) => void;
  testID?: string;
  size?: number;
  class?: string;
}) {
  const items = () => props.characters ?? charactersSignal();
  const size = props.size ?? 72;
  const select = (character: CharacterItem) => {
    if (props.onSelect) {
      props.onSelect(character);
      return;
    }
    void startChatWith(character);
  };

  return (
    <Scroll
      testID={props.testID ?? "character-gallery"}
      horizontal
      scrollbar={false}
      bounces={false}
      keyboardShouldPersistTaps="handled"
      class={props.class ?? "w-full"}
      contentClass="flex-row items-center gap-2 p-1"
    >
      <Each of={items()} key={(character) => character.avatar}>
        {(character) => (
          <View
            testID={`character-gallery-card-${character().name}`}
            role="button"
            accessibilityLabel={`角色卡 ${character().name}`}
            accessibilityState={{
              selected: selected()?.avatar === character().avatar,
            }}
            onPress={() => select(character())}
            class={`shrink-0 overflow-hidden rounded-card border p-0.5 active:opacity-80 ${
              selected()?.avatar === character().avatar
                ? "border-primary bg-primary-soft"
                : "border-transparent bg-fill-tertiary opacity-75"
            }`}
          >
            <CharacterAvatar
              character={character()}
              size={size}
              class="rounded-none"
            />
          </View>
        )}
      </Each>
    </Scroll>
  );
}
