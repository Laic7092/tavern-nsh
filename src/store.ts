import { batch, Clipboard, computed, host, signal } from "nsh";
import { createNavStack } from "nsh/base";
import { Tavern } from "tavern-nsh-native";
import { pickImport, type PickedLocalFile } from "./filePicker";
import { fileFilter, fileStem } from "./fileFormats";
import { isCompact } from "./adaptation";
import { invalidateAvatarCache } from "./avatarCache";
import { createAttachmentFromBytes } from "./attachments";
import { loadMediaSettings } from "./media";
import { loadPreferences, preferences } from "./preferences";
import type {
  AdvancedConfigPatch,
  CharacterFields,
  CharacterItem,
  ChatBindingsView,
  ChatCheckpointItem,
  ChatData,
  ChatItem,
  ConnectionProfile,
  ContextStats,
  DeletedMessageSnapshot,
  GenerationChunk,
  GenerationSnapshot,
  GroupInfo,
  ImportCharacterResult,
  LlmConfigInfo,
  MessageAttachment,
  MessageVisibility,
  ModelSettingsPatch,
  Persona,
  PersonaLibrary,
  PromptDefaults,
  PromptPreset,
  PromptPresetLibrary,
  PromptPresetRecord,
  PromptPreviewDetail,
  PromptPreviewMessage,
  ProviderCatalog,
  ProviderConfigPatch,
  ProviderModelList,
  ProviderProbeRequest,
  WorldActivation,
  WorldBookItem,
  WorldEntryItem,
  WorldEntryPatch,
  WorldInfoSettings,
} from "./types";

export type OverlayPage = "library" | "settings" | "search";
export type Page = "chat" | OverlayPage;
export type LibrarySection =
  | "characters"
  | "groups"
  | "persona"
  | "worldinfo"
  | "prompts"
  | "quickreplies"
  | "regex";
export type SettingsSection = "home" | "model" | "data" | "appearance" | "media" | "extensions";
export type ChatRoute = "list" | "chat" | "context" | "checkpoints";
export type LibraryRoute = "home" | LibrarySection;

export const page = signal<Page>("chat");
/** Focused asset editor opened from the current chat instead of the management directory. */
export const contextAsset = signal<LibrarySection | null>(null);
/** Focused settings page opened from the current chat (e.g. model setup) without the settings directory. */
export const contextualSettings = signal<SettingsSection | null>(null);
/** Requests the characters section to open directly on a character detail. */
export const characterDeepLink = signal<{ id: number; avatar: string; target: "detail" } | null>(null);
let characterDeepLinkSeq = 0;
export const chatStack = createNavStack<ChatRoute>(
  isCompact() ? ["list"] : ["chat"],
);
/** Whether a conversation or its context page is open above the compact chat list. */
export const chatPaneOpen = computed(() => {
  const routes = chatStack.routes();
  const top = routes[routes.length - 1];
  return top === "chat" || top === "context" || top === "checkpoints";
});
/** Show the conversation on compact hosts; desktop always shows it beside the list. */
export function openChatPane() {
  if (!isCompact()) return;
  const routes = chatStack.routes();
  const top = routes[routes.length - 1];
  if (top === "chat") return;
  if (top === "context") {
    chatStack.pop();
    return;
  }
  chatStack.push("chat");
}
/**
 * Overlay surfaces stay mounted after their first visit so their stacks and
 * local filters survive closing and reopening. Chat itself is always mounted.
 */
export const mountedOverlays = {
  library: signal(page() === "library"),
  settings: signal(page() === "settings"),
  search: signal(page() === "search"),
};
export function showPage(next: Page) {
  batch(() => {
    if (next !== "chat") mountedOverlays[next].set(true);
    page.set(next);
  });
}
function clearContextModes() {
  contextAsset.set(null);
  contextualSettings.set(null);
}
export function closeOverlay() {
  clearContextModes();
  showPage("chat");
}
export function openSearch() {
  clearContextModes();
  showPage("search");
}
/** Unmount cached overlay subtrees except the current one (after full data reset). */
export function resetMountedOverlays() {
  const current = page();
  batch(() => {
    mountedOverlays.library.set(current === "library");
    mountedOverlays.settings.set(current === "settings");
    mountedOverlays.search.set(current === "search");
  });
}
export const libraryStack = createNavStack<LibraryRoute>(
  isCompact() ? ["home"] : ["characters"],
);
export const librarySection = computed<LibrarySection>(() => {
  const routes = libraryStack.routes();
  const top = routes[routes.length - 1];
  return top && top !== "home" ? top : "characters";
});
export function selectLibrarySection(section: LibrarySection) {
  libraryStack.setRoutes(isCompact() ? ["home", section] : [section]);
  if (section === "characters" && !characterDetail() && characters()[0]) {
    void showCharacterDetail(characters()[0]);
  }
}
export function openLibrarySection(section: LibrarySection) {
  clearContextModes();
  selectLibrarySection(section);
  showPage("library");
}
/** Open a single asset editor from the current chat, returning to chat/context on close. */
export function openContextAsset(section: LibrarySection) {
  clearContextModes();
  contextAsset.set(section);
  selectLibrarySection(section);
  showPage("library");
}
/** Open the management sheet: category list on compact, last section on desktop. */
export function openManage() {
  clearContextModes();
  if (isCompact()) {
    libraryStack.setRoutes(["home"]);
  } else {
    const routes = libraryStack.routes();
    if (routes[0] === "home" || routes.length === 0) {
      libraryStack.setRoutes(["characters"]);
    }
    if (librarySection() === "characters" && !characterDetail() && characters()[0]) {
      void showCharacterDetail(characters()[0]);
    }
  }
  showPage("library");
}
export function showLibraryHome() {
  if (contextAsset()) {
    closeOverlay();
    return;
  }
  libraryStack.setRoutes(["home"]);
}

/** Open management on the character section, optionally deep-linked to a detail. */
export function openCharacterDetail(
  character?: CharacterItem | null,
  options?: { contextual?: boolean },
) {
  const target = character ?? selected() ?? characters()[0] ?? null;
  if (!target) {
    if (options?.contextual) openContextAsset("characters");
    else openLibrarySection("characters");
    return;
  }
  clearContextModes();
  contextAsset.set(options?.contextual ? "characters" : null);
  characterDetail.set(target);
  characterDeepLinkSeq += 1;
  characterDeepLink.set({
    id: characterDeepLinkSeq,
    avatar: target.avatar,
    target: "detail",
  });
  selectLibrarySection("characters");
  showPage("library");
  void showCharacterDetail(target);
}

export const settingsStack = createNavStack<SettingsSection>(["home"]);
export const settingsSection = computed<SettingsSection>(() => {
  const routes = settingsStack.routes();
  const top = routes[routes.length - 1] ?? "home";
  return isCompact() ? top : top === "home" ? "model" : top;
});

export function openSettings(section: SettingsSection) {
  clearContextModes();
  const target = !isCompact() && section === "home" ? "model" : section;
  settingsStack.setRoutes(
    isCompact()
      ? target === "home"
        ? ["home"]
        : ["home", target]
      : [target],
  );
  showPage("settings");
}
/** Open one settings editor from the current chat, with back returning to the conversation. */
export function openContextSettings(section: SettingsSection) {
  openSettings(section);
  contextualSettings.set(section);
  if (isCompact()) settingsStack.setRoutes([section]);
}
export const ready = signal(false);
export const dataRoot = signal("");
export const characters = signal<CharacterItem[]>([]);
export const characterDetail = signal<CharacterItem | null>(null);
export const selected = signal<CharacterItem | null>(null);
export const chats = signal<ChatItem[]>([]);
export const currentChat = signal<ChatData | null>(null);
export const draft = signal("");
export const sending = signal(false);
export const streamingText = signal("");
export const streamId = signal("");
export type GenerationAction =
  | "send"
  | "regenerate"
  | "continue"
  | "impersonate"
  | "nudge";
export const generationAction = signal<GenerationAction | "">("");
export const generationTargetIndex = signal(-1);
export const importing = signal(false);
export const notice = signal("");
export const chatError = signal("");
export const deletedMessage = signal<DeletedMessageSnapshot | null>(null);
export const pendingAttachments = signal<MessageAttachment[]>([]);
export const translatingMessageIndex = signal(-1);
export const contextStats = signal<ContextStats | null>(null);
export interface CharacterChatEntry {
  character: CharacterItem;
  chat: ChatItem;
}
export const allChats = signal<CharacterChatEntry[]>([]);
export const chatSearchResults = signal<CharacterChatEntry[]>([]);
export const charactersError = signal("");
export const settingsError = signal("");
export const config = signal<LlmConfigInfo>(
  JSON.parse(Tavern.configDefaults()) as LlmConfigInfo,
);
export const promptPresets = signal<PromptPresetRecord[]>([]);
export const activePromptPresetId = signal<string | null>(null);
export const promptPresetsLoading = signal(false);
export const promptPresetsError = signal("");
export const promptDefaults = signal<PromptDefaults | null>(null);
export const worldBooks = signal<WorldBookItem[]>([]);
export const groups = signal<GroupInfo[]>([]);
export const groupError = signal("");
export const chatBindings = signal<ChatBindingsView | null>(null);
export const selectedBookName = signal("");
export const worldEntries = signal<WorldEntryItem[]>([]);
export const worldError = signal("");
export const worldNotice = signal("");
export const worldLoading = signal(false);

