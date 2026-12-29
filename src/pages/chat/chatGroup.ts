import { currentChat, characters, groupForCharacter, selected } from "../../store";
import { characterId } from "../../store";
import type { CharacterItem, ChatMessage } from "../../types";

export function groupSpeakerCharacter(message: ChatMessage): CharacterItem | null {
  const group = groupForCharacter(selected());
  if (!group) return null;
  const speakerId = message.extra?.tavern_nsh_speaker;
  const member =
    group.members.find(
      (item) =>
        (typeof speakerId === "string" && item.character === speakerId) ||
        item.name === message.name ||
        item.character === message.name,
    ) ??
    group.members.find((item) => item.name === message.name);
  return (
    characters().find(
      (character) =>
        (member && characterId(character) === member.character) ||
        character.name === message.name,
    ) ?? null
  );
}

export function groupActiveSpeakerCharacter(): CharacterItem | null {
  const group = groupForCharacter(selected());
  if (!group) return null;
  const id = currentChat()?.group_speaker ?? group.active_speaker ?? "";
  const member = group.members.find((item) => item.character === id);
  return (
    characters().find((character) => characterId(character) === member?.character) ??
    null
  );
}

export function groupActiveSpeakerName(): string {
  const group = groupForCharacter(selected());
  if (!group) return "";
  const id = currentChat()?.group_speaker ?? group.active_speaker ?? "";
  const member = group.members.find((item) => item.character === id);
  return member?.name || member?.character || "";
}
