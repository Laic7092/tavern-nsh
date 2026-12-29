import type { CharacterItem, ChatItem, ChatMessage } from "../../types";
import { chatDisplayName } from "../chatText";

export interface ChatRow {
  character: CharacterItem;
  chat: ChatItem;
  depth: number;
  childCount: number;
  expanded: boolean;
  current: boolean;
}

export type {
  MessageReasoningRowData,
  MessageRowData,
  MessageTextRowData,
  MessageToolRowData,
} from "../../chatTranscript";

export function isBlockEntry(message: ChatMessage): boolean {
  return (
    message.entry_type === "tool_call" ||
    message.entry_type === "tool_result" ||
    message.entry_type === "reasoning"
  );
}

export type SidebarListRow =
  | {
      kind: "character";
      key: string;
      character: CharacterItem;
      active: boolean;
      expanded: boolean;
      count: number;
    }
  | {
      kind: "session";
      key: string;
      row: ChatRow;
      first: boolean;
      groupName: string;
    }
  | { kind: "empty"; key: string; character: CharacterItem };

export interface FilteredChatEntry {
  character: CharacterItem;
  chat: ChatItem;
  path: string;
  current: boolean;
}

export function swipeList(message: ChatMessage): string[] {
  const swipes = message.extra?.swipes;
  if (swipes && swipes.length > 0) return swipes;
  return [message.mes];
}

export function swipePosition(message: ChatMessage): number {
  const total = swipeList(message).length;
  const raw = message.extra?.swipe_id ?? 0;
  if (raw < 0 || raw >= total) return 0;
  return raw;
}

export interface ChatLookup {
  byFile: Map<string, ChatItem>;
  byId: Map<string, ChatItem>;
}

export function buildChatLookup(list: ChatItem[]): ChatLookup {
  const byFile = new Map<string, ChatItem>();
  const byId = new Map<string, ChatItem>();
  for (const chat of list) {
    byFile.set(chat.file_name, chat);
    if (chat.chat_id) byId.set(chat.chat_id, chat);
  }
  return { byFile, byId };
}

export function chatPathLabel(fileName: string, lookup: ChatLookup): string {
  const chain: string[] = [];
  const seen = new Set<string>();
  let cursor = lookup.byFile.get(fileName);
  while (cursor && !seen.has(cursor.file_name)) {
    seen.add(cursor.file_name);
    chain.push(chatDisplayName(cursor.file_name));
    cursor = cursor.parent_id ? lookup.byId.get(cursor.parent_id) : undefined;
  }
  chain.reverse();
  return chain.join(" / ");
}

export function chatRowKey(character: CharacterItem, fileName: string): string {
  return `${character.avatar}:${fileName}`;
}

export function buildChatTree(list: ChatItem[]) {
  const { byFile, byId } = buildChatLookup(list);
  const children = new Map<string, ChatItem[]>();
  const roots: ChatItem[] = [];
  for (const chat of list) {
    const parent = chat.parent_id ? byId.get(chat.parent_id) : undefined;
    if (parent && parent.file_name !== chat.file_name) {
      const bucket = children.get(parent.file_name) ?? [];
      bucket.push(chat);
      children.set(parent.file_name, bucket);
    } else {
      roots.push(chat);
    }
  }
  for (const [key, bucket] of children) {
    children.set(
      key,
      [...bucket].sort(
        (left, right) =>
          (left.branch_index ?? 0) - (right.branch_index ?? 0) ||
          left.file_name.localeCompare(right.file_name),
      ),
    );
  }
  return { byFile, byId, children, roots };
}

export function buildChatRowsFor(
  character: CharacterItem,
  list: ChatItem[],
  options: {
    currentFile: string;
    expanded: Set<string>;
    collapsed: Set<string>;
    ancestors: Set<string>;
    forceExpanded?: boolean;
  },
): ChatRow[] {
  const { currentFile, expanded, collapsed, ancestors, forceExpanded } = options;
  if (list.length === 0) return [];
  const { children, roots } = buildChatTree(list);
  const rows: ChatRow[] = [];
  const seen = new Set<string>();
  const walk = (chat: ChatItem, depth: number) => {
    if (seen.has(chat.file_name)) return;
    seen.add(chat.file_name);
    const key = chatRowKey(character, chat.file_name);
    const kids = children.get(chat.file_name) ?? [];
    const isExpanded =
      forceExpanded ||
      ((expanded.has(key) || ancestors.has(chat.file_name)) &&
        !collapsed.has(key));
    rows.push({
      character,
      chat,
      depth,
      childCount: kids.length,
      expanded: isExpanded,
      current: currentFile === chat.file_name,
    });
    if (isExpanded) {
      for (const kid of kids) walk(kid, Math.min(depth + 1, 6));
    }
  };
  const childFiles = new Set<string>();
  for (const bucket of children.values()) {
    for (const child of bucket) childFiles.add(child.file_name);
  }
  for (const root of roots) walk(root, 0);
  for (const chat of list) {
    if (!seen.has(chat.file_name) && !childFiles.has(chat.file_name)) {
      walk(chat, 0);
    }
  }
  return rows;
}
