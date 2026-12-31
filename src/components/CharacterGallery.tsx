import { List } from "nsh";
import { Button } from "nsh/base";
import { CharacterAvatar } from "./CharacterAvatar";
import { characters as charactersSignal, selected, startChatWith } from "../store";
import type { CharacterItem } from "../types";
import { continuous } from "../styles";

/**
 * 角色卡画廊：原生横向 List，每项仅一张封面头像。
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
    <List
      testID={props.testID ?? "character-gallery"}
      horizontal
      scrollbar={false}
      class={props.class ?? "w-full"}
      style={{ height: size + 16 }}
      estimatedItemSize={size + 8}
      each={items()}
      keyExtractor={(character) => character.avatar}
      contentClass="flex-row items-center gap-2 p-1"
    >
      {(character) => (
        <Button
          testID={`character-gallery-card-${character().name}`}
          accessibilityLabel={`角色卡 ${character().name}`}
          selected={selected()?.avatar === character().avatar}
          onPress={() => select(character())}
          class={`shrink-0 overflow-hidden rounded-card border p-0.5 active:opacity-80 ${
            selected()?.avatar === character().avatar
              ? "border-primary bg-primary-soft"
              : "border-transparent bg-fill-tertiary opacity-75"
          }`}
          style={continuous}
        >
          <CharacterAvatar
            character={character()}
            size={size}
            class="rounded-none"
          />
        </Button>
      )}
    </List>
  );
}
