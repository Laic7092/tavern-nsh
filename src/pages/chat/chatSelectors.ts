import { computed, effect } from "nsh";
import { Tavern } from "tavern-nsh-native";
import {
  activeBuiltinAssistantMode,
  allChats,
  chatSearchResults,
  chatTargets,
  chats,
  currentChat,
  generationAction,
  generationTargetIndex,
  isGroupCharacter,
  liveRowsForCurrentChat,
  selected,
  sending,
} from "../../store";
import {
  createPlaceholderMessageRow,
  syncTranscript,
  transcriptSignal,
} from "../../chatTranscript";
import { config } from "../../store";
import { quickReplySets } from "../../quickReplies";
import { renderMacros } from "../../macros";
import type { CharacterItem, ChatItem, ChatMessage } from "../../types";
import { isCompact } from "../../adaptation";
import { characterSprites, stripEmotionMarkers } from "../../sprites";
import {
  buildChatLookup,
  buildChatRowsFor as buildChatRows,
  buildChatTree,
  chatPathLabel,
  chatRowKey,
  isBlockEntry,
  type ChatLookup,
  type ChatRow,
  type FilteredChatEntry,
  type MessageRowData,
  type MessageTextRowData,
  type SidebarListRow,
} from "./chatModel";
import { groupActiveSpeakerName } from "./chatGroup";

export interface ChatSelectorsDeps {
  chatQuery: () => string;
  showHiddenMessages: () => boolean;
  expandedChats: () => string[];
  collapsedChats: () => { file: string; nodes: string[] };
  collapsedCharacter: () => string;
}

