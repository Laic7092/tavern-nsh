import { signal } from "nsh";
import { Tavern } from "tavern-nsh-native";
import { fileStem } from "./fileFormats";
import { messageOf } from "./errors";
import type {
  CharacterItem,
  CharacterSpriteAsset,
  CharacterSpriteLibrary,
  ChatMessage,
} from "./types";


export function spriteCharacterId(character: CharacterItem): string {
  return fileStem(character.avatar);
}

export function emptySpriteLibrary(character = ""): CharacterSpriteLibrary {
  return { character, default: null, emotions: {} };
}

export const characterSprites = signal<CharacterSpriteLibrary>(emptySpriteLibrary());
export const spritesBusy = signal(false);
export const spritesError = signal("");
export const spritesNotice = signal("");

export async function loadCharacterSprites(
  character: CharacterItem,
): Promise<CharacterSpriteLibrary> {
  const id = spriteCharacterId(character);
  try {
    spritesError.set("");
    const raw = await Tavern.getCharacterSprites(id);
    const parsed = JSON.parse(raw) as CharacterSpriteLibrary;
    const normalized: CharacterSpriteLibrary = {
      character: parsed.character ?? id,
      default: parsed.default ?? null,
      emotions: parsed.emotions ?? {},
    };
    characterSprites.set(normalized);
    return normalized;
  } catch (error) {
    spritesError.set(`读取角色立绘失败：${messageOf(error)}`);
    return characterSprites();
  }
}

export async function ensureCharacterSprites(
  character: CharacterItem,
): Promise<CharacterSpriteLibrary> {
  const id = spriteCharacterId(character);
  if (characterSprites().character === id) return characterSprites();
  return loadCharacterSprites(character);
}

export async function importCharacterSprite(
  character: CharacterItem,
  emotion: string,
  file: { name: string; bytes: Uint8Array },
): Promise<CharacterSpriteLibrary | null> {
  const label = emotion.trim();
  if (!label) {
    spritesError.set("请先填写情绪标签");
    return null;
  }
  if (spritesBusy()) return null;
  try {
    spritesBusy.set(true);
    spritesError.set("");
    spritesNotice.set("");
    const raw = await Tavern.importCharacterSprite(
      spriteCharacterId(character),
      label,
      file.name,
      file.bytes,
    );
    const parsed = JSON.parse(raw) as CharacterSpriteLibrary;
    characterSprites.set(parsed);
    return parsed;
  } catch (error) {
    spritesError.set(`保存表情立绘失败：${messageOf(error)}`);
    return null;
  } finally {
    spritesBusy.set(false);
  }
}

export async function removeCharacterSprite(
  character: CharacterItem,
  emotion: string,
): Promise<CharacterSpriteLibrary | null> {
  if (spritesBusy()) return null;
  try {
    spritesBusy.set(true);
    spritesError.set("");
    spritesNotice.set("");
    const raw = await Tavern.removeCharacterSprite(
      spriteCharacterId(character),
      emotion,
    );
    const parsed = JSON.parse(raw) as CharacterSpriteLibrary;
    characterSprites.set(parsed);
    return parsed;
  } catch (error) {
    spritesError.set(`移除表情立绘失败：${messageOf(error)}`);
    return null;
  } finally {
    spritesBusy.set(false);
  }
}

function spriteByName(
  library: CharacterSpriteLibrary,
  raw: string,
): CharacterSpriteAsset | null {
  const key = raw.trim().toLowerCase();
  if (!key) return null;
  if (key === "default") return library.default ?? null;
  return library.emotions[key] ?? null;
}

export function emotionForMessage(
  message: ChatMessage,
  library: CharacterSpriteLibrary,
): CharacterSpriteAsset | null {
  const explicit = message.extra?.emotion;
  if (typeof explicit === "string" && explicit.trim() !== "") {
    const direct = spriteByName(library, explicit);
    if (direct) return direct;
  }
  const text = message.mes ?? "";
  const marker = /\{\{\s*emotion\s*:\s*([^}]+)\}\}/gi;
  for (const match of text.matchAll(marker)) {
    const found = spriteByName(library, match[1] ?? "");
    if (found) return found;
  }
  const bracket = /\[([^\][\r\n]{1,40})\]/g;
  for (const match of text.matchAll(bracket)) {
    const found = spriteByName(library, match[1] ?? "");
    if (found) return found;
  }
  // Automatic local fallback: keyword-based emotion detection.
  const detected = Tavern.detectMessageEmotion(text);
  if (detected) {
    const found = spriteByName(library, detected);
    if (found) return found;
  }
  return null;
}

export function spriteForMessage(
  message: ChatMessage,
  library: CharacterSpriteLibrary,
): CharacterSpriteAsset | null {
  if (library.character === "") return null;
  const asset = emotionForMessage(message, library);
  if (!asset || !asset.data_url) return null;
  return asset;
}


const STANDARD_EMOTION_LABELS = new Set([
  "default",
  "happy",
  "calm",
  "sad",
  "angry",
  "fear",
  "surprised",
  "shy",
  "thinking",
]);

/** Remove emotion control markers from display text while keeping asset lookup. */
export function stripEmotionMarkers(
  text: string,
  library: CharacterSpriteLibrary = characterSprites(),
): string {
  if (!text) return text;
  let result = text.replace(/\{\{\s*emotion\s*:\s*[^}]+\}\}/gi, "");
  const labels = new Set<string>(STANDARD_EMOTION_LABELS);
  for (const key of Object.keys(library.emotions ?? {})) {
    labels.add(key.trim().toLowerCase());
  }
  if (library.default) labels.add("default");
  result = result.replace(/\[([^\[\]\r\n]{1,40})\]/g, (match, label: string) =>
    labels.has(label.trim().toLowerCase()) ? "" : match,
  );
  return result.replace(/[ \t]+\n/g, "\n").trim();
}
