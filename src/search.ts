import { signal } from "nsh";
import { Tavern } from "tavern-nsh-native";
import { selectedQuickReplySet } from "./quickReplies";
import {
  characterId,
  characters,
  librarySection,
  loadWorldBooks,
  messageOf,
  openChat,
  selectCharacter,
  showPage,
  showCharacterDetail,
} from "./store";
import { searchOpen } from "./uiState";

export type SearchKind = "character" | "chat" | "world" | "quickreply";

export interface SearchResult {
  id: string;
  kind: SearchKind;
  title: string;
  subtitle: string;
  snippet: string;
  avatar?: string;
  character?: string;
  file?: string;
  message_index?: number;
  book?: string;
  entry_id?: string;
  set_name?: string;
  qr_id?: string;
}

export const searchQuery = signal("");
export const searchResults = signal<SearchResult[]>([]);
export const searchKindFilter = signal<"all" | SearchKind>("all");
export const searchLoading = signal(false);
export const searchRan = signal(false);
export const searchError = signal("");

export async function runGlobalSearch() {
  const query = searchQuery().trim();
  if (!query) {
    searchResults.set([]);
    searchRan.set(false);
    searchError.set("");
    return;
  }
  if (searchLoading()) return;
  try {
    searchLoading.set(true);
    searchError.set("");
    const raw = await Tavern.globalSearch(query);
    searchResults.set(JSON.parse(raw) as SearchResult[]);
    searchRan.set(true);
  } catch (error) {
    searchError.set(`搜索失败：${messageOf(error)}`);
  } finally {
    searchLoading.set(false);
  }
}

export async function openSearchResult(result: SearchResult) {
  try {
    searchError.set("");
    if (result.kind === "character") {
      const item = characters().find(
        (character) =>
          character.avatar === result.avatar || character.name === result.title,
      );
      if (!item) {
        searchError.set("找不到对应角色");
        return;
      }
      librarySection.set("characters");
      showPage("library");
      await showCharacterDetail(item);
      searchOpen.set(false);
      return;
    }
    if (result.kind === "chat") {
      const item = characters().find(
        (character) =>
          characterId(character) === result.character ||
          character.name === result.character,
      );
      if (!item || !result.file) {
        searchError.set("找不到对应角色或聊天");
        return;
      }
      await selectCharacter(item);
      showPage("chat");
      await openChat({
        file_name: result.file,
        chat_items: 0,
        last_message: "",
        last_message_date: 0,
      });
      searchOpen.set(false);
      return;
    }
    if (result.kind === "world") {
      if (!result.book) {
        searchError.set("找不到对应世界书");
        return;
      }
      librarySection.set("worldinfo");
      showPage("library");
      await loadWorldBooks(result.book);
      searchOpen.set(false);
      return;
    }
    if (result.set_name) selectedQuickReplySet.set(result.set_name);
    librarySection.set("quickreplies");
    showPage("library");
    searchOpen.set(false);
  } catch (error) {
    searchError.set(`打开结果失败：${messageOf(error)}`);
  }
}
