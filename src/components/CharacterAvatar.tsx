import { computed, resource } from "nsh";
import { Avatar } from "nsh/base";
import { characterId } from "../store";
import { avatarRevision, loadAvatar } from "../avatarCache";
import { avatarShapeClass } from "../preferences";
import type { CharacterItem } from "../types";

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
    "bg-secondary text-secondary-foreground text-sm font-semibold";
  const source = resource<string, string>(
    () => {
      avatarRevision();
      if (props.character.group_id) return undefined;
      return characterId(props.character);
    },
    (id) => loadAvatar(id),
  );
  const src = computed(() => {
    if (props.character.group_id) return null;
    if (props.overrideSrc && props.overrideSrc.trim() !== "") {
      return props.overrideSrc;
    }
    return source() ?? null;
  });
  return (
    <Avatar
      testID={props.testID}
      src={src()}
      name={props.character.name}
      accessibilityLabel={props.accessibilityLabel}
      class={`shrink-0 overflow-hidden ${shape}`}
      style={{ width: size, height: size }}
      imageClass="h-full w-full"
      fallbackClass={fallback}
    />
  );
}
