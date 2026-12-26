import { resource } from "nsh";
import { Avatar } from "nsh/base";
import { Tavern } from "tavern-nsh-native";
import { characterId } from "../store";
import type { CharacterItem } from "../types";

const avatarCache = new Map<string, Promise<string>>();

function loadAvatar(id: string): Promise<string> {
  const cached = avatarCache.get(id);
  if (cached) return cached;
  const pending = Tavern.characterAvatar(id).catch(() => "");
  avatarCache.set(id, pending);
  return pending;
}

export function CharacterAvatar(props: {
  character: CharacterItem;
  size?: number;
  class?: string;
  fallbackClass?: string;
}) {
  const size = props.size ?? 40;
  const shape = props.class ?? "rounded-full";
  const fallback =
    props.fallbackClass ??
    "bg-secondary text-secondary-foreground text-sm font-semibold";
  if (props.character.group_id) {
    return (
      <Avatar
        src={null}
        name={props.character.name}
        class={`shrink-0 overflow-hidden ${shape}`}
        style={{ width: size, height: size }}
        imageClass="h-full w-full"
        fallbackClass={fallback}
      />
    );
  }
  const source = resource(
    () => characterId(props.character),
    (id) => loadAvatar(id),
  );
  return (
    <Avatar
      src={source() || null}
      name={props.character.name}
      class={`shrink-0 overflow-hidden ${shape}`}
      style={{ width: size, height: size }}
      imageClass="h-full w-full"
      fallbackClass={fallback}
    />
  );
}