export function createChatSelectors(deps: ChatSelectorsDeps) {
  const selectedCharacterName = computed(() => selected()?.name ?? "");
  const configuredUserName = computed(() => config().user_name ?? "");
  const displayRegexJson = computed(() => {
    const scripts = config().prompt_preset?.regex_scripts ?? [];
    return scripts.length > 0 ? JSON.stringify(scripts) : "";
  });
  const displaySpriteKey = computed(() => {
    const library = characterSprites();
    return `${library.character}:${library.default?.name ?? ""}:${Object.keys(
      library.emotions ?? {},
    ).join(",")}`;
  });
  const displayContextKey = computed(
    () =>
      `${selectedCharacterName()}\u0000${configuredUserName()}\u0000${displayRegexJson()}\u0000${displaySpriteKey()}`,
  );
  const displayTextCache = new Map<string, Map<string, string>>();
  let displayTextCacheContext = "";
  let displayTextCacheCount = 0;

  const filteredChats = computed(() => {
    const query = deps.chatQuery().trim();
    if (!query) {
      return [] as {
        character: CharacterItem;
        chat: ChatItem;
        path: string;
        current: boolean;
      }[];
    }
    const selectedCharacter = selected();
    const currentFile = currentChat()?.file_name ?? "";
    const entries = allChats();
    const listsByAvatar = new Map<string, ChatItem[]>();
    for (const entry of entries) {
      const bucket = listsByAvatar.get(entry.character.avatar);
      if (bucket) bucket.push(entry.chat);
      else listsByAvatar.set(entry.character.avatar, [entry.chat]);
    }
    const lookups = new Map<string, ChatLookup>();
    return chatSearchResults().map((entry) => {
      const avatar = entry.character.avatar;
      let lookup = lookups.get(avatar);
      if (!lookup) {
        lookup = buildChatLookup(listsByAvatar.get(avatar) ?? []);
        lookups.set(avatar, lookup);
      }
      return {
        character: entry.character,
        chat: entry.chat,
        path: chatPathLabel(entry.chat.file_name, lookup),
        current:
          selectedCharacter?.avatar === avatar &&
          currentFile === entry.chat.file_name,
      };
    });
  });

  const chatTree = computed(() => buildChatTree(chats()));

  const currentChatPath = computed(() => {
    const current = currentChat();
    if (!current) return [] as ChatItem[];
    const { byFile, byId } = chatTree();
    const chain: ChatItem[] = [];
    const seen = new Set<string>();
    let cursor = byFile.get(current.file_name);
    while (cursor && !seen.has(cursor.file_name)) {
      seen.add(cursor.file_name);
      chain.push(cursor);
      cursor = cursor.parent_id ? byId.get(cursor.parent_id) : undefined;
    }
    chain.reverse();
    return chain;
  });

  const currentAncestorFiles = computed(() => {
    const path = currentChatPath();
    const ancestors = new Set<string>();
    for (let index = 0; index < path.length - 1; index += 1) {
      ancestors.add(path[index].file_name);
    }
    return ancestors;
  });

  const visibleChatCount = computed(() => allChats().length);

  const characterChatCounts = computed(() => {
    const counts = new Map<string, number>();
    for (const entry of allChats()) {
      counts.set(
        entry.character.avatar,
        (counts.get(entry.character.avatar) ?? 0) + 1,
      );
    }
    return counts;
  });

  function buildChatRowsFor(
    character: CharacterItem,
    list: ChatItem[],
    forceExpanded = false,
  ): ChatRow[] {
    if (list.length === 0) return [];
    const currentFile = currentChat()?.file_name ?? "";
    const currentKey = currentFile ? chatRowKey(character, currentFile) : "";
    const expanded = new Set(deps.expandedChats());
    const collapsedState = deps.collapsedChats();
    const collapsed = new Set(
      collapsedState.file === currentKey ? collapsedState.nodes : [],
    );
    return buildChatRows(character, list, {
      currentFile,
      expanded,
      collapsed,
      ancestors: currentAncestorFiles(),
      forceExpanded,
    });
  }

  const chatRows = computed<ChatRow[]>(() => {
    const character = selected();
    if (!character) return [];
    const list = allChats()
      .filter((entry) => entry.character.avatar === character.avatar)
      .map((entry) => entry.chat);
    return buildChatRowsFor(character, list);
  });

  const currentChildCount = computed(() => {
    const current = currentChat();
    if (!current) return 0;
    return (chatTree().children.get(current.file_name) ?? []).length;
  });

  const sidebarRows = computed<SidebarListRow[]>(() => {
    const targets = chatTargets();
    const rows: SidebarListRow[] = [];
    for (const character of targets) {
      const list = allChats()
        .filter((entry) => entry.character.avatar === character.avatar)
        .map((entry) => entry.chat);
      if (list.length === 0) {
        rows.push({ kind: "empty", key: `e:${character.avatar}`, character });
        continue;
      }
      const allRows = buildChatRowsFor(character, list, isCompact());
      allRows.forEach((row, index) => {
        rows.push({
          kind: "session",
          key: `s:${character.avatar}:${row.chat.file_name}`,
          row,
          first: index === 0,
          groupName: character.name,
        });
      });
    }
    return rows;
  });

  effect(() => {
    const character = selected();
    const chat = currentChat();
    const key =
      character && chat ? `${character.avatar}:${chat.file_name}` : "";
    const live =
      character && chat
        ? liveRowsForCurrentChat(character, chat.file_name)
        : [];
    syncTranscript(key, chat?.messages ?? [], live);
  });

  const messageRows = computed<MessageRowData[]>(() => {
    const messages = currentChat()?.messages ?? [];
    const showHidden = deps.showHiddenMessages();
    const action = generationAction();
    const targetIndex = generationTargetIndex();
    const rows = transcriptSignal();
    const visible = showHidden
      ? rows
      : rows.filter(
          (row) =>
            row.kind !== "message" ||
            row.message.visibility === "visible",
        );
    const streamingAppend =
      sending() &&
      (action === "send" || action === "nudge") &&
      targetIndex >= 0 &&
      targetIndex === messages.length &&
      !visible.some((row) => row.index === targetIndex);
    if (!streamingAppend) return visible;
    const groupName = isGroupCharacter(selected())
      ? groupActiveSpeakerName()
      : "";
    const placeholder = createPlaceholderMessageRow(
      targetIndex,
      groupName || selected()?.name || "",
    );
    return [...visible, placeholder];
  });

  const quickItems = computed(() => {
    const list: { id: string; label: string; message: string }[] = [];
    const assistant = activeBuiltinAssistantMode();
    if (assistant) {
      for (const item of assistant.quickReplies) {
        list.push({
          id: `${assistant.key}-quick-${item.id}`,
          label: item.label,
          message: item.message,
        });
      }
    }
    for (const set of quickReplySets()) {
      for (const item of set.items) {
        if (!item.enabled || !item.message.trim()) continue;
        list.push({
          id: `${set.name}-${item.id}`,
          label: item.label.trim() || item.message.trim().slice(0, 16),
          message: item.message,
        });
      }
    }
    return list;
  });

  const recentChat = computed(() => {
    const entries = allChats();
    let latest: (typeof entries)[number] | null = null;
    let latestDate = Number.NEGATIVE_INFINITY;
    for (const entry of entries) {
      const date = entry.chat.last_message_date ?? 0;
      if (latest === null || date > latestDate) {
        latest = entry;
        latestDate = date;
      }
    }
    return latest;
  });

  const nonVisibleMessageCount = computed(
    () =>
      (currentChat()?.messages ?? []).filter(
        (message) =>
          !isBlockEntry(message) && message.visibility !== "visible",
      ).length,
  );

  function isStreamingTarget(index: number): boolean {
    if (!sending() || generationTargetIndex() !== index) return false;
    const action = generationAction();
    return (
      action === "continue" ||
      action === "regenerate" ||
      action === "send" ||
      action === "nudge"
    );
  }

  function streamingTargetVisible(): boolean {
    if (!sending()) return false;
    const action = generationAction();
    if (
      action !== "continue" &&
      action !== "regenerate" &&
      action !== "send" &&
      action !== "nudge"
    ) {
      return false;
    }
    const index = generationTargetIndex();
    if (index < 0) return false;
    return messageRows().some((row) => row.index === index);
  }

  function showStreamingBubble(): boolean {
    return (
      sending() &&
      generationAction() !== "impersonate" &&
      !streamingTargetVisible()
    );
  }

  function applyDisplayRegex(
    text: string,
    placement: number,
    depth: number,
  ): string {
    const scriptsJson = displayRegexJson();
    if (!scriptsJson) return text;
    try {
      return Tavern.applyRegexDisplay(scriptsJson, text, placement, depth);
    } catch {
      return text;
    }
  }

  function displayText(
    text: string,
    placement = 0,
    depth = -1,
  ): string {
    const context = displayContextKey();
    if (context !== displayTextCacheContext) {
      displayTextCache.clear();
      displayTextCacheCount = 0;
      displayTextCacheContext = context;
    }
    const optionKey = `${placement}:${depth}`;
    const cachedBucket = displayTextCache.get(optionKey);
    const cached = cachedBucket?.get(text);
    if (cached !== undefined) return cached;
    const rendered = renderMacros(
      text,
      selectedCharacterName(),
      configuredUserName(),
    );
    const displayed =
      placement <= 0 ? rendered : applyDisplayRegex(rendered, placement, depth);
    const result = stripEmotionMarkers(displayed);
    if (displayTextCacheCount >= 512) {
      displayTextCache.clear();
      displayTextCacheCount = 0;
    }
    let bucket = displayTextCache.get(optionKey);
    if (!bucket) {
      bucket = new Map<string, string>();
      displayTextCache.set(optionKey, bucket);
    }
    bucket.set(text, result);
    displayTextCacheCount += 1;
    return result;
  }
  return {
    selectedCharacterName,
    configuredUserName,
    displayRegexJson,
    displayContextKey,
    displayText,
    filteredChats,
    chatTree,
    currentChatPath,
    currentAncestorFiles,
    visibleChatCount,
    characterChatCounts,
    buildChatRowsFor,
    chatRows,
    currentChildCount,
    sidebarRows,
    messageRows,
    quickItems,
    recentChat,
    nonVisibleMessageCount,
    isStreamingTarget,
    streamingTargetVisible,
    showStreamingBubble,
  };
}