export function characterId(character: CharacterItem): string {
  return fileStem(character.avatar);
}

export function isGroupCharacter(character: CharacterItem | null | undefined): boolean {
  return !!character && typeof character.group_id === "string" && character.group_id !== "";
}

export function groupForCharacter(character: CharacterItem | null | undefined): GroupInfo | null {
  if (!character || !isGroupCharacter(character)) return null;
  return groups().find((group) => group.id === character.group_id) ?? null;
}

export function groupVirtualCharacter(group: GroupInfo): CharacterItem {
  const memberNames = group.members
    .map((member) => member.name || member.character)
    .join("、");
  return {
    shallow: false,
    name: group.name,
    avatar: `${group.id}.png`,
    description: `群聊 · ${group.members.length} 位成员${memberNames ? `：${memberNames}` : ""}`,
    personality: "",
    scenario: "",
    first_mes: group.greeting || "",
    mes_example: "",
    creator: "",
    creator_notes: "",
    character_version: "",
    tags: ["群聊"],
    system_prompt: "",
    post_history_instructions: "",
    alternate_greetings: [],
    character_book: null,
    group_id: group.id,
    group_members: group.members.length,
  };
}

export const chatTargets = computed<CharacterItem[]>(() => [
  ...characters(),
  ...groups().map(groupVirtualCharacter),
]);

export function messageOf(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return String(error).replace(/^Error:\s*/, "");
}

