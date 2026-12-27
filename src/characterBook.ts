import { signal } from "nsh";
import { Tavern } from "tavern-nsh-native";
import {
  characterDetail,
  characters,
  characterId,
  messageOf,
  selected,
} from "./store";
import type { CharacterItem } from "./types";
import type { HeaderAction } from "./headerActions";

export interface CharacterBookEntry {
  id: string;
  comment: string;
  keys: string[];
  secondaryKeys: string[];
  content: string;
  enabled: boolean;
  constant: boolean;
  selective: boolean;
  order: number;
  position: number;
  depth: number;
  probability: number;
  raw: Record<string, unknown>;
}

export interface CharacterBookDraft {
  name: string;
  description: string;
  scanDepth: number | null;
  tokenBudget: number | null;
  recursiveScanning: boolean;
  entries: CharacterBookEntry[];
  raw: Record<string, unknown>;
}

interface CharacterBookView {
  book: unknown | null;
  world: string;
}

export const bookEditorOpen = signal(false);
export const bookCharacter = signal<CharacterItem | null>(null);
export const bookWorld = signal("");
export const bookDraft = signal<CharacterBookDraft | null>(null);
export const bookLoading = signal(false);
export const bookSaving = signal(false);
export const bookError = signal("");
export const bookNotice = signal("");

async function parseCharacterBook(
  book: unknown,
  characterName: string,
): Promise<CharacterBookDraft> {
  return JSON.parse(
    await Tavern.parseCharacterBook(JSON.stringify(book), characterName),
  ) as CharacterBookDraft;
}

export async function nextBookEntryId(
  entries: CharacterBookEntry[],
): Promise<string> {
  return Tavern.nextCharacterBookEntryId(JSON.stringify(entries));
}

export async function openCharacterBook(character: CharacterItem) {
  bookCharacter.set(character);
  bookWorld.set("");
  bookDraft.set(null);
  bookError.set("");
  bookNotice.set("");
  bookEditorOpen.set(true);
  bookLoading.set(true);
  try {
    const raw = await Tavern.getCharacterBook(characterId(character));
    const view = JSON.parse(raw) as CharacterBookView;
    bookWorld.set(view.world ?? "");
    bookDraft.set(await parseCharacterBook(view.book, character.name));
  } catch (error) {
    bookError.set(`读取角色世界书失败：${messageOf(error)}`);
  } finally {
    bookLoading.set(false);
  }
}

export function closeCharacterBook() {
  bookEditorOpen.set(false);
  bookError.set("");
  bookNotice.set("");
}

export async function saveCharacterBook(): Promise<boolean> {
  const character = bookCharacter();
  const draft = bookDraft();
  if (!character || !draft || bookSaving()) return false;
  try {
    bookSaving.set(true);
    bookError.set("");
    bookNotice.set("");
    const serialized = await Tavern.serializeCharacterBook(
      JSON.stringify(draft),
    );
    const raw = await Tavern.saveCharacterBook(
      characterId(character),
      serialized,
    );
    const updated = JSON.parse(raw) as CharacterItem;
    characters.update((list) =>
      list.map((item) =>
        item.avatar === updated.avatar ? { ...item, ...updated } : item,
      ),
    );
    if (selected()?.avatar === updated.avatar) {
      selected.set({ ...selected()!, ...updated });
    }
    if (characterDetail()?.avatar === updated.avatar) {
      characterDetail.set({ ...characterDetail()!, ...updated });
    }
    bookCharacter.set({ ...character, ...updated });
    bookDraft.set(await parseCharacterBook(serialized, updated.name));
    const world = bookWorld();
    bookNotice.set(
      world
        ? `角色世界书已保存，并同步世界书：${world}`
        : "角色世界书已保存",
    );
    return true;
  } catch (error) {
    bookError.set(`保存角色世界书失败：${messageOf(error)}`);
    return false;
  } finally {
    bookSaving.set(false);
  }
}

/** The page action shared by the book editor button and the iOS native header. */
export function characterBookSaveAction(): HeaderAction {
  return {
    key: "save-character-book",
    testID: "save-character-book",
    label: bookSaving() ? "保存中…" : "保存世界书",
    icon: "save",
    disabled: bookSaving() || !bookDraft(),
    onPress: () => void saveCharacterBook(),
  };
}
