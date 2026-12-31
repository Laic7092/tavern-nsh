import { computed, resource, Text, View } from "nsh";
import { Avatar } from "nsh/base";
import {
  characterId,
  characters,
  groupForCharacter,
} from "../store";
import { avatarRevision, loadAvatar } from "../avatarCache";
import { avatarShapeClass } from "../preferences";
import type { CharacterItem } from "../types";
import { continuous } from "../styles";

function AvatarStill(props: {
  id: string;
  name: string;
  size: number;
  shape: string;
  fallback: string;
  overrideSrc?: string | null;
  imageClass?: string;
  testID?: string;
  accessibilityLabel?: string;
}) {
  const source = resource<string, string>(
    () => {
      avatarRevision();
      return props.id;
    },
    (id) => loadAvatar(id),
  );
  const src = computed(() => {
    if (props.overrideSrc && props.overrideSrc.trim() !== "") {
      return props.overrideSrc;
    }
    return source() ?? null;
  });
  return (
    <Avatar
      testID={props.testID}
      src={src()}
      name={props.name}
      accessibilityLabel={props.accessibilityLabel}
      class={`shrink-0 overflow-hidden ${props.shape}`}
      style={{ ...continuous, width: props.size, height: props.size }}
      imageClass={props.imageClass ?? "h-full w-full"}
      fallbackClass={props.fallback}
    />
  );
}

type Pct = "0%" | "50%" | "100%";

interface GroupTile {
  id: string;
  name: string;
  left: Pct;
  top: Pct;
  width: Pct;
  height: Pct;
}

function groupTiles(character: CharacterItem): GroupTile[] {
  const group = groupForCharacter(character);
  if (!group) return [];
  const all = characters();
  const members = group.members.map((member) => {
    const found = all.find((item) => characterId(item) === member.character);
    return {
      id: member.character,
      name: found?.name ?? (member.name || member.character),
    };
  });
  const tiles = members.slice(0, 4);
  const n = tiles.length;
  if (n === 0) return [];
  if (n === 1) {
    return tiles.map((tile): GroupTile => ({
      ...tile,
      left: "0%",
      top: "0%",
      width: "100%",
      height: "100%",
    }));
  }
  if (n === 2) {
    return tiles.map((tile, index): GroupTile => ({
      ...tile,
      left: index === 0 ? "0%" : "50%",
      top: "0%",
      width: "50%",
      height: "100%",
    }));
  }
  if (n === 3) {
    return tiles.map((tile, index): GroupTile => ({
      ...tile,
      left: index === 0 ? "0%" : "50%",
      top: index === 2 ? "50%" : "0%",
      width: "50%",
      height: index === 0 ? "100%" : "50%",
    }));
  }
  return tiles.map((tile, index): GroupTile => ({
    ...tile,
    left: index % 2 === 0 ? "0%" : "50%",
    top: index < 2 ? "0%" : "50%",
    width: "50%",
    height: "50%",
  }));
}

export function CharacterAvatar(props: {
  character: CharacterItem;
  size?: number;
  class?: string;
  fallbackClass?: string;
  overrideSrc?: string | null;
  testID?: string;
  accessibilityLabel?: string;
}) {
  const size = props.size ?? 40;
  const shape = props.class ?? avatarShapeClass();
  const fallback =
    props.fallbackClass ??
    "bg-secondary text-secondary-foreground text-subhead font-semibold";
  const isComposite =
    !!props.character.group_id &&
    !(props.overrideSrc && props.overrideSrc.trim() !== "");
  const tiles = computed(() =>
    isComposite ? groupTiles(props.character) : [],
  );
  if (isComposite) {
    return (
      <View
        testID={props.testID}
        accessibilityLabel={props.accessibilityLabel ?? props.character.name}
        class={`shrink-0 overflow-hidden ${shape} bg-secondary`}
        style={{ ...continuous, width: size, height: size }}
      >
        {tiles().length === 0 ? (
          <View
            class={`h-full w-full items-center justify-center ${fallback}`}
          >
            <Text class="text-footnote font-semibold">
              {props.character.name.slice(0, 1)}
            </Text>
          </View>
        ) : (
          <View class="relative h-full w-full">
            <Each of={tiles()} key={(tile) => tile.id}>
              {(tile) => (
                <View
                  class="absolute overflow-hidden"
                  style={{
                    left: tile().left,
                    top: tile().top,
                    width: tile().width,
                    height: tile().height,
                  }}
                >
                  <AvatarStill
                    id={tile().id}
                    name={tile().name}
                    size={size}
                    shape="rounded-none"
                    fallback={fallback}
                    imageClass="h-full w-full object-cover"
                  />
                </View>
              )}
            </Each>
          </View>
        )}
      </View>
    );
  }
  return (
    <AvatarStill
      id={props.character.group_id ? "" : characterId(props.character)}
      name={props.character.name}
      size={size}
      shape={shape}
      fallback={fallback}
      overrideSrc={props.overrideSrc}
      testID={props.testID}
      accessibilityLabel={props.accessibilityLabel}
    />
  );
}