export function initials(name: string): string {
  const trimmed = name.trim();
  return trimmed ? trimmed.slice(0, 1).toUpperCase() : "?";
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function reloadChat(character: CharacterItem, file: string) {
  const chat = JSON.parse(await Tavern.readChat(characterId(character), file)) as ChatData;
  deletedMessage.set(null);
  contextStats.set(null);
  chatBindings.set(null);
  currentChat.set(chat);
}

const chatListCache = new Map<string, ChatItem[]>();

function publishAllChats() {
  const entries: CharacterChatEntry[] = [];
  for (const character of chatTargets()) {
    for (const chat of chatListCache.get(character.avatar) ?? []) {
      entries.push({ character, chat });
    }
  }
  allChats.set(entries);
}

async function refreshChatList(character: CharacterItem) {
  const list = JSON.parse(
    await Tavern.characterChats(characterId(character)),
  ) as ChatItem[];
  chatListCache.set(character.avatar, list);
  publishAllChats();
  if (selected()?.avatar === character.avatar) chats.set(list);
  return list;
}

export async function loadAllChatLists() {
  const list = chatTargets();
  const loaded = await Promise.all(
    list.map(async (character) => {
      try {
        const raw = await Tavern.characterChats(characterId(character));
        return [character.avatar, JSON.parse(raw) as ChatItem[]] as const;
      } catch {
        return [character.avatar, [] as ChatItem[]] as const;
      }
    }),
  );
  for (const [avatar, items] of loaded) {
    chatListCache.set(avatar, items);
  }
  publishAllChats();
  const current = selected();
  if (current) {
    chats.set(chatListCache.get(current.avatar) ?? []);
  }
}

export async function refreshGroups(): Promise<GroupInfo[]> {
  try {
    const list = JSON.parse(await Tavern.listGroups()) as GroupInfo[];
    groups.set(list);
    publishAllChats();
    const current = selected();
    if (current && isGroupCharacter(current)) {
      const updated = list.find((group) => group.id === current.group_id);
      if (updated) selected.set(groupVirtualCharacter(updated));
    }
    return list;
  } catch (error) {
    groupError.set(`读取群聊失败：${messageOf(error)}`);
    return [];
  }
}

export async function saveGroup(group: Partial<GroupInfo>): Promise<GroupInfo | null> {
  try {
    groupError.set("");
    notice.set("");
    const saved = JSON.parse(
      await Tavern.saveGroup(JSON.stringify(group)),
    ) as GroupInfo;
    await refreshGroups();
    const list = JSON.parse(
      await Tavern.characterChats(saved.id),
    ) as ChatItem[];
    chatListCache.set(`${saved.id}.png`, list);
    publishAllChats();
    const current = selected();
    if (current && isGroupCharacter(current) && current.group_id === saved.id) {
      selected.set(groupVirtualCharacter(saved));
    }
    notice.set(`已保存群聊：${saved.name}`);
    return saved;
  } catch (error) {
    groupError.set(`保存群聊失败：${messageOf(error)}`);
    return null;
  }
}

export async function deleteGroup(groupId: string) {
  try {
    groupError.set("");
    notice.set("");
    await Tavern.deleteGroup(groupId);
    chatListCache.delete(`${groupId}.png`);
    const current = selected();
    if (current && current.group_id === groupId) {
      selected.set(null);
      currentChat.set(null);
      chats.set([]);
      deletedMessage.set(null);
      contextStats.set(null);
    }
    await refreshGroups();
    notice.set("群聊已删除");
  } catch (error) {
    groupError.set(`删除群聊失败：${messageOf(error)}`);
  }
}

export async function exportGroup(group: GroupInfo): Promise<string> {
  return Tavern.exportGroup(group.id);
}

export async function importGroup(json: string): Promise<GroupInfo> {
  try {
    groupError.set("");
    notice.set("");
    const group = JSON.parse(await Tavern.importGroup(json)) as GroupInfo;
    await refreshGroups();
    notice.set(`已导入群聊：${group.name}`);
    return group;
  } catch (error) {
    groupError.set(`导入群聊失败：${messageOf(error)}`);
    throw error;
  }
}

export async function sendGroupTurn(groupId: string) {
  const character = selected();
  const chat = currentChat();
  if (!character || !chat || sending()) return;
  const cfg = config();
  if (!cfg.base_url || !cfg.model) return;
  await runGeneration(
    character,
    chat.file_name,
    () => Tavern.sendGroupTurn(groupId, chat.file_name, ""),
    () => reloadChat(character, chat.file_name),
    "send",
  );
}

export async function startGroupChat(group: GroupInfo) {
  const target = groupVirtualCharacter(group);
  openChatPane();
  showPage("chat");
  try {
    chatError.set("");
    notice.set("");
    selected.set(target);
    currentChat.set(null);
    contextStats.set(null);
    deletedMessage.set(null);
    chatBindings.set(null);
    streamingText.set("");
    await refreshChatList(target);
    await createNewChat(target);
  } catch (error) {
    chatError.set(`开始群聊失败：${messageOf(error)}`);
  }
}

export async function setGroupSpeaker(groupId: string, speakerId: string) {
  const chat = currentChat();
  if (!chat) return;
  try {
    groupError.set("");
    const updated = JSON.parse(
      await Tavern.setGroupSpeaker(groupId, chat.file_name, speakerId),
    ) as GroupInfo;
    groups.update((list) =>
      list.map((group) => (group.id === updated.id ? updated : group)),
    );
    const current = selected();
    const updatedCharacter = groupVirtualCharacter(updated);
    if (current && current.group_id === groupId) {
      selected.set(updatedCharacter);
    }
    currentChat.update((value) =>
      value
        ? {
            ...value,
            group_speaker: updated.active_speaker ?? undefined,
          }
        : value,
    );
    await refreshChatList(current ?? updatedCharacter);
  } catch (error) {
    groupError.set(`切换发言者失败：${messageOf(error)}`);
  }
}

export async function createNewChat(character?: CharacterItem, firstMessage?: string) {
  const target = character ?? selected();
  if (!target) return;
  try {
    chatError.set("");
    notice.set("");
    const group = groupForCharacter(target);
    const chat = JSON.parse(
      group
        ? await Tavern.createGroupChat(
            group.id,
            firstMessage !== undefined ? firstMessage : "",
          )
        : await Tavern.createChat(
            characterId(target),
            config().user_name,
            firstMessage !== undefined
              ? firstMessage
              : ((
                  JSON.parse(
                    await Tavern.getCharacter(characterId(target)),
                  ) as CharacterItem
                ).first_mes ?? ""),
          ),
    ) as ChatData;
    deletedMessage.set(null);
    contextStats.set(null);
    chatBindings.set(null);
    currentChat.set(chat);
    streamingText.set("");
    await refreshChatList(target);
  } catch (error) {
    chatError.set(`创建聊天失败：${messageOf(error)}`);
  }
}

export async function startNewChatFor(character: CharacterItem) {
  try {
    chatError.set("");
    notice.set("");
    streamingText.set("");
    deletedMessage.set(null);
    contextStats.set(null);
    if (selected()?.avatar !== character.avatar) {
      selected.set(character);
      currentChat.set(null);
      chatSearchSeq += 1;
      chatSearchResults.set([]);
      await refreshChatList(character);
    }
    await createNewChat(character);
  } catch (error) {
    chatError.set(`创建聊天失败：${messageOf(error)}`);
  }
}

export async function selectCharacter(character: CharacterItem) {
  try {
    chatError.set("");
    streamingText.set("");
    selected.set(character);
    currentChat.set(null);
    contextStats.set(null);
    deletedMessage.set(null);
    chatSearchSeq += 1;
    chatSearchResults.set([]);
    let list = await refreshChatList(character);
    if (list.length === 0) {
      await createNewChat(character);
      list = chats();
    }
    let loaded = false;
    for (const chat of list) {
      try {
        await reloadChat(character, chat.file_name);
        loaded = true;
        break;
      } catch {
        continue;
      }
    }
    if (!loaded) {
      await createNewChat(character);
    }
  } catch (error) {
    chatError.set(`打开角色失败：${messageOf(error)}`);
  }
}

export async function openChat(chat: ChatItem, target?: CharacterItem) {
  const character = target ?? selected();
  if (!character || sending()) return;
  try {
    chatError.set("");
    streamingText.set("");
    notice.set("");
    chatSearchSeq += 1;
    chatSearchResults.set([]);
    if (selected()?.avatar !== character.avatar) {
      selected.set(character);
      currentChat.set(null);
      contextStats.set(null);
      deletedMessage.set(null);
      await refreshChatList(character);
    }
    await reloadChat(character, chat.file_name);
  } catch (error) {
    chatError.set(`读取聊天失败：${messageOf(error)}`);
  }
}

export type DeleteChatMode = "simple" | "promote" | "tree";

export async function deleteChat(
  character: CharacterItem,
  file: string,
  mode: DeleteChatMode = "simple",
) {
  try {
    chatError.set("");
    if (mode === "simple") {
      await Tavern.deleteChat(characterId(character), file);
    } else {
      await Tavern.deleteChatWithMode(characterId(character), file, mode);
    }
    const isCurrent =
      selected()?.avatar === character.avatar &&
      currentChat()?.file_name === file;
    if (isCurrent) {
      deletedMessage.set(null);
      contextStats.set(null);
      currentChat.set(null);
      streamingText.set("");
    }
    const list = await refreshChatList(character);
    if (isCurrent) {
      if (list.length === 0) {
        await createNewChat(character);
        return;
      }
      const next = list[0];
      if (next) await reloadChat(character, next.file_name);
    }
    notice.set(
      mode === "tree"
        ? "已删除分支树"
        : mode === "promote"
          ? "已删除分支，子分支已上移"
          : "聊天已删除",
    );
  } catch (error) {
    chatError.set(`删除聊天失败：${messageOf(error)}`);
  }
}

export async function renameChat(
  character: CharacterItem,
  file: string,
  newName: string,
): Promise<boolean> {
  try {
    chatError.set("");
    notice.set("");
    const renamed = await Tavern.renameChat(
      characterId(character),
      file,
      newName,
    );
    await refreshChatList(character);
    const list = chats();
    const match =
      list.find(
        (chat) =>
          chat.file_name === renamed ||
          chat.file_name === `${renamed}.jsonl` ||
          chat.file_name.includes(newName.trim()),
      ) ?? list[0];
    if (match) {
      await reloadChat(character, match.file_name);
    } else {
      currentChat.set(null);
    }
    notice.set("聊天已重命名");
    return true;
  } catch (error) {
    chatError.set(`重命名失败：${messageOf(error)}`);
    return false;
  }
}

export async function editMessage(
  character: CharacterItem,
  file: string,
  index: number,
  content: string,
) {
  try {
    chatError.set("");
    notice.set("");
    const chat = JSON.parse(
      await Tavern.editMessage(characterId(character), file, index, content),
    ) as ChatData;
    deletedMessage.set(null);
    contextStats.set(null);
    currentChat.set(chat);
    await refreshChatList(character);
    notice.set("消息已修改");
  } catch (error) {
    chatError.set(`修改消息失败：${messageOf(error)}`);
  }
}

export async function setMessageVisibility(
  character: CharacterItem,
  file: string,
  index: number,
  visibility: MessageVisibility,
) {
  if (sending()) return;
  try {
    chatError.set("");
    notice.set("");
    const chat = JSON.parse(
      await Tavern.setMessageVisibility(
        characterId(character),
        file,
        index,
        visibility,
      ),
    ) as ChatData;
    deletedMessage.set(null);
    contextStats.set(null);
    currentChat.set(chat);
    await refreshChatList(character);
    notice.set(
      visibility === "visible"
        ? "消息已恢复显示"
        : visibility === "hidden"
          ? "消息已隐藏（不进入提示词）"
          : "消息已设为仅提示词",
    );
  } catch (error) {
    chatError.set(`设置消息可见性失败：${messageOf(error)}`);
  }
}

export async function deleteMessage(
  character: CharacterItem,
  file: string,
  index: number,
) {
  const snapshot = currentChat()?.messages[index];
  const pending: DeletedMessageSnapshot | null = snapshot
    ? { character, file, index, message: snapshot }
    : null;
  try {
    chatError.set("");
    notice.set("");
    deletedMessage.set(null);
    const chat = JSON.parse(
      await Tavern.deleteMessage(characterId(character), file, index),
    ) as ChatData;
    deletedMessage.set(pending);
    contextStats.set(null);
    currentChat.set(chat);
    await refreshChatList(character);
    notice.set("消息已删除");
  } catch (error) {
    chatError.set(`删除消息失败：${messageOf(error)}`);
  }
}

export async function restoreDeletedMessage() {
  const pending = deletedMessage();
  const character = selected();
  if (!pending || !character || character.avatar !== pending.character.avatar) {
    return;
  }
  try {
    chatError.set("");
    notice.set("");
    const chat = JSON.parse(
      await Tavern.restoreMessage(
        characterId(character),
        pending.file,
        pending.index,
        JSON.stringify(pending.message),
      ),
    ) as ChatData;
    deletedMessage.set(null);
    contextStats.set(null);
    currentChat.set(chat);
    await refreshChatList(character);
    notice.set("已恢复消息");
  } catch (error) {
    chatError.set(`恢复消息失败：${messageOf(error)}`);
  }
}

export function dismissDeletedMessage() {
  deletedMessage.set(null);
}

export async function branchChat(
  character: CharacterItem,
  file: string,
  index: number,
  newName = "",
) {
  if (sending()) return;
  try {
    chatError.set("");
    notice.set("");
    deletedMessage.set(null);
    const created = await Tavern.branchChat(
      characterId(character),
      file,
      index,
      newName,
    );
    await refreshChatList(character);
    await reloadChat(character, created);
    notice.set(`已创建分支：${created}`);
  } catch (error) {
    chatError.set(`创建分支失败：${messageOf(error)}`);
  }
}

export async function searchChatsByContent(query: string) {
  const list = chatTargets();
  const trimmed = query.trim();
  if (list.length === 0 || !trimmed) {
    chatSearchResults.set([]);
    return;
  }
  const seq = ++chatSearchSeq;
  try {
    const groups = await Promise.all(
      list.map(async (character) => {
        try {
          const raw = await Tavern.searchChats(characterId(character), trimmed);
          return (JSON.parse(raw) as ChatItem[]).map((chat) => ({
            character,
            chat,
          }));
        } catch {
          return [] as CharacterChatEntry[];
        }
      }),
    );
    if (seq !== chatSearchSeq) return;
    chatSearchResults.set(groups.flat());
  } catch (error) {
    if (seq !== chatSearchSeq) return;
    chatSearchResults.set([]);
    chatError.set(`搜索聊天失败：${messageOf(error)}`);
  }
}

let chatSearchSeq = 0;
let contextStatsSeq = 0;

export async function refreshContextStats(
  character: CharacterItem | null = selected(),
  file: string = currentChat()?.file_name ?? "",
) {
  const seq = ++contextStatsSeq;
  if (!character || !file) {
    contextStats.set(null);
    return;
  }
  try {
    const raw = await Tavern.contextStats(characterId(character), file);
    if (seq !== contextStatsSeq) return;
    if (
      selected()?.avatar !== character.avatar ||
      currentChat()?.file_name !== file
    ) {
      return;
    }
    contextStats.set(JSON.parse(raw) as ContextStats);
  } catch {
    if (seq === contextStatsSeq) contextStats.set(null);
  }
}

export async function switchSwipe(
  character: CharacterItem,
  file: string,
  index: number,
  swipeId: number,
) {
  if (sending()) return;
  try {
    chatError.set("");
    const chat = JSON.parse(
      await Tavern.switchSwipe(characterId(character), file, index, swipeId),
    ) as ChatData;
    deletedMessage.set(null);
    contextStats.set(null);
    currentChat.set(chat);
    await refreshChatList(character);
  } catch (error) {
    chatError.set(`切换候选回复失败：${messageOf(error)}`);
  }
}

export async function deleteSwipe(
  character: CharacterItem,
  file: string,
  index: number,
  swipeId: number,
) {
  if (sending()) return;
  try {
    chatError.set("");
    notice.set("");
    const chat = JSON.parse(
      await Tavern.deleteSwipe(characterId(character), file, index, swipeId),
    ) as ChatData;
    deletedMessage.set(null);
    contextStats.set(null);
    currentChat.set(chat);
    await refreshChatList(character);
    notice.set("候选回复已删除");
  } catch (error) {
    chatError.set(`删除候选回复失败：${messageOf(error)}`);
  }
}

export async function duplicateChat(character: CharacterItem, file: string) {
  if (sending()) return;
  try {
    chatError.set("");
    notice.set("");
    const created = await Tavern.duplicateChat(characterId(character), file, "");
    await refreshChatList(character);
    await reloadChat(character, created);
    notice.set(`已复制聊天：${created}`);
  } catch (error) {
    chatError.set(`复制聊天失败：${messageOf(error)}`);
  }
}

export async function exportChat(character: CharacterItem, file: string) {
  try {
    chatError.set("");
    notice.set("");
    const content = await Tavern.exportChat(characterId(character), file);
    await Clipboard.writeText(content);
    notice.set("聊天已导出到剪贴板");
  } catch (error) {
    chatError.set(`导出聊天失败：${messageOf(error)}`);
  }
}

export async function exportChatTxt(character: CharacterItem, file: string) {
  try {
    chatError.set("");
    notice.set("");
    const content = await Tavern.exportChatTxt(characterId(character), file);
    await Clipboard.writeText(content);
    notice.set("聊天 TXT 已导出到剪贴板");
  } catch (error) {
    chatError.set(`导出 TXT 失败：${messageOf(error)}`);
  }
}

export async function importChat() {
  const character = selected();
  if (!character || sending()) return;
  try {
    chatError.set("");
    notice.set("");
    const picked = await pickImport({
      title: "导入聊天记录",
      filters: [fileFilter("chat")],
    });
    if (!picked) return;
    const content = new TextDecoder().decode(picked.bytes);
    const created = await Tavern.importChat(characterId(character), picked.name, content);
    await refreshChatList(character);
    await reloadChat(character, created);
    notice.set(`已导入聊天：${created}`);
  } catch (error) {
    chatError.set(`导入聊天失败：${messageOf(error)}`);
  }
}

async function refreshCharactersInternal(selectAvatar?: string) {
  const list = JSON.parse(await Tavern.listCharacters()) as CharacterItem[];
  characters.set(list);
  await refreshGroups();
  publishAllChats();
  let target: CharacterItem | undefined;
  if (selectAvatar) {
    target = list.find((item) => item.avatar === selectAvatar);
  }
  if (!target) {
    const current = selected();
    if (current) {
      if (isGroupCharacter(current)) {
        const group = groups().find((item) => item.id === current.group_id);
        if (group) target = groupVirtualCharacter(group);
      } else {
        target = list.find((item) => item.avatar === current.avatar);
      }
    }
  }
  if (!target) target = list[0];
  if (target) {
    if (!selected() || selected()!.avatar !== target.avatar) {
      await selectCharacter(target);
    }
  } else {
    selected.set(null);
    chats.set([]);
    currentChat.set(null);
    characterDetail.set(null);
  }
  return list;
}

export async function refreshCharacters(selectAvatar?: string) {
  try {
    charactersError.set("");
    return await refreshCharactersInternal(selectAvatar);
  } catch (error) {
    charactersError.set(`读取角色列表失败：${messageOf(error)}`);
    return [];
  }
}

export async function importPromptPreset(
  text: string,
  fallbackName: string,
): Promise<PromptPreset> {
  return JSON.parse(
    await Tavern.importPromptPreset(text, fallbackName),
  ) as PromptPreset;
}

export async function boot() {
  try {
    const params = host.params as Record<string, unknown>;
    if (params?.isolatedTestData === true) {
      const existing = dataRoot();
      if (existing) {
        await Tavern.open(existing);
      } else {
        const root = await Tavern.openTestData();
        dataRoot.set(root);
      }
    } else {
      const launchRoot =
        typeof params?.dataRoot === "string" ? params.dataRoot.trim() : "";
      const root = launchRoot || Tavern.dataRoot();
      dataRoot.set(root);
      await Tavern.open(root);
    }
    await loadPreferences();
    await loadMediaSettings();
    const cfg = JSON.parse(await Tavern.getConfig()) as LlmConfigInfo;
    config.set(cfg);
    activePromptPresetId.set(cfg.active_prompt_preset_id ?? null);
    const defaults = JSON.parse(
      await Tavern.promptDefaults(),
    ) as PromptDefaults;
    promptDefaults.set(defaults);
    const list = await refreshCharactersInternal();
    ready.set(true);
    if (list[0] && page() === "library" && librarySection() === "characters") {
      await showCharacterDetail(list[0]);
    }
  } catch (error) {
    ready.set(true);
    const message = `打开数据目录失败：${messageOf(error)}`;
    chatError.set(message);
    charactersError.set(message);
  }
}

export async function importCharacter() {
  if (importing()) return;
  try {
    importing.set(true);
    notice.set("");
    charactersError.set("");
    chatError.set("");
    const picked = await pickImport({
      title: "导入角色卡",
      filters: [fileFilter("character")],
    });
    if (!picked) return;
    const result = JSON.parse(
      await Tavern.importCharacter(picked.name, picked.bytes),
    ) as ImportCharacterResult;
    await refreshCharactersInternal(result.character.avatar);
    await showCharacterDetail(result.character);
    notice.set(`已导入：${result.character.name}`);
  } catch (error) {
    charactersError.set(`导入失败：${messageOf(error)}`);
  } finally {
    importing.set(false);
  }
}

export async function showCharacterDetail(character: CharacterItem) {
  try {
    charactersError.set("");
    characterDetail.set(character);
    const full = JSON.parse(
      await Tavern.getCharacter(characterId(character)),
    ) as CharacterItem;
    if (characters().some((item) => item.avatar === full.avatar)) {
      characterDetail.set(full);
    }
  } catch (error) {
    charactersError.set(`读取角色详情失败：${messageOf(error)}`);
  }
}

async function applyCharacterAvatar(
  character: CharacterItem,
  avatarBytes?: Uint8Array | null,
): Promise<CharacterItem> {
  if (!avatarBytes) return character;
  const id = characterId(character);
  const updated = JSON.parse(
    await Tavern.setCharacterAvatar(id, avatarBytes),
  ) as CharacterItem;
  invalidateAvatarCache(id);
  return updated;
}

export async function createCharacter(
  fields: CharacterFields,
  avatarBytes?: Uint8Array | null,
): Promise<boolean> {
  try {
    charactersError.set("");
    notice.set("");
    const cardJson = await Tavern.buildCharacterCard(
      JSON.stringify(fields),
      "",
    );
    let created = JSON.parse(
      await Tavern.createCharacter(cardJson),
    ) as CharacterItem;
    created = await applyCharacterAvatar(created, avatarBytes);
    await refreshCharactersInternal(created.avatar);
    await showCharacterDetail(created);
    notice.set(`已创建角色：${created.name}`);
    return true;
  } catch (error) {
    charactersError.set(`创建失败：${messageOf(error)}`);
    return false;
  }
}

export async function updateCharacter(
  character: CharacterItem,
  fields: CharacterFields,
  avatarBytes?: Uint8Array | null,
): Promise<boolean> {
  try {
    charactersError.set("");
    notice.set("");
    const cardJson = await Tavern.buildCharacterCard(
      JSON.stringify(fields),
      JSON.stringify(character),
    );
    let updated = JSON.parse(
      await Tavern.updateCharacter(characterId(character), cardJson),
    ) as CharacterItem;
    updated = await applyCharacterAvatar(updated, avatarBytes);
    await refreshCharactersInternal(updated.avatar);
    characterDetail.set(updated);
    if (selected()?.avatar === updated.avatar) {
      selected.set(updated);
    }
    notice.set(`已保存角色：${updated.name}`);
    return true;
  } catch (error) {
    charactersError.set(`保存失败：${messageOf(error)}`);
    return false;
  }
}

export async function duplicateCharacter(character: CharacterItem) {
  try {
    charactersError.set("");
    notice.set("");
    const duplicated = JSON.parse(
      await Tavern.duplicateCharacter(characterId(character)),
    ) as CharacterItem;
    await refreshCharactersInternal(duplicated.avatar);
    await showCharacterDetail(duplicated);
    notice.set(`已复制角色：${duplicated.name}`);
  } catch (error) {
    charactersError.set(`复制失败：${messageOf(error)}`);
  }
}

export async function exportCharacterJson(character: CharacterItem): Promise<string> {
  return Tavern.exportCharacterJson(characterId(character));
}

export interface CharacterPngExport {
  file_name: string;
  path: string;
  bytes: number;
}

export async function exportCharacterPng(
  character: CharacterItem,
): Promise<CharacterPngExport | null> {
  try {
    charactersError.set("");
    notice.set("");
    const raw = await Tavern.saveCharacterPng(
      characterId(character),
      `${character.name}.png`,
    );
    const result = JSON.parse(raw) as CharacterPngExport;
    notice.set(`已导出 PNG：${result.path}`);
    return result;
  } catch (error) {
    charactersError.set(`导出 PNG 失败：${messageOf(error)}`);
    return null;
  }
}

export async function deleteCharacter(character: CharacterItem) {
  try {
    charactersError.set("");
    notice.set("");
    const wasSelected = selected()?.avatar === character.avatar;
    await Tavern.deleteCharacter(characterId(character));
    const list = JSON.parse(await Tavern.listCharacters()) as CharacterItem[];
    chatListCache.delete(character.avatar);
    characters.set(list);
    publishAllChats();
    if (wasSelected) {
      selected.set(null);
      chats.set([]);
      currentChat.set(null);
    }
    if (list[0]) {
      if (!characterDetail() || characterDetail()!.avatar === character.avatar) {
        await showCharacterDetail(list[0]);
      }
      if (wasSelected) {
        await selectCharacter(list[0]);
      }
    } else {
      characterDetail.set(null);
    }
    notice.set(`已删除：${character.name}`);
  } catch (error) {
    charactersError.set(`删除失败：${messageOf(error)}`);
  }
}

export async function startChatWith(character: CharacterItem) {
  openChatPane();
  showPage("chat");
  if (selected()?.avatar !== character.avatar) {
    await selectCharacter(character);
  }
}

export async function startChatWithGreeting(
  character: CharacterItem,
  greeting: string,
) {
  openChatPane();
  showPage("chat");
  if (selected()?.avatar !== character.avatar) {
    await selectCharacter(character);
  }
  await createNewChat(character, greeting);
}

export async function saveConfig(
  baseUrl: string,
  model: string,
  apiKey: string,
  userName: string,
) {
  await Tavern.saveConfig(baseUrl, model, apiKey, userName);
  const cfg = JSON.parse(await Tavern.getConfig()) as LlmConfigInfo;
  config.set(cfg);
}

export async function saveProviderConfig(
  patch: ProviderConfigPatch,
): Promise<LlmConfigInfo> {
  const updated = JSON.parse(
    await Tavern.saveProviderConfig(JSON.stringify(patch)),
  ) as LlmConfigInfo;
  config.set(updated);
  return updated;
}

export async function loadProviderCatalog(): Promise<ProviderCatalog> {
  const raw = await Tavern.providerCatalog();
  return JSON.parse(raw) as ProviderCatalog;
}

export async function listProviderModels(
  probe: ProviderProbeRequest,
): Promise<ProviderModelList> {
  const raw = await Tavern.listProviderModels(JSON.stringify(probe));
  return JSON.parse(raw) as ProviderModelList;
}

export async function testProviderConnection(
  probe: ProviderProbeRequest,
): Promise<ProviderModelList> {
  const raw = await Tavern.testProviderConnection(JSON.stringify(probe));
  return JSON.parse(raw) as ProviderModelList;
}

export async function saveModelSettings(
  patch: ModelSettingsPatch,
): Promise<LlmConfigInfo> {
  const updated = JSON.parse(
    await Tavern.saveModelSettings(JSON.stringify(patch)),
  ) as LlmConfigInfo;
  config.set(updated);
  return updated;
}

export async function saveOptions(
  patch: AdvancedConfigPatch,
): Promise<LlmConfigInfo> {
  const updated = JSON.parse(
    await Tavern.saveOptions(JSON.stringify(patch)),
  ) as LlmConfigInfo;
  config.set(updated);
  return updated;
}

export async function toggleActiveWorldBook(fileId: string) {
  try {
    worldError.set("");
    worldNotice.set("");
    const current = config().active_world_books;
    const next = current.includes(fileId)
      ? current.filter((name) => name !== fileId)
      : [...current, fileId];
    await saveOptions({ active_world_books: next });
    worldNotice.set(
      next.includes(fileId) ? `已启用到提示词：${fileId}` : `已停用：${fileId}`,
    );
  } catch (error) {
    worldError.set(`切换启用失败：${messageOf(error)}`);
  }
}

async function pollGeneration(id: string, character: CharacterItem, file: string) {
  const action = generationAction();
  let offset = 0;
  let pending = "";
  let scheduled = false;
  const flush = () => {
    scheduled = false;
    if (!pending) return;
    const delta = pending;
    pending = "";
    batch(() => {
      streamingText.update((current) => current + delta);
      if (action === "impersonate") {
        draft.update((current) => current + delta);
      }
    });
  };
  const queueDelta = (delta: string) => {
    pending += delta;
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(flush);
  };
  while (true) {
    const snapshot = JSON.parse(
      await Tavern.nextGenerationChunk(id, offset),
    ) as GenerationChunk;
    offset = snapshot.offset;
    if (snapshot.delta) queueDelta(snapshot.delta);
    if (snapshot.status === "running") continue;
    flush();
    if (snapshot.status === "done") {
      const nextChat = snapshot.chat
        ? (JSON.parse(snapshot.chat) as ChatData)
        : null;
      batch(() => {
        sending.set(false);
        streamId.set("");
        streamingText.set("");
        if (action !== "impersonate" && nextChat) {
          currentChat.set(nextChat);
        }
      });
      if (action !== "impersonate") await refreshChatList(character);
    } else if (snapshot.status === "cancelled" && snapshot.chat) {
      const nextChat = JSON.parse(snapshot.chat) as ChatData;
      batch(() => {
        sending.set(false);
        streamId.set("");
        streamingText.set("");
        chatError.set("");
        if (action !== "impersonate") {
          currentChat.set(nextChat);
        }
      });
      if (action !== "impersonate") await refreshChatList(character);
      notice.set(
        action === "impersonate"
          ? "已取消代写，生成内容保留在输入框"
          : snapshot.error ?? "已取消生成，已保留部分回复",
      );
    } else {
      batch(() => {
        sending.set(false);
        streamId.set("");
        streamingText.set("");
        chatError.set(
          snapshot.status === "cancelled"
            ? snapshot.error ?? "已取消生成"
            : snapshot.error ?? "生成失败",
        );
      });
      await reloadChat(character, file);
    }
    return;
  }
}

async function runGeneration(
  character: CharacterItem,
  file: string,
  start: () => Promise<string>,
  afterStart: (() => Promise<void>) | undefined,
  action: GenerationAction,
  targetIndex = -1,
) {
  if (sending()) return;
  batch(() => {
    generationAction.set(action);
    generationTargetIndex.set(targetIndex);
    sending.set(true);
    streamingText.set("");
  });
  chatError.set("");
  notice.set("");
  try {
    const id = await start();
    streamId.set(id);
    if (afterStart) await afterStart();
    await pollGeneration(id, character, file);
  } catch (error) {
    batch(() => {
      sending.set(false);
      streamId.set("");
      streamingText.set("");
      chatError.set(messageOf(error));
    });
    await reloadChat(character, file);
  } finally {
    batch(() => {
      generationAction.set("");
      generationTargetIndex.set(-1);
    });
  }
}

export async function attachPendingBytes(
  name: string,
  bytes: Uint8Array,
  mime?: string,
): Promise<boolean> {
  try {
    const attachment = createAttachmentFromBytes(name, bytes, mime);
    pendingAttachments.update((list) => [...list, attachment]);
    return true;
  } catch (error) {
    chatError.set(messageOf(error));
    return false;
  }
}

export async function pickAttachment() {
  try {
    chatError.set("");
    const picked = await pickImport({
      title: "添加附件",
      filters: [fileFilter("attachment")],
    });
    if (!picked) return;
    await attachPendingBytes(picked.name, picked.bytes);
  } catch (error) {
    chatError.set(`添加附件失败：${messageOf(error)}`);
  }
}

export function removePendingAttachment(id: string) {
  pendingAttachments.update((list) =>
    list.filter((attachment) => attachment.id !== id),
  );
}

export async function removeMessageAttachment(
  character: CharacterItem,
  file: string,
  index: number,
  attachmentId: string,
) {
  if (sending()) return;
  try {
    chatError.set("");
    notice.set("");
    const chat = JSON.parse(
      await Tavern.removeMessageAttachment(
        characterId(character),
        file,
        index,
        attachmentId,
      ),
    ) as ChatData;
    contextStats.set(null);
    currentChat.set(chat);
    await refreshChatList(character);
    notice.set("已移除附件");
  } catch (error) {
    chatError.set(`移除附件失败：${messageOf(error)}`);
  }
}

export async function addMessageAttachment(
  character: CharacterItem,
  file: string,
  index: number,
  attachment: MessageAttachment,
) {
  if (sending()) return;
  try {
    chatError.set("");
    notice.set("");
    const chat = JSON.parse(
      await Tavern.addMessageAttachment(
        characterId(character),
        file,
        index,
        JSON.stringify(attachment),
      ),
    ) as ChatData;
    contextStats.set(null);
    currentChat.set(chat);
    await refreshChatList(character);
    notice.set("已添加附件");
  } catch (error) {
    chatError.set(`添加附件失败：${messageOf(error)}`);
  }
}

export async function translateMessage(
  character: CharacterItem,
  file: string,
  index: number,
) {
  if (sending() || translatingMessageIndex() >= 0) return;
  try {
    translatingMessageIndex.set(index);
    chatError.set("");
    notice.set("");
    const language = preferences().translation_target_language.trim();
    const chat = JSON.parse(
      await Tavern.translateMessage(
        characterId(character),
        file,
        index,
        language,
      ),
    ) as ChatData;
    contextStats.set(null);
    currentChat.set(chat);
    await refreshChatList(character);
    notice.set("消息已翻译");
  } catch (error) {
    chatError.set(`翻译失败：${messageOf(error)}`);
  } finally {
    translatingMessageIndex.set(-1);
  }
}

export async function clearMessageTranslation(
  character: CharacterItem,
  file: string,
  index: number,
) {
  if (sending()) return;
  try {
    chatError.set("");
    notice.set("");
    const chat = JSON.parse(
      await Tavern.clearMessageTranslation(characterId(character), file, index),
    ) as ChatData;
    contextStats.set(null);
    currentChat.set(chat);
    await refreshChatList(character);
    notice.set("已移除译文");
  } catch (error) {
    chatError.set(`移除译文失败：${messageOf(error)}`);
  }
}

export async function sendMessage() {
  const character = selected();
  const chat = currentChat();
  const text = draft().trim();
  const attachments = pendingAttachments();
  if (!character || !chat || sending()) return;
  if (!text && attachments.length === 0) return;
  const cfg = config();
  if (!cfg.base_url || !cfg.model) {
    chatError.set("请先在设置中配置模型接口");
    openSettings("model");
    return;
  }
  draft.set("");
  pendingAttachments.set([]);
  const file = chat.file_name;
  const group = groupForCharacter(character);
  await runGeneration(
    character,
    file,
    () =>
      group
        ? Tavern.sendGroupMessage(group.id, file, text, "")
        : attachments.length > 0
          ? Tavern.sendMessageWithAttachments(
              characterId(character),
              file,
              text,
              JSON.stringify(attachments),
            )
          : Tavern.sendMessage(characterId(character), file, text),
    () => reloadChat(character, file),
    "send",
  );
}

export async function regenerateReply() {
  const character = selected();
  const chat = currentChat();
  if (!character || !chat || sending()) return;
  const cfg = config();
  if (!cfg.base_url || !cfg.model) {
    chatError.set("请先在设置中配置模型接口");
    openSettings("model");
    return;
  }
  const file = chat.file_name;
  const last = chat.messages[chat.messages.length - 1];
  const group = groupForCharacter(character);
  await runGeneration(
    character,
    file,
    () =>
      group
        ? Tavern.regenerateGroupReply(group.id, file, "")
        : Tavern.regenerateReply(characterId(character), file),
    undefined,
    "regenerate",
    last && !last.is_user ? chat.messages.length - 1 : -1,
  );
}

export async function continueReply() {
  const character = selected();
  const chat = currentChat();
  if (!character || !chat || sending()) return;
  const cfg = config();
  if (!cfg.base_url || !cfg.model) {
    chatError.set("请先在设置中配置模型接口");
    openSettings("model");
    return;
  }
  const file = chat.file_name;
  const targetIndex = chat.continuation_target_index ?? -1;
  const group = groupForCharacter(character);
  await runGeneration(
    character,
    file,
    () =>
      group
        ? Tavern.continueGroupReply(group.id, file, "")
        : Tavern.continueReply(characterId(character), file),
    undefined,
    "continue",
    targetIndex,
  );
}

export async function impersonateReply() {
  const character = selected();
  const chat = currentChat();
  if (!character || !chat || sending()) return;
  const cfg = config();
  if (!cfg.base_url || !cfg.model) {
    chatError.set("请先在设置中配置模型接口");
    openSettings("model");
    return;
  }
  const file = chat.file_name;
  await runGeneration(
    character,
    file,
    () => Tavern.impersonateReply(characterId(character), file),
    undefined,
    "impersonate",
  );
}

export async function nudgeReply() {
  const character = selected();
  const chat = currentChat();
  if (!character || !chat || sending()) return;
  const cfg = config();
  if (!cfg.base_url || !cfg.model) {
    chatError.set("请先在设置中配置模型接口");
    openSettings("model");
    return;
  }
  const file = chat.file_name;
  await runGeneration(
    character,
    file,
    () => Tavern.nudgeReply(characterId(character), file),
    () => reloadChat(character, file),
    "nudge",
  );
}

export async function cancelGeneration() {
  const id = streamId();
  if (!id) return;
  try {
    await Tavern.cancelGeneration(id);
  } catch (error) {
    chatError.set(`停止失败：${messageOf(error)}`);
  }
}

export async function loadPromptPreview(): Promise<PromptPreviewMessage[] | null> {
  const character = selected();
  const chat = currentChat();
  if (!character || !chat) return null;
  const raw = await Tavern.previewPrompt(characterId(character), chat.file_name);
  return JSON.parse(raw) as PromptPreviewMessage[];
}

export async function addChatSystemMessage(
  name: string,
  text: string,
): Promise<boolean> {
  const character = selected();
  const chat = currentChat();
  if (!character || !chat) return false;
  try {
    chatError.set("");
    notice.set("");
    const updated = JSON.parse(
      await Tavern.addChatMessage(
        characterId(character),
        chat.file_name,
        name,
        false,
        true,
        text,
      ),
    ) as ChatData;
    contextStats.set(null);
    currentChat.set(updated);
    await refreshChatList(character);
    return true;
  } catch (error) {
    chatError.set(`添加消息失败：${messageOf(error)}`);
    return false;
  }
}

export async function saveChatSummary(text: string): Promise<boolean> {
  const character = selected();
  const chat = currentChat();
  if (!character || !chat) return false;
  try {
    chatError.set("");
    notice.set("");
    const updated = JSON.parse(
      await Tavern.setChatSummary(characterId(character), chat.file_name, text),
    ) as ChatData;
    contextStats.set(null);
    currentChat.set(updated);
    notice.set(text.trim() ? "摘要已保存" : "摘要已清除");
    return true;
  } catch (error) {
    chatError.set(`保存摘要失败：${messageOf(error)}`);
    return false;
  }
}

export async function clearChatSummary(): Promise<boolean> {
  const character = selected();
  const chat = currentChat();
  if (!character || !chat) return false;
  try {
    chatError.set("");
    notice.set("");
    const updated = JSON.parse(
      await Tavern.clearChatSummary(characterId(character), chat.file_name),
    ) as ChatData;
    contextStats.set(null);
    currentChat.set(updated);
    notice.set("摘要已清除");
    return true;
  } catch (error) {
    chatError.set(`清除摘要失败：${messageOf(error)}`);
    return false;
  }
}

export async function summarizeChatWithModel(): Promise<boolean> {
  const character = selected();
  const chat = currentChat();
  if (!character || !chat) return false;
  const cfg = config();
  if (!cfg.base_url.trim() || !cfg.model.trim()) {
    chatError.set("请先在设置中配置模型接口");
    return false;
  }
  try {
    chatError.set("");
    notice.set("");
    const updated = JSON.parse(
      await Tavern.summarizeChat(characterId(character), chat.file_name),
    ) as ChatData;
    contextStats.set(null);
    currentChat.set(updated);
    notice.set("摘要已生成");
    return true;
  } catch (error) {
    chatError.set(`生成摘要失败：${messageOf(error)}`);
    return false;
  }
}

export async function loadChatCheckpoints(): Promise<ChatCheckpointItem[]> {
  const character = selected();
  const chat = currentChat();
  if (!character || !chat) return [];
  return JSON.parse(
    await Tavern.listChatCheckpoints(characterId(character), chat.file_name),
  ) as ChatCheckpointItem[];
}

export async function saveChatCheckpoint(
  name: string,
  position: number,
): Promise<ChatCheckpointItem[] | null> {
  const character = selected();
  const chat = currentChat();
  if (!character || !chat) return null;
  try {
    chatError.set("");
    notice.set("");
    const raw = await Tavern.saveChatCheckpoint(
      characterId(character),
      chat.file_name,
      name,
      position,
    );
    const list = JSON.parse(raw) as ChatCheckpointItem[];
    notice.set("检查点已保存");
    return list;
  } catch (error) {
    chatError.set(`保存检查点失败：${messageOf(error)}`);
    return null;
  }
}

export async function restoreChatCheckpoint(id: string): Promise<boolean> {
  const character = selected();
  const chat = currentChat();
  if (!character || !chat) return false;
  try {
    chatError.set("");
    notice.set("");
    const restored = JSON.parse(
      await Tavern.restoreChatCheckpoint(
        characterId(character),
        chat.file_name,
        id,
      ),
    ) as ChatData;
    deletedMessage.set(null);
    contextStats.set(null);
    currentChat.set(restored);
    await refreshChatList(character);
    notice.set("已恢复检查点（已自动保存恢复前备份）");
    return true;
  } catch (error) {
    chatError.set(`恢复检查点失败：${messageOf(error)}`);
    return false;
  }
}

export async function deleteChatCheckpoint(
  id: string,
): Promise<ChatCheckpointItem[] | null> {
  const character = selected();
  const chat = currentChat();
  if (!character || !chat) return null;
  try {
    chatError.set("");
    notice.set("");
    const raw = await Tavern.deleteChatCheckpoint(
      characterId(character),
      chat.file_name,
      id,
    );
    const list = JSON.parse(raw) as ChatCheckpointItem[];
    notice.set("检查点已删除");
    return list;
  } catch (error) {
    chatError.set(`删除检查点失败：${messageOf(error)}`);
    return null;
  }
}

export async function setChatVariable(
  name: string,
  value: string,
): Promise<boolean> {
  const character = selected();
  const chat = currentChat();
  if (!character || !chat) return false;
  try {
    chatError.set("");
    const updated = JSON.parse(
      await Tavern.setChatVariable(
        characterId(character),
        chat.file_name,
        name,
        value,
      ),
    ) as ChatData;
    currentChat.set(updated);
    return true;
  } catch (error) {
    chatError.set(`设置变量失败：${messageOf(error)}`);
    return false;
  }
}

export async function clearChatVariables(): Promise<boolean> {
  const character = selected();
  const chat = currentChat();
  if (!character || !chat) return false;
  try {
    chatError.set("");
    const updated = JSON.parse(
      await Tavern.clearChatVariables(characterId(character), chat.file_name),
    ) as ChatData;
    currentChat.set(updated);
    return true;
  } catch (error) {
    chatError.set(`清空变量失败：${messageOf(error)}`);
    return false;
  }
}

export async function setGlobalVariable(
  name: string,
  value: string,
): Promise<boolean> {
  try {
    chatError.set("");
    const updated = JSON.parse(
      await Tavern.setGlobalVariable(name, value),
    ) as LlmConfigInfo;
    config.set(updated);
    return true;
  } catch (error) {
    chatError.set(`设置全局变量失败：${messageOf(error)}`);
    return false;
  }
}

export async function clearGlobalVariable(name: string): Promise<boolean> {
  try {
    chatError.set("");
    const updated = JSON.parse(
      await Tavern.clearGlobalVariable(name),
    ) as LlmConfigInfo;
    config.set(updated);
    return true;
  } catch (error) {
    chatError.set(`清除全局变量失败：${messageOf(error)}`);
    return false;
  }
}

export function characterFieldsOf(character: CharacterItem): CharacterFields {
  return {
    name: character.name,
    description: character.description,
    personality: character.personality,
    scenario: character.scenario,
    first_mes: character.first_mes,
    mes_example: character.mes_example,
    system_prompt: character.system_prompt,
    post_history_instructions: character.post_history_instructions,
    creator_notes: character.creator_notes,
    tags: [...(character.tags ?? [])],
    alternate_greetings: [...(character.alternate_greetings ?? [])],
    fav: character.fav === true,
    nickname: character.nickname ?? "",
    group_only_greetings: [...(character.group_only_greetings ?? [])],
  };
}

export async function toggleCharacterFavorite(
  character: CharacterItem,
): Promise<boolean> {
  const fields = characterFieldsOf(character);
  fields.fav = !(character.fav === true);
  const ok = await updateCharacter(character, fields);
  if (ok) {
    notice.set(fields.fav ? `已收藏角色：${character.name}` : `已取消收藏：${character.name}`);
  }
  return ok;
}

export async function exportWorldBook(book: WorldBookItem): Promise<boolean> {
  try {
    worldError.set("");
    worldNotice.set("");
    const content = await Tavern.exportWorldBook(book.file_id);
    await Clipboard.writeText(content);
    worldNotice.set(`世界书已导出到剪贴板：${book.name || book.file_id}`);
    return true;
  } catch (error) {
    worldError.set(`导出世界书失败：${messageOf(error)}`);
    return false;
  }
}

export async function loadPromptPreviewDetail(): Promise<PromptPreviewDetail | null> {
  const character = selected();
  const chat = currentChat();
  if (!character || !chat) return null;
  const raw = await Tavern.previewPromptDetail(
    characterId(character),
    chat.file_name,
  );
  return JSON.parse(raw) as PromptPreviewDetail;
}

export async function refreshConfigFromNative(): Promise<LlmConfigInfo> {
  const cfg = JSON.parse(await Tavern.getConfig()) as LlmConfigInfo;
  config.set(cfg);
  activePromptPresetId.set(cfg.active_prompt_preset_id ?? null);
  return cfg;
}

export async function loadPersonas(): Promise<PersonaLibrary> {
  const raw = await Tavern.listPersonas();
  return JSON.parse(raw) as PersonaLibrary;
}

export async function savePersona(
  persona: Partial<Persona> & { user_name?: string; persona?: string },
): Promise<PersonaLibrary> {
  const raw = await Tavern.savePersona(JSON.stringify(persona));
  const library = JSON.parse(raw) as PersonaLibrary;
  await refreshConfigFromNative();
  return library;
}

export async function setActivePersona(personaId: string): Promise<PersonaLibrary> {
  const raw = await Tavern.setActivePersona(personaId);
  const library = JSON.parse(raw) as PersonaLibrary;
  await refreshConfigFromNative();
  return library;
}

export async function deletePersona(personaId: string): Promise<PersonaLibrary> {
  const raw = await Tavern.deletePersona(personaId);
  const library = JSON.parse(raw) as PersonaLibrary;
  await refreshConfigFromNative();
  return library;
}

export type ConnectionProfileInput = Partial<ConnectionProfile> & {
  api_key?: string;
};

export async function saveConnectionProfile(
  profile: ConnectionProfileInput,
): Promise<LlmConfigInfo> {
  const updated = JSON.parse(
    await Tavern.saveConnectionProfile(JSON.stringify(profile)),
  ) as LlmConfigInfo;
  config.set(updated);
  activePromptPresetId.set(updated.active_prompt_preset_id ?? null);
  return updated;
}

export async function activateConnectionProfile(
  profileId: string,
): Promise<LlmConfigInfo> {
  const updated = JSON.parse(
    await Tavern.activateConnectionProfile(profileId),
  ) as LlmConfigInfo;
  config.set(updated);
  activePromptPresetId.set(updated.active_prompt_preset_id ?? null);
  return updated;
}

export async function renameConnectionProfile(
  profileId: string,
  name: string,
): Promise<LlmConfigInfo> {
  const updated = JSON.parse(
    await Tavern.renameConnectionProfile(profileId, name),
  ) as LlmConfigInfo;
  config.set(updated);
  return updated;
}

export async function deleteConnectionProfile(
  profileId: string,
): Promise<LlmConfigInfo> {
  const updated = JSON.parse(
    await Tavern.deleteConnectionProfile(profileId),
  ) as LlmConfigInfo;
  config.set(updated);
  activePromptPresetId.set(updated.active_prompt_preset_id ?? null);
  return updated;
}

export async function loadChatBindings(): Promise<ChatBindingsView | null> {
  const character = selected();
  const chat = currentChat();
  if (!character || !chat) {
    chatBindings.set(null);
    return null;
  }
  const raw = await Tavern.getChatBindings(characterId(character), chat.file_name);
  const view = JSON.parse(raw) as ChatBindingsView;
  chatBindings.set(view);
  return view;
}

export async function updateChatBindings(
  patch: Record<string, unknown>,
): Promise<ChatBindingsView | null> {
  const character = selected();
  const chat = currentChat();
  if (!character || !chat) return null;
  const raw = await Tavern.saveChatBindings(
    characterId(character),
    chat.file_name,
    JSON.stringify(patch),
  );
  const view = JSON.parse(raw) as ChatBindingsView;
  chatBindings.set(view);
  return view;
}

export async function exportChatLore() {
  const character = selected();
  const chat = currentChat();
  if (!character || !chat) return;
  try {
    chatError.set("");
    notice.set("");
    const content = await Tavern.exportChatLore(characterId(character), chat.file_name);
    await Clipboard.writeText(content);
    notice.set("聊天世界书已导出到剪贴板");
  } catch (error) {
    chatError.set(`导出聊天世界书失败：${messageOf(error)}`);
  }
}

export async function importChatLore() {
  const character = selected();
  const chat = currentChat();
  if (!character || !chat) return;
  try {
    chatError.set("");
    notice.set("");
    const picked = await pickImport({
      title: "导入聊天世界书",
      filters: [fileFilter("world_book")],
    });
    if (!picked) return;
    const raw = await Tavern.importChatLore(
      characterId(character),
      chat.file_name,
      picked.name,
      picked.bytes,
    );
    const view = JSON.parse(raw) as ChatBindingsView;
    chatBindings.set(view);
    const list = JSON.parse(await Tavern.listWorldBooks()) as WorldBookItem[];
    worldBooks.set(list);
    notice.set(`已导入聊天世界书：${view.chat_lore ?? picked.name}`);
  } catch (error) {
    chatError.set(`导入聊天世界书失败：${messageOf(error)}`);
  }
}

export async function loadPromptPresets(): Promise<PromptPresetLibrary> {
  try {
    promptPresetsLoading.set(true);
    promptPresetsError.set("");
    const library = JSON.parse(
      await Tavern.listPromptPresets(),
    ) as PromptPresetLibrary;
    const presets = library.presets ?? [];
    const activeId = library.active_id ?? null;
    promptPresets.set(presets);
    activePromptPresetId.set(activeId);
    const active = presets.find((preset) => preset.id === activeId) ?? null;
    config.set({
      ...config(),
      prompt_preset: active,
      active_prompt_preset_id: activeId,
    });
    return { active_id: activeId, presets };
  } catch (error) {
    promptPresetsError.set(`读取提示词预设失败：${messageOf(error)}`);
    return { active_id: null, presets: [] };
  } finally {
    promptPresetsLoading.set(false);
  }
}

export async function savePromptPreset(
  preset: PromptPreset | null,
): Promise<PromptPresetRecord | null> {
  const payload = preset === null ? "null" : JSON.stringify(preset);
  const raw = await Tavern.savePromptPreset(payload);
  const saved = raw === "null" ? null : (JSON.parse(raw) as PromptPresetRecord);
  config.set({
    ...config(),
    prompt_preset: saved,
    active_prompt_preset_id: saved?.id ?? null,
  });
  await loadPromptPresets();
  return saved;
}

export async function setActivePromptPreset(
  presetId: string,
): Promise<PromptPresetRecord | null> {
  const raw = await Tavern.setActivePromptPreset(presetId);
  const record =
    raw === "null" ? null : (JSON.parse(raw) as PromptPresetRecord);
  config.set({
    ...config(),
    prompt_preset: record,
    active_prompt_preset_id: record?.id ?? null,
  });
  await loadPromptPresets();
  return record;
}

export async function deletePromptPreset(
  presetId: string,
): Promise<PromptPresetLibrary> {
  const raw = await Tavern.deletePromptPreset(presetId);
  const library = JSON.parse(raw) as PromptPresetLibrary;
  const presets = library.presets ?? [];
  const activeId = library.active_id ?? null;
  promptPresets.set(presets);
  activePromptPresetId.set(activeId);
  const active = presets.find((preset) => preset.id === activeId) ?? null;
  config.set({
    ...config(),
    prompt_preset: active,
    active_prompt_preset_id: activeId,
  });
  return { active_id: activeId, presets };
}

export async function saveWorldInfoSettings(
  patch: Partial<WorldInfoSettings>,
): Promise<WorldInfoSettings> {
  const raw = await Tavern.saveWorldInfoSettings(JSON.stringify(patch));
  const saved = JSON.parse(raw) as WorldInfoSettings;
  config.set({ ...config(), world_info: saved });
  return saved;
}

export async function runWorldScan(
  fileId: string,
  scanText: string,
  settings?: Partial<WorldInfoSettings>,
): Promise<WorldActivation> {
  const raw = settings
    ? await Tavern.scanWorldInfoWithSettings(
        fileId,
        scanText,
        JSON.stringify(settings),
      )
    : await Tavern.scanWorldInfo(fileId, scanText);
  return JSON.parse(raw) as WorldActivation;
}

export async function loadWorldBooks(selectName?: string) {
  try {
    worldError.set("");
    worldLoading.set(true);
    const list = JSON.parse(await Tavern.listWorldBooks()) as WorldBookItem[];
    worldBooks.set(list);
    const wanted = selectName
      ? list.find(
          (book) => book.file_id === selectName || book.name === selectName,
        )
      : undefined;
    const current = list.find((book) => book.file_id === selectedBookName());
    const target = wanted ?? current ?? list[0];
    if (target) {
      await openWorldBook(target);
    } else {
      selectedBookName.set("");
      worldEntries.set([]);
    }
  } catch (error) {
    worldError.set(`读取世界书列表失败：${messageOf(error)}`);
  } finally {
    worldLoading.set(false);
  }
}

async function reloadWorldEntries(fileId: string) {
  const raw = await Tavern.readWorldBook(fileId);
  worldEntries.set(
    JSON.parse(await Tavern.parseWorldEntries(raw)) as WorldEntryItem[],
  );
}

export async function openWorldBook(book: WorldBookItem) {
  try {
    worldError.set("");
    selectedBookName.set(book.file_id);
    await reloadWorldEntries(book.file_id);
  } catch (error) {
    worldError.set(`读取世界书失败：${messageOf(error)}`);
    worldEntries.set([]);
  }
}

export async function importWorldBook() {
  try {
    worldError.set("");
    worldNotice.set("");
    const picked = await pickImport({
      title: "导入世界书",
      filters: [fileFilter("world_book")],
    });
    if (!picked) return;
    const result = JSON.parse(
      await Tavern.importWorldBook(picked.name, picked.bytes),
    ) as { name: string };
    await loadWorldBooks(result.name);
    worldNotice.set(`已导入世界书：${result.name}`);
  } catch (error) {
    worldError.set(`导入世界书失败：${messageOf(error)}`);
  }
}

export async function deleteWorldBook(book: WorldBookItem) {
  try {
    worldError.set("");
    worldNotice.set("");
    await Tavern.deleteWorldBook(book.file_id);
    if (selectedBookName() === book.file_id) {
      selectedBookName.set("");
      worldEntries.set([]);
    }
    if (config().active_world_books.includes(book.file_id)) {
      const remaining = config().active_world_books.filter(
        (name) => name !== book.file_id,
      );
      await saveOptions({ active_world_books: remaining });
    }
    await loadWorldBooks();
    worldNotice.set(`已删除世界书：${book.name}`);
  } catch (error) {
    worldError.set(`删除世界书失败：${messageOf(error)}`);
  }
}

export async function saveWorldEntry(
  fileId: string,
  entryId: string,
  patch: WorldEntryPatch,
) {
  try {
    worldError.set("");
    worldNotice.set("");
    await Tavern.saveWorldEntry(fileId, entryId, JSON.stringify(patch));
    await reloadWorldEntries(fileId);
    worldNotice.set("条目已保存");
  } catch (error) {
    worldError.set(`保存条目失败：${messageOf(error)}`);
  }
}

export async function addWorldEntry(fileId: string, patch: WorldEntryPatch) {
  try {
    worldError.set("");
    worldNotice.set("");
    await Tavern.addWorldEntry(fileId, JSON.stringify(patch));
    await reloadWorldEntries(fileId);
    worldNotice.set("条目已添加");
  } catch (error) {
    worldError.set(`添加条目失败：${messageOf(error)}`);
  }
}

export async function deleteWorldEntry(fileId: string, entryId: string) {
  try {
    worldError.set("");
    worldNotice.set("");
    await Tavern.deleteWorldEntry(fileId, entryId);
    await reloadWorldEntries(fileId);
    worldNotice.set("条目已删除");
  } catch (error) {
    worldError.set(`删除条目失败：${messageOf(error)}`);
  }
}
