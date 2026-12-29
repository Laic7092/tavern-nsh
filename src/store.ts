import { batch, Clipboard, computed, host, signal, type Signal } from "nsh";
import { createNavStack } from "nsh/base";
import { Tavern } from "tavern-nsh-native";
import { pickImport } from "./filePicker";
import { fileFilter, fileStem } from "./fileFormats";
import { isCompact } from "./adaptation";
import { invalidateAvatarCache } from "./avatarCache";
import { loadCharacterSprites } from "./sprites";
import { createAttachmentFromBytes } from "./attachments";
import { loadMediaSettings } from "./media";
import { loadPreferences, preferences } from "./preferences";
import { messageOf } from "./errors";
import { confirmDelete } from "./components/ui";
import { ROXY_TOOLS } from "./roxyTools";
import {
  appendLiveTranscriptRow,
  createLiveMessageRow,
  createLiveReasoningRow,
  createLiveToolRow,
  type MessageRowData,
  type ReasoningRowHandle,
  type TextRowHandle,
  type ToolRowHandle,
} from "./chatTranscript";
import {
  BUILTIN_ASSISTANT_CARD_BASE,
  BUILTIN_ASSISTANT_FIELDS,
  BUILTIN_ASSISTANT_NAME,
  BUILTIN_ASSISTANT_SHARED_RULES,
  BUILTIN_ASSISTANTS,
  BUILTIN_EMOTION_TAG_RULE,
  NYX_TOOL_RULES,
  type BuiltinAssistantDef,
  builtinAssistantByKey,
  builtinAssistantForCharacter,
  builtinAssistantForManual,
  builtinAssistantForPresetName,
  isBuiltinAssistantCharacter,
  isBuiltinAssistantManualBook,
  isBuiltinAssistantPresetName,
  isBuiltinAssistantShellCharacter,
  isRoxyCharacter,
  NYX_MANUAL_NAME,
  ROXY_ASSISTANT,
  ROXY_CHARACTER_BOOK,
} from "./roxy";
export { messageOf };
import type { AdvancedConfigPatch, CharacterFields, CharacterItem, ChatBindingsView, ChatCheckpointItem, ChatData, ChatItem, ChatMessage, ConnectionProfile, ContextStats, DeletedMessageSnapshot, GenerationChunk, GenerationEvent, GroupInfo, ImportCharacterResult, LlmConfigInfo, MessageAttachment, MessageVisibility, ModelSettingsPatch, Persona, PersonaLibrary, PromptDefaults, PromptLayer, PromptPreset, PromptPresetLibrary, PromptPresetRecord, PromptPreviewDetail, PromptPreviewMessage, ProviderCatalog, ProviderConfigPatch, ProviderModelList, ProviderProbeRequest, WorldActivation, WorldBookItem, WorldEntryItem, WorldEntryPatch, WorldInfoSettings } from "./types";

export type PanelSection =
  | "ai-config"
  | "api-connections"
  | "ai-format"
  | "worldinfo"
  | "user-settings"
  | "backgrounds"
  | "extensions"
  | "persona"
  | "characters";
export type Page = "chat" | "panel";
export type ChatRoute = "list" | "chat" | "context" | "checkpoints";
export type CharacterPanelRoute =
  | { kind: "list" }
  | { kind: "detail" }
  | { kind: "edit" }
  | { kind: "book" }
  | { kind: "group"; groupId: string | null };
/** Navigation stack for the character section, shared with external deep links. */
export const charactersPanelStack = createNavStack<CharacterPanelRoute>(
  isCompact() ? [{ kind: "list" }] : [{ kind: "detail" }],
);
export const chatStack = createNavStack<ChatRoute>(
  isCompact() ? ["list"] : ["chat"],
);
/** Whether a conversation or its context page is open above the compact chat list. */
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
 * The panel is the single destination for assets and settings. Chat, search
 * and manage are ordinary routes in one NavStack, so going back is a pop and
 * pages below keep their state while they stay in the stack.
 */
export type AppRoute =
  | { kind: "chat" }
  | { kind: "panel" };
export const appStack = createNavStack<AppRoute>([{ kind: "chat" }]);
export const page = computed<Page>(() => {
  const top = appStack.routes()[appStack.routes().length - 1];
  return top?.kind ?? "chat";
});
export function goToChat() {
  const routes = appStack.routes();
  if (routes.length === 1 && routes[0].kind === "chat") return;
  appStack.popToRoot();
}
export function closeOverlay() {
  if (!isCompact()) {
    goToChat();
    return;
  }
  if (appStack.routes().length > 1) appStack.pop();
}

/** Currently selected panel section, shared by desktop sidebar and compact pages. */
export const panelSection = signal<PanelSection>("characters");
function setPanelSection(
  section: PanelSection,
  preserveCharacterDetail = false,
) {
  panelSection.set(section);
  if (section === "characters" && !preserveCharacterDetail) {
    if (isCompact()) {
      charactersPanelStack.setRoutes([{ kind: "list" }]);
    } else {
      charactersPanelStack.setRoutes([{ kind: "detail" }]);
      const target = selected() ?? characters()[0] ?? null;
      if (target) void showCharacterDetail(target);
    }
  }
}
function routeToPanel(_section: PanelSection) {
  const top = appStack.routes()[appStack.routes().length - 1];
  if (top?.kind === "panel") return;
  appStack.push({ kind: "panel" });
}
/** Switch the panel section without leaving the panel. */
export function selectPanelSection(section: PanelSection) {
  setPanelSection(section);
  routeToPanel(section);
}
export function openPanelSection(section: PanelSection) {
  setPanelSection(section);
  routeToPanel(section);
}
/** Open the panel on its current/default section. */
export function openPanel(section?: PanelSection) {
  if (section) {
    openPanelSection(section);
    return;
  }
  const current = panelSection();
  setPanelSection(current, false);
  routeToPanel(current);
}
/** Open the characters section on a character detail. */
export function openCharacterDetail(character?: CharacterItem | null) {
  const target = character ?? selected() ?? characters()[0] ?? null;
  if (!target) {
    openPanelSection("characters");
    return;
  }
  characterDetail.set(target);
  setPanelSection("characters", true);
  charactersPanelStack.setRoutes(
    isCompact() ? [{ kind: "list" }, { kind: "detail" }] : [{ kind: "detail" }],
  );
  routeToPanel("characters");
  void showCharacterDetail(target);
}

export const ready = signal(false);
export const dataRoot = signal("");
export const characters = signal<CharacterItem[]>([]);
export const builtinAssistantCharacter = computed(
  () =>
    characters().find((character) => isBuiltinAssistantShellCharacter(character)) ??
    characters().find((character) => isBuiltinAssistantCharacter(character)) ??
    null,
);
export const builtinAssistantModeKey = signal<string>("roxy");
export const characterDetail = signal<CharacterItem | null>(null);
export const selected = signal<CharacterItem | null>(null);
export const activeBuiltinAssistantMode = computed<BuiltinAssistantDef | null>(
  () => {
    if (!isBuiltinAssistantCharacter(selected())) return null;
    return builtinAssistantByKey(builtinAssistantModeKey()) ?? ROXY_ASSISTANT;
  },
);
export const chats = signal<ChatItem[]>([]);
export const currentChat = signal<ChatData | null>(null);
export const draft = signal("");
export type GenerationAction =
  | "send"
  | "regenerate"
  | "continue"
  | "impersonate"
  | "nudge";
export interface ChatRunState {
  key: string;
  character: CharacterItem;
  file: string;
  streamId: Signal<string>;
  action: GenerationAction | "";
  targetIndex: Signal<number>;
  active: Signal<boolean>;
  text: Signal<string>;
  status: Signal<string>;
  startedAt: number;
  /** Live transcript rows owned by this run, in chronological order. */
  liveRows: MessageRowData[];
  /** Active streaming block id -> row handle. */
  blockRows: Map<string, MessageRowData>;
  /** Tool call id -> tool row handle. */
  toolRows: Map<string, ToolRowHandle>;
  /** Next persisted transcript entry index occupied by live entries. */
  entryIndex: number;
}

const chatRunMap = new Map<string, ChatRunState>();
const runsVersion = signal(0);

function notifyRunsChanged() {
  runsVersion.update((value) => value + 1);
}

export function chatRunKey(character: CharacterItem, file: string): string {
  return `${character.avatar}:${file}`;
}

export function runForChat(
  character: CharacterItem,
  file: string,
): ChatRunState | null {
  return chatRunMap.get(chatRunKey(character, file)) ?? null;
}

export function hasActiveChatRun(
  character: CharacterItem,
  file: string,
): boolean {
  runsVersion();
  return chatRunMap.has(chatRunKey(character, file));
}

export function liveRowsForCurrentChat(
  character: CharacterItem,
  file: string,
): MessageRowData[] {
  return runForChat(character, file)?.liveRows ?? [];
}

function setChatRun(character: CharacterItem, file: string, run: ChatRunState) {
  chatRunMap.set(chatRunKey(character, file), run);
  notifyRunsChanged();
}

function removeChatRun(character: CharacterItem, file: string) {
  const key = chatRunKey(character, file);
  if (chatRunMap.delete(key)) notifyRunsChanged();
}

function isCurrentChat(character: CharacterItem, file: string): boolean {
  return (
    selected()?.avatar === character.avatar &&
    currentChat()?.file_name === file
  );
}

const currentChatRun = computed<ChatRunState | null>(() => {
  runsVersion();
  const character = selected();
  const chat = currentChat();
  if (!character || !chat) return null;
  return chatRunMap.get(chatRunKey(character, chat.file_name)) ?? null;
});

export const sending = computed(() => currentChatRun()?.active() === true);
export const streamingText = computed(() => currentChatRun()?.text() ?? "");
export const generationStatus = computed(() => currentChatRun()?.status() ?? "");
export const generationStartedAt = computed(
  () => currentChatRun()?.startedAt ?? 0,
);
export const streamId = computed(() => currentChatRun()?.streamId() ?? "");
export const generationAction = computed<GenerationAction | "">(
  () => currentChatRun()?.action ?? "",
);
export const generationTargetIndex = computed(
  () => currentChatRun()?.targetIndex() ?? -1,
);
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
/** Bumped when a chat binding is saved so gallery cards reload their context info. */
export const chatBindingsRevision = signal(0);
export const selectedBookName = signal("");
export const worldEntries = signal<WorldEntryItem[]>([]);
export const worldError = signal("");
export const worldNotice = signal("");
export const worldLoading = signal(false);

export function characterId(character: CharacterItem): string {
  return fileStem(character.avatar);
}

function builtinAssistantName(character: CharacterItem): string {
  if (isBuiltinAssistantShellCharacter(character)) return BUILTIN_ASSISTANT_NAME;
  return builtinAssistantForCharacter(character)?.name ?? "内置助手";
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
  ...characters().filter(
    (character) => !isBuiltinAssistantCharacter(character),
  ),
  ...groups().map(groupVirtualCharacter),
]);

function sameMessageContent(
  left: ChatData["messages"][number],
  right: ChatData["messages"][number],
): boolean {
  if (left === right) return true;
  return (
    left.name === right.name &&
    left.is_user === right.is_user &&
    left.is_system === right.is_system &&
    left.mes === right.mes &&
    left.send_date === right.send_date &&
    left.visibility === right.visibility &&
    left.prompt_visible === right.prompt_visible &&
    left.display_visible === right.display_visible &&
    left.display_placement === right.display_placement &&
    left.display_depth === right.display_depth &&
    left.entry_type === right.entry_type &&
    left.tool_call_id === right.tool_call_id &&
    left.tool_name === right.tool_name &&
    left.arguments === right.arguments &&
    left.content === right.content &&
    left.ok === right.ok &&
    left.streaming === right.streaming &&
    JSON.stringify(left.extra ?? null) === JSON.stringify(right.extra ?? null)
  );
}

/** Reloading a chat replaces the whole JSON object; keep unchanged message
 * objects so existing rows stay stable while a reply streams in. */
function setCurrentChat(next: ChatData) {
  const previous = currentChat();
  if (!previous) {
    currentChat.set(next);
    return;
  }
  const previousMessages = previous.messages ?? [];
  const messages = next.messages.map((message, index) => {
    const old = previousMessages[index];
    return old && sameMessageContent(old, message) ? old : message;
  });
  currentChat.set({ ...next, messages });
}

/** Loads a chat for a background run. Only updates the UI if that chat is
 * still the one the user is looking at. */
async function reloadChatForRun(
  character: CharacterItem,
  file: string,
): Promise<ChatData> {
  const chat = JSON.parse(
    await Tavern.readChat(characterId(character), file),
  ) as ChatData;
  if (isCurrentChat(character, file)) {
    deletedMessage.set(null);
    contextStats.set(null);
    chatBindings.set(null);
    setCurrentChat(chat);
  }
  return chat;
}

async function reloadChat(character: CharacterItem, file: string) {
  const chat = JSON.parse(await Tavern.readChat(characterId(character), file)) as ChatData;
  deletedMessage.set(null);
  contextStats.set(null);
  chatBindings.set(null);
  setCurrentChat(chat);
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
    () => reloadChatForRun(character, chat.file_name),
    "send",
  );
}

export async function startGroupChat(group: GroupInfo) {
  const target = groupVirtualCharacter(group);
  openChatPane();
  goToChat();
  try {
    chatError.set("");
    notice.set("");
    selected.set(target);
    currentChat.set(null);
    contextStats.set(null);
    deletedMessage.set(null);
    chatBindings.set(null);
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
    await refreshChatList(target);
  } catch (error) {
    chatError.set(`创建聊天失败：${messageOf(error)}`);
  }
}

export interface CustomChatOptions {
  character: CharacterItem;
  personaId?: string | null;
  promptPresetId?: string | null;
  activeWorldBooks?: string[] | null;
  firstMessage?: string;
}

/** Assemble and open a new chat with explicit persona, preset and world book selection. */
export async function createCustomChat(options: CustomChatOptions): Promise<boolean> {
  try {
    chatError.set("");
    notice.set("");
    deletedMessage.set(null);
    contextStats.set(null);
    chatBindings.set(null);
    selected.set(options.character);
    currentChat.set(null);
    chatSearchSeq += 1;
    chatSearchResults.set([]);
    const greeting = options.firstMessage?.trim();
    await createNewChat(
      options.character,
      greeting && greeting !== "" ? greeting : undefined,
    );
    if (!currentChat()) return false;
    await updateChatBindings({
      persona_id: options.personaId || null,
      prompt_preset_id: options.promptPresetId || null,
      active_world_books:
        options.activeWorldBooks && options.activeWorldBooks.length > 0
          ? options.activeWorldBooks
          : null,
    });
    openChatPane();
    goToChat();
    return true;
  } catch (error) {
    chatError.set(`创建聊天失败：${messageOf(error)}`);
    return false;
  }
}

export async function startNewChatFor(character: CharacterItem) {
  if (isBuiltinAssistantCharacter(character)) {
    await openActiveBuiltinAssistant();
    return;
  }
  try {
    chatError.set("");
    notice.set("");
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

export async function openBuiltinAssistant(mode: BuiltinAssistantDef) {
  try {
    chatError.set("");
    const shell = await ensureBuiltinAssistantShell();
    if (!shell) return;
    const setup = await ensureBuiltinAssistantSetup(mode);
    const character = await applyBuiltinAssistantModeAvatar(mode, shell);
    await ensureBuiltinAssistantModeSprites(mode, character);
    builtinAssistantModeKey.set(mode.key);
    const file = await ensureBuiltinAssistantModeChat(mode, character, setup);
    if (selected()?.avatar !== character.avatar) {
      selected.set(character);
      currentChat.set(null);
      contextStats.set(null);
      deletedMessage.set(null);
      chatSearchSeq += 1;
      chatSearchResults.set([]);
    }
    await refreshChatList(character);
    await reloadChat(character, file);
    await ensureBuiltinAssistantChatConfigured(mode, character, file, setup);
    openChatPane();
    goToChat();
  } catch (error) {
    chatError.set(`打开内置助手失败：${messageOf(error)}`);
  }
}

export async function resetBuiltinAssistantChat(): Promise<boolean> {
  const character = selected();
  const chat = currentChat();
  const mode = activeBuiltinAssistantMode();
  if (
    !character ||
    !chat ||
    !mode ||
    !isBuiltinAssistantCharacter(character) ||
    runForChat(character, chat.file_name)
  ) {
    return false;
  }
  try {
    chatError.set("");
    notice.set("");
    chatSearchSeq += 1;
    chatSearchResults.set([]);
    removeChatRun(character, chat.file_name);
    await Tavern.deleteChat(characterId(character), chat.file_name);
    const setup = await ensureBuiltinAssistantSetup(mode);
    const file = await ensureBuiltinAssistantModeChat(mode, character, setup);
    await refreshChatList(character);
    await reloadChat(character, file);
    notice.set(`${mode.name} 的对话已重置`);
    return true;
  } catch (error) {
    chatError.set(`重置对话失败：${messageOf(error)}`);
    return false;
  }
}

export async function openActiveBuiltinAssistant() {
  await openBuiltinAssistant(builtinAssistantDefaultMode());
}

export async function openRoxyAssistant() {
  const mode = builtinAssistantByKey("roxy") ?? ROXY_ASSISTANT;
  await openBuiltinAssistant(mode);
}

export async function openChat(chat: ChatItem, target?: CharacterItem) {
  const character = target ?? selected();
  if (!character) return;
  try {
    chatError.set("");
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
  if (isBuiltinAssistantCharacter(character)) {
    chatError.set("");
    notice.set(`${builtinAssistantName(character)} 的内置对话会永久保留，不能删除。`);
    return;
  }
  if (runForChat(character, file)) {
    notice.set("该会话正在生成，请先停止再删除");
    return;
  }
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
    }
    removeChatRun(character, file);
    const list = await refreshChatList(character);
    if (isCurrent) {
      if (list.length === 0) {
        await createNewChat(character);
        return;
      }
      const next = list[0];
      if (next) await reloadChat(character, next.file_name);
    }
  } catch (error) {
    chatError.set(`删除聊天失败：${messageOf(error)}`);
  }
}

export async function renameChat(
  character: CharacterItem,
  file: string,
  newName: string,
): Promise<boolean> {
  if (isBuiltinAssistantCharacter(character)) {
    notice.set(`${builtinAssistantName(character)} 的内置对话不支持重命名。`);
    return false;
  }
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
  if (runForChat(character, file)) return;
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
  if (runForChat(character, file)) return;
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
  } catch (error) {
    chatError.set(`设置消息可见性失败：${messageOf(error)}`);
  }
}

export async function deleteMessage(
  character: CharacterItem,
  file: string,
  index: number,
) {
  if (runForChat(character, file)) return;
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
  if (runForChat(character, file)) return;
  if (isBuiltinAssistantCharacter(character)) {
    notice.set(`${builtinAssistantName(character)} 的内置对话不支持分支。`);
    return;
  }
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
  if (runForChat(character, file)) return;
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
  if (runForChat(character, file)) return;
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
  } catch (error) {
    chatError.set(`删除候选回复失败：${messageOf(error)}`);
  }
}

export async function duplicateChat(character: CharacterItem, file: string) {
  if (runForChat(character, file)) return;
  try {
    chatError.set("");
    notice.set("");
    const created = await Tavern.duplicateChat(characterId(character), file, "");
    await refreshChatList(character);
    await reloadChat(character, created);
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
  if (!target) {
    target =
      list.find((item) => !isBuiltinAssistantCharacter(item)) ?? list[0];
  }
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

export async function importPromptPreset(
  text: string,
  fallbackName: string,
): Promise<PromptPreset> {
  return JSON.parse(
    await Tavern.importPromptPreset(text, fallbackName),
  ) as PromptPreset;
}

interface BuiltinAssistantSetup {
  presetId: string | null;
}

export function builtinAssistantDefaultMode(): BuiltinAssistantDef {
  return builtinAssistantByKey(builtinAssistantModeKey()) ?? ROXY_ASSISTANT;
}

function assistantFieldsMatch(
  character: CharacterItem,
  fields: CharacterFields,
): boolean {
  return (
    character.name === fields.name &&
    character.description === fields.description &&
    character.personality === fields.personality &&
    character.scenario === fields.scenario &&
    character.first_mes === fields.first_mes &&
    character.mes_example === fields.mes_example &&
    character.system_prompt === fields.system_prompt &&
    character.post_history_instructions === fields.post_history_instructions &&
    character.creator_notes === fields.creator_notes &&
    JSON.stringify(character.tags ?? []) === JSON.stringify(fields.tags)
  );
}

async function saveBuiltinAssistantBook(character: CharacterItem): Promise<void> {
  try {
    await Tavern.saveCharacterBook(
      characterId(character),
      JSON.stringify(ROXY_CHARACTER_BOOK),
    );
  } catch {
    // Keep the card update even if the manual sync fails.
  }
}

async function ensureBuiltinAssistantShell(): Promise<CharacterItem | null> {
  try {
    const list = JSON.parse(await Tavern.listCharacters()) as CharacterItem[];
    let shell = list.find(isBuiltinAssistantShellCharacter) ?? null;
    if (!shell) {
      const legacyRoxy = list.find(isRoxyCharacter) ?? null;
      if (legacyRoxy) {
        try {
          const cardJson = await Tavern.buildCharacterCard(
            JSON.stringify(BUILTIN_ASSISTANT_FIELDS),
            JSON.stringify(BUILTIN_ASSISTANT_CARD_BASE),
          );
          shell = JSON.parse(
            await Tavern.updateCharacter(characterId(legacyRoxy), cardJson),
          ) as CharacterItem;
          await saveBuiltinAssistantBook(shell);
        } catch {
          shell = null;
        }
      }
    }
    if (!shell) {
      const cardJson = await Tavern.buildCharacterCard(
        JSON.stringify(BUILTIN_ASSISTANT_FIELDS),
        JSON.stringify(BUILTIN_ASSISTANT_CARD_BASE),
      );
      shell = JSON.parse(await Tavern.createCharacter(cardJson)) as CharacterItem;
    } else if (!assistantFieldsMatch(shell, BUILTIN_ASSISTANT_FIELDS)) {
      try {
        const cardJson = await Tavern.buildCharacterCard(
          JSON.stringify(BUILTIN_ASSISTANT_FIELDS),
          JSON.stringify(BUILTIN_ASSISTANT_CARD_BASE),
        );
        shell = JSON.parse(
          await Tavern.updateCharacter(characterId(shell), cardJson),
        ) as CharacterItem;
        await saveBuiltinAssistantBook(shell);
      } catch {
        // Keep existing card if update fails.
      }
    } else {
      await saveBuiltinAssistantBook(shell);
    }
    for (const character of list) {
      if (!isBuiltinAssistantCharacter(character)) continue;
      if (shell && characterId(character) === characterId(shell)) continue;
      try {
        await Tavern.deleteCharacter(characterId(character));
      } catch {
        // Legacy cleanup is best effort.
      }
    }
    try {
      const books = JSON.parse(await Tavern.listWorldBooks()) as WorldBookItem[];
      const legacyBook = books.find(
        (book) =>
          book.file_id === NYX_MANUAL_NAME || book.name === NYX_MANUAL_NAME,
      );
      if (legacyBook) {
        await Tavern.deleteWorldBook(legacyBook.file_id);
      }
    } catch {
      // Legacy manual cleanup is best effort.
    }
    const refreshed = JSON.parse(await Tavern.listCharacters()) as CharacterItem[];
    characters.set(refreshed);
    if (shell) {
      return (
        refreshed.find(
          (character) => characterId(character) === characterId(shell!),
        ) ?? shell
      );
    }
    return null;
  } catch (error) {
    chatError.set(`初始化内置助手失败：${messageOf(error)}`);
    return null;
  }
}

async function applyBuiltinAssistantModeAvatar(
  mode: BuiltinAssistantDef,
  character: CharacterItem,
): Promise<CharacterItem> {
  try {
    const id = characterId(character);
    const updated = JSON.parse(
      await Tavern.setCharacterAvatar(
        id,
        mode.decodeAsset(mode.assetFiles["default"]),
      ),
    ) as CharacterItem;
    invalidateAvatarCache(id);
    characters.update((list) =>
      list.map((item) => (item.avatar === updated.avatar ? updated : item)),
    );
    if (selected()?.avatar === updated.avatar) {
      selected.set(updated);
    }
    return updated;
  } catch {
    return character;
  }
}

async function ensureBuiltinAssistantModeSprites(
  mode: BuiltinAssistantDef,
  character: CharacterItem,
): Promise<void> {
  try {
    const id = characterId(character);
    const raw = await Tavern.getCharacterSprites(id);
    const library = JSON.parse(raw) as {
      default?: { name?: string } | null;
      emotions?: Record<string, { name?: string } | undefined>;
    };
    const missing = Object.entries(mode.assetFiles).filter(
      ([emotion]) => {
        const record =
          emotion === "default"
            ? library.default
            : library.emotions?.[emotion];
        return record?.name !== `${mode.assetPrefix}-${emotion}.png`;
      },
    );
    if (missing.length === 0) return;
    for (const [emotion, encoded] of missing) {
      await Tavern.importCharacterSprite(
        id,
        emotion,
        `${mode.assetPrefix}-${emotion}.png`,
        mode.decodeAsset(encoded),
      );
    }
    await loadCharacterSprites(character);
  } catch {
    // Visual assets are decorative; never block opening an assistant.
  }
}

function builtinFallbackPromptLayers(): PromptLayer[] {
  return [
    "system_prompt",
    "world_info",
    "persona",
    "description",
    "personality",
    "scenario",
    "world_info_after",
    "mes_example",
    "dynamic_world_info",
    "post_history",
  ].map((id) => ({
    id,
    enabled: true,
    role: "system",
    content: null,
    section:
      id === "dynamic_world_info" || id === "post_history"
        ? "tail"
        : "prefix",
    injection_position: null,
    injection_depth: null,
    injection_order: null,
    outlet_name: null,
  }));
}

function builtinDefaultPromptLayers(): PromptLayer[] {
  const defaults = promptDefaults()?.layers ?? [];
  return defaults.length > 0 ? defaults : builtinFallbackPromptLayers();
}

function builtinSharedRulesLayer(
  mode: BuiltinAssistantDef,
  emotionTagsEnabled: boolean,
): PromptLayer {
  const base =
    mode.key === "nyx" ? NYX_TOOL_RULES : BUILTIN_ASSISTANT_SHARED_RULES;
  const content = emotionTagsEnabled
    ? `${base}\n${BUILTIN_EMOTION_TAG_RULE}`
    : base;
  return {
    id: "builtin_shared_rules",
    enabled: true,
    role: "system",
    content,
    section: "prefix",
    injection_position: null,
    injection_depth: null,
    injection_order: null,
    outlet_name: null,
  };
}

const BUILTIN_SHARED_LAYER_IDS = [
  "persona",
  "world_info",
  "world_info_after",
  "dynamic_world_info",
  "post_history",
] as const;

const BUILTIN_CHARACTER_LAYER_IDS = new Set([
  "system_prompt",
  "description",
  "personality",
  "scenario",
  "mes_example",
]);

function builtinSharedPromptLayers(): PromptLayer[] {
  const defaults = builtinDefaultPromptLayers();
  const fallback = builtinFallbackPromptLayers();
  return BUILTIN_SHARED_LAYER_IDS.map(
    (id) =>
      defaults.find((layer) => layer.id === id) ??
      fallback.find((layer) => layer.id === id)!,
  );
}

function withBuiltinAssistantLayers(
  layers: PromptLayer[] | null,
  mode: BuiltinAssistantDef,
  emotionTagsEnabled: boolean,
): PromptLayer[] {
  const custom = (layers ?? []).filter(
    (layer) =>
      layer.id !== "builtin_mode_persona" &&
      layer.id !== "builtin_shared_rules" &&
      !BUILTIN_CHARACTER_LAYER_IDS.has(layer.id) &&
      !(BUILTIN_SHARED_LAYER_IDS as readonly string[]).includes(layer.id),
  );
  if (mode.key === "nyx") {
    return [
      ...custom,
      builtinSharedRulesLayer(mode, emotionTagsEnabled),
      ...builtinSharedPromptLayers(),
    ];
  }
  return [
    builtinSharedRulesLayer(mode, emotionTagsEnabled),
    ...custom,
    ...builtinSharedPromptLayers(),
  ];
}

async function ensureBuiltinAssistantPreset(
  mode: BuiltinAssistantDef,
): Promise<string | null> {
  const library = JSON.parse(
    await Tavern.listPromptPresets(),
  ) as PromptPresetLibrary;
  const record =
    library.presets.find((preset) => preset.name === mode.presetName) ?? null;
  const previousActive = library.active_id ?? null;
  const emotionTagsEnabled = preferences().assistant_emotion_tags === true;
  let imported: PromptPreset;
  if (mode.presetSource) {
    imported = JSON.parse(
      await Tavern.importPromptPreset(mode.presetSource, mode.presetName),
    ) as PromptPreset;
    imported.layers = withBuiltinAssistantLayers(
      imported.layers,
      mode,
      emotionTagsEnabled,
    );
  } else {
    imported = {
      name: mode.presetName,
      layers: withBuiltinAssistantLayers(null, mode, emotionTagsEnabled),
      disabled_layers: [],
      post_history_instructions: null,
      regex_scripts: record?.regex_scripts ?? [],
    };
  }
  imported.name = mode.presetName;
  imported.post_history_instructions = null;
  const upToDate =
    record &&
    JSON.stringify(record.layers ?? null) ===
      JSON.stringify(imported.layers ?? null) &&
    JSON.stringify(record.disabled_layers ?? []) ===
      JSON.stringify(imported.disabled_layers ?? []) &&
    (record.post_history_instructions ?? null) ===
      (imported.post_history_instructions ?? null) &&
    JSON.stringify(record.regex_scripts ?? []) ===
      JSON.stringify(imported.regex_scripts ?? []);
  if (upToDate) return record.id;
  const raw = await Tavern.savePromptPreset(
    JSON.stringify({ ...imported, ...(record ? { id: record.id } : {}) }),
  );
  const saved = JSON.parse(raw) as PromptPresetRecord;
  if (previousActive !== saved.id) {
    await Tavern.setActivePromptPreset(previousActive ?? "");
  }
  await loadPromptPresets();
  return saved.id;
}

export async function syncBuiltinAssistantPresets(): Promise<void> {
  for (const mode of BUILTIN_ASSISTANTS) {
    await ensureBuiltinAssistantPreset(mode);
  }
}

async function ensureBuiltinAssistantSetup(
  mode: BuiltinAssistantDef,
): Promise<BuiltinAssistantSetup> {
  const presetId = await ensureBuiltinAssistantPreset(mode);
  return { presetId };
}

async function ensureBuiltinAssistantChatConfigured(
  mode: BuiltinAssistantDef,
  character: CharacterItem,
  file: string,
  setup: BuiltinAssistantSetup,
) {
  try {
    const raw = await Tavern.saveChatBindings(
      characterId(character),
      file,
      JSON.stringify({
        prompt_preset_id: setup.presetId,
        active_world_books: [],
        prompt_override: "",
      }),
    );
    const view = JSON.parse(raw) as ChatBindingsView;
    chatBindings.set(view);
    chatBindingsRevision.update((value) => value + 1);
  } catch (error) {
    chatError.set(`初始化 ${mode.name} 模式对话绑定失败：${messageOf(error)}`);
  }
}

async function findBuiltinAssistantModeChat(
  character: CharacterItem,
  presetId: string | null,
): Promise<string | null> {
  if (!presetId) return null;
  try {
    const list = JSON.parse(
      await Tavern.characterChats(characterId(character)),
    ) as ChatItem[];
    for (const chat of list) {
      try {
        const raw = await Tavern.getChatBindings(
          characterId(character),
          chat.file_name,
        );
        const bindings = JSON.parse(raw) as ChatBindingsView;
        if (bindings.prompt_preset_id === presetId) return chat.file_name;
      } catch {
        continue;
      }
    }
  } catch {
    return null;
  }
  return null;
}

async function ensureBuiltinAssistantModeChat(
  mode: BuiltinAssistantDef,
  character: CharacterItem,
  setup: BuiltinAssistantSetup,
): Promise<string> {
  let file = await findBuiltinAssistantModeChat(character, setup.presetId);
  if (!file) {
    const created = JSON.parse(
      await Tavern.createChat(
        characterId(character),
        config().user_name,
        mode.fields.first_mes ?? "",
      ),
    ) as ChatData;
    file = created.file_name;
  }
  await ensureBuiltinAssistantChatConfigured(mode, character, file, setup);
  return file;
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
    await ensureBuiltinAssistantShell();
    const list = await refreshCharactersInternal();
    ready.set(true);
    if (list[0] && page() === "panel" && panelSection() === "characters") {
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
    if (isBuiltinAssistantCharacter(character)) {
      const mode = isBuiltinAssistantShellCharacter(character)
        ? builtinAssistantDefaultMode()
        : builtinAssistantForCharacter(character);
      if (mode) await ensureBuiltinAssistantModeSprites(mode, character);
    }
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
  if (isBuiltinAssistantCharacter(character)) {
    charactersError.set(
      `${builtinAssistantName(character)} 是内置助手，暂不支持修改。`,
    );
    return false;
  }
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
  if (isBuiltinAssistantCharacter(character)) {
    charactersError.set(`${builtinAssistantName(character)} 是内置助手，不能删除。`);
    return;
  }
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
  } catch (error) {
    charactersError.set(`删除失败：${messageOf(error)}`);
  }
}

export async function startChatWith(character: CharacterItem) {
  if (isBuiltinAssistantCharacter(character)) {
    await openActiveBuiltinAssistant();
    return;
  }
  openChatPane();
  goToChat();
  if (selected()?.avatar !== character.avatar) {
    await selectCharacter(character);
  }
}

export async function startChatWithGreeting(
  character: CharacterItem,
  greeting: string,
) {
  if (isBuiltinAssistantCharacter(character)) {
    await openActiveBuiltinAssistant();
    return;
  }
  openChatPane();
  goToChat();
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
  } catch (error) {
    worldError.set(`切换启用失败：${messageOf(error)}`);
  }
}

const ROXY_TOOL_LABELS: Record<string, string> = {
  read: "读取工作区",
  write: "写入工作区",
  edit: "编辑工作区",
  workspace: "操作工作区",
};

export function roxyToolLabel(name: string): string {
  return ROXY_TOOL_LABELS[name] ?? name;
}

export function roxyToolDetail(
  name: string,
  args: Record<string, unknown>,
): string {
  if (name === "read" || name === "write" || name === "edit") {
    const path = typeof args.path === "string" ? args.path : "";
    if (name === "write") return `写入 ${path}`;
    if (name === "edit") return `编辑 ${path}`;
    return `读取 ${path}`;
  }
  if (name === "workspace") {
    const action = toolText(args.action).trim().toLowerCase();
    if (action === "grep") {
      const path = toolText(args.path);
      return `搜索 ${toolText(args.pattern)}${path ? ` @ ${path}` : ""}`;
    }
    if (action === "rm") return `删除 ${toolText(args.path)}`;
    if (action === "chat") return `会话操作 ${toolText(args.chat_action)}`;
    return `列出 ${toolText(args.path) || "/"}`;
  }
  return JSON.stringify(args).slice(0, 80);
}

function isReadOnlyToolCall(
  name: string,
  args: Record<string, unknown>,
): boolean {
  if (name === "read") return true;
  if (name !== "workspace") return false;
  const action = toolText(args.action).trim().toLowerCase();
  return action === "ls" || action === "grep";
}

function toolCallCacheKey(name: string, args: Record<string, unknown>): string {
  const pairs = Object.keys(args)
    .sort()
    .map((key) => [key, args[key]]);
  return `${name}:${JSON.stringify(pairs)}`;
}

function normalizeLiveEntry(raw: unknown): ChatMessage | null {
  if (!raw || typeof raw !== "object") return null;
  const entry = raw as Partial<ChatMessage>;
  return {
    name: typeof entry.name === "string" ? entry.name : "",
    is_user: entry.is_user === true,
    is_system: entry.is_system === true,
    mes: typeof entry.mes === "string" ? entry.mes : "",
    send_date: entry.send_date,
    extra:
      entry.extra && typeof entry.extra === "object"
        ? entry.extra
        : {},
    entry_type: entry.entry_type ?? "message",
    tool_call_id:
      typeof entry.tool_call_id === "string"
        ? entry.tool_call_id
        : undefined,
    tool_name:
      typeof entry.tool_name === "string" ? entry.tool_name : undefined,
    arguments:
      typeof entry.arguments === "string" ? entry.arguments : undefined,
    content:
      typeof entry.content === "string" ? entry.content : undefined,
    ok: typeof entry.ok === "boolean" ? entry.ok : undefined,
    streaming: entry.streaming === true,
    visibility: entry.visibility ?? "visible",
    prompt_visible: entry.prompt_visible ?? true,
    display_visible: entry.display_visible ?? true,
    display_placement: entry.display_placement ?? 0,
    display_depth: entry.display_depth ?? 0,
  };
}

function normalizeLiveEntries(raw: unknown): ChatMessage[] {
  if (!Array.isArray(raw)) return [];
  const entries: ChatMessage[] = [];
  for (const item of raw) {
    const entry = normalizeLiveEntry(item);
    if (entry) entries.push(entry);
  }
  return entries;
}

function isBlockMessage(message: ChatMessage): boolean {
  return (
    message.entry_type === "tool_call" ||
    message.entry_type === "tool_result" ||
    message.entry_type === "reasoning"
  );
}

function continuationTargetOf(messages: ChatMessage[]): number | null {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (isBlockMessage(messages[index])) continue;
    return messages[index].is_user ? null : index;
  }
  return null;
}

function applyGenerationEvents(run: ChatRunState, events: GenerationEvent[]) {
  for (const event of events) {
    if (event.kind === "block_start") {
      if (run.entryIndex < 0) {
        run.entryIndex = run.targetIndex() >= 0 ? run.targetIndex() : 0;
      }
      const index = run.entryIndex;
      run.entryIndex += 1;
      const row =
        event.entry_type === "reasoning"
          ? createLiveReasoningRow(index, event.name ?? "")
          : createLiveMessageRow(index, event.name ?? "");
      run.blockRows.set(event.id ?? `b:${index}`, row);
      run.liveRows.push(row);
      appendLiveTranscriptRow(run.key, row);
      continue;
    }
    if (event.kind === "block_delta") {
      const row = run.blockRows.get(event.id ?? "");
      if (row && row.kind !== "tool") {
        (row as TextRowHandle | ReasoningRowHandle).appendText(
          event.delta ?? "",
        );
      }
      continue;
    }
    if (event.kind === "block_end") {
      const row = run.blockRows.get(event.id ?? "");
      if (row && row.kind !== "tool") {
        (row as TextRowHandle | ReasoningRowHandle).setStreaming(false);
      }
      run.blockRows.delete(event.id ?? "");
      continue;
    }
    if (event.kind === "entry_add" && event.entry) {
      if (run.entryIndex < 0) {
        run.entryIndex = run.targetIndex() >= 0 ? run.targetIndex() : 0;
      }
      const entry = normalizeLiveEntry(event.entry);
      if (!entry) continue;
      if (entry.entry_type === "tool_call") {
        const index = run.entryIndex;
        run.entryIndex += 1;
        const row = createLiveToolRow(index, entry);
        run.toolRows.set(entry.tool_call_id ?? event.id ?? "", row);
        run.liveRows.push(row);
        appendLiveTranscriptRow(run.key, row);
      } else if (entry.entry_type === "tool_result") {
        run.entryIndex += 1;
        const row = run.toolRows.get(entry.tool_call_id ?? "");
        if (row) row.setResult(entry);
      }
    }
  }
}

async function pollGeneration(
  id: string,
  character: CharacterItem,
  file: string,
) {
  const run = runForChat(character, file);
  if (!run) return;
  const action = run.action;
  let offset = 0;
  let eventOffset = 0;
  let pendingDelta = "";
  let pendingEvents: GenerationEvent[] = [];
  let scheduled = false;
  const toolCache = new Map<string, string>();
  let toolRounds = 0;
  const flush = () => {
    scheduled = false;
    if (pendingDelta === "" && pendingEvents.length === 0) return;
    const delta = pendingDelta;
    const events = pendingEvents;
    pendingDelta = "";
    pendingEvents = [];
    batch(() => {
      if ((delta || events.length > 0) && run.status() !== "") {
        run.status.set("");
      }
      if (delta) {
        run.text.update((text) => text + delta);
      }
      if (events.length > 0) applyGenerationEvents(run, events);
      if (action === "impersonate" && delta) {
        draft.update((current) => current + delta);
      }
    });
  };
  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(flush);
  };
  while (true) {
    const snapshot = JSON.parse(
      await Tavern.nextGenerationChunk(id, offset, eventOffset),
    ) as GenerationChunk;
    offset = snapshot.offset;
    if (snapshot.event_offset !== undefined) {
      eventOffset = snapshot.event_offset;
    }
    if (snapshot.events && snapshot.events.length > 0) {
      pendingEvents.push(...snapshot.events);
      schedule();
    }
    if (snapshot.delta) {
      pendingDelta += snapshot.delta;
      schedule();
    }
    if (snapshot.status === "running") continue;
    if (snapshot.status === "tool_call") {
      flush();
      const calls = snapshot.tool_calls
        ? (JSON.parse(snapshot.tool_calls) as {
            id: string;
            name: string;
            arguments: string;
          }[])
        : [];
      run.status.set(
        calls.length > 0
          ? `正在调用工具：${calls.map((call) => roxyToolLabel(call.name)).join("、")}`
          : "正在处理工具调用…",
      );
      // Let the UI paint the tool status before running actions (some open dialogs).
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve()),
      );
      toolRounds += 1;
      if (toolRounds > 15) {
        throw new Error("工具调用轮数已达上限（12 轮），已停止本轮生成");
      }
      const results: { tool_call_id: string; content: string }[] = [];
      for (const call of calls) {
        let parsed: Record<string, unknown> = {};
        let parseError = "";
        try {
          const rawArgs = (call.arguments ?? "").trim();
          const value: unknown = rawArgs ? JSON.parse(rawArgs) : {};
          if (!value || typeof value !== "object" || Array.isArray(value)) {
            throw new Error("参数必须是 JSON 对象");
          }
          parsed = value as Record<string, unknown>;
        } catch (error) {
          parseError = `工具参数不是合法 JSON：${messageOf(error)}`;
        }
        const label = roxyToolLabel(call.name);
        const detail = parseError
          ? "参数格式错误"
          : roxyToolDetail(call.name, parsed);
        run.status.set(`正在调用工具：${label} · ${detail}`);
        let content: string;
        let stepOk = true;
        if (toolRounds > 12) {
          stepOk = false;
          content = JSON.stringify({
            ok: false,
            error:
              "本轮工具调用次数已达上限（12 轮），请根据已有结果直接回答用户，不要继续调用工具。",
          });
        } else if (parseError) {
          stepOk = false;
          content = JSON.stringify({ ok: false, error: parseError });
        } else {
          const readOnly = isReadOnlyToolCall(call.name, parsed);
          const cacheKey = toolCallCacheKey(call.name, parsed);
          if (readOnly && toolCache.has(cacheKey)) {
            content = JSON.stringify({
              ok: true,
              unchanged: true,
              note: "内容与本次对话中上次读取结果相同，请参考上一条工具结果。",
              path: typeof parsed.path === "string" ? parsed.path : undefined,
            });
          } else {
            try {
              content = await executeWorkspaceTool(call.name, parsed);
              try {
                const result = JSON.parse(content) as { ok?: unknown };
                if (result && result.ok === false) stepOk = false;
              } catch {
                // Non-JSON text (such as read output) is a successful result.
              }
            } catch (error) {
              stepOk = false;
              content = JSON.stringify({ ok: false, error: messageOf(error) });
            }
            if (!readOnly) {
              toolCache.clear();
            } else if (stepOk) {
              toolCache.set(cacheKey, content);
            }
          }
        }
        results.push({ tool_call_id: call.id, content });
        run.status.set(
          stepOk
            ? "正在整理工具结果…"
            : "工具执行失败，正在整理结果…",
        );
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => resolve()),
        );
      }
      run.status.set("");
      await Tavern.continueToolGeneration(id, JSON.stringify(results));
      continue;
    }
    flush();
    if (snapshot.status === "done") {
      const appended = snapshot.appended
        ? normalizeLiveEntries(snapshot.appended)
        : null;
      const nextChat = snapshot.chat
        ? (JSON.parse(snapshot.chat) as ChatData)
        : null;
      const stillCurrent = isCurrentChat(character, file);
      batch(() => {
        removeChatRun(character, file);
        if (action !== "impersonate" && stillCurrent) {
          if (appended) {
            const existing = currentChat();
            if (existing && existing.file_name === file) {
              const messages = [...existing.messages, ...appended];
              setCurrentChat({
                ...existing,
                messages,
                continuation_target_index: continuationTargetOf(messages),
              });
            }
          } else if (nextChat) {
            setCurrentChat(nextChat);
          }
        }
      });
      if (action !== "impersonate") await refreshChatList(character);
    } else if (
      snapshot.status === "cancelled" &&
      (snapshot.chat || snapshot.appended)
    ) {
      const appended = snapshot.appended
        ? normalizeLiveEntries(snapshot.appended)
        : null;
      const nextChat = snapshot.chat
        ? (JSON.parse(snapshot.chat) as ChatData)
        : null;
      const stillCurrent = isCurrentChat(character, file);
      batch(() => {
        removeChatRun(character, file);
        if (action !== "impersonate" && stillCurrent) {
          chatError.set("");
          if (appended) {
            const existing = currentChat();
            if (existing && existing.file_name === file) {
              const messages = [...existing.messages, ...appended];
              setCurrentChat({
                ...existing,
                messages,
                continuation_target_index: continuationTargetOf(messages),
              });
            }
          } else if (nextChat) {
            setCurrentChat(nextChat);
          }
        }
      });
      if (action !== "impersonate") await refreshChatList(character);
      notice.set(
        action === "impersonate"
          ? "已取消代写，生成内容保留在输入框"
          : snapshot.error ?? "已取消生成，已保留部分回复",
      );
    } else {
      const stillCurrent = isCurrentChat(character, file);
      batch(() => {
        removeChatRun(character, file);
        if (stillCurrent) {
          chatError.set(
            snapshot.status === "cancelled"
              ? snapshot.error ?? "已取消生成"
              : snapshot.error ?? "生成失败",
          );
        }
      });
      if (action !== "impersonate") {
        if (stillCurrent) await reloadChat(character, file);
        else await refreshChatList(character);
      }
    }
    return;
  }
}

async function runGeneration(
  character: CharacterItem,
  file: string,
  start: () => Promise<string>,
  afterStart: (() => Promise<ChatData | void>) | undefined,
  action: GenerationAction,
  targetIndex = -1,
  onStartFailure?: () => void,
) {
  if (runForChat(character, file)) return;
  const run: ChatRunState = {
    key: chatRunKey(character, file),
    character,
    file,
    streamId: signal(""),
    action,
    targetIndex: signal(targetIndex),
    active: signal(true),
    text: signal(""),
    status: signal(""),
    startedAt: Date.now(),
    liveRows: [],
    blockRows: new Map(),
    toolRows: new Map(),
    entryIndex: targetIndex >= 0 ? targetIndex : -1,
  };
  batch(() => {
    setChatRun(character, file, run);
    chatError.set("");
    notice.set("");
  });
  let started = false;
  try {
    const id = await start();
    started = true;
    run.streamId.set(id);
    let reloaded: ChatData | null = null;
    if (afterStart) {
      const result = await afterStart();
      if (result && typeof result === "object" && "messages" in result) {
        reloaded = result as ChatData;
      }
    }
    // Appended replies get a stable row index immediately after the start
    // reload: live entries occupy the rows the final messages will land in.
    if ((action === "send" || action === "nudge") && targetIndex < 0) {
      const length = reloaded?.messages.length ?? 0;
      run.targetIndex.set(length);
      run.entryIndex = length;
    }
    await pollGeneration(id, character, file);
  } catch (error) {
    const stillCurrent = isCurrentChat(character, file);
    batch(() => {
      removeChatRun(character, file);
      if (stillCurrent) chatError.set(messageOf(error));
    });
    if (!started && onStartFailure) onStartFailure();
    if (stillCurrent) await reloadChat(character, file);
  } finally {
    if (runForChat(character, file) === run) {
      removeChatRun(character, file);
    }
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
  if (runForChat(character, file)) return;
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
  if (runForChat(character, file)) return;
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
  } catch (error) {
    chatError.set(`添加附件失败：${messageOf(error)}`);
  }
}

export async function translateMessage(
  character: CharacterItem,
  file: string,
  index: number,
) {
  if (runForChat(character, file) || translatingMessageIndex() >= 0) return;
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
  if (runForChat(character, file)) return;
  try {
    chatError.set("");
    notice.set("");
    const chat = JSON.parse(
      await Tavern.clearMessageTranslation(characterId(character), file, index),
    ) as ChatData;
    contextStats.set(null);
    currentChat.set(chat);
    await refreshChatList(character);
  } catch (error) {
    chatError.set(`移除译文失败：${messageOf(error)}`);
  }
}


function toolObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function toolText(value: unknown, fallback = ""): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return fallback;
}

function toolList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => toolText(item).trim()).filter(Boolean);
  }
  if (typeof value === "string") {
    return value
      .split(/[,，\n]/)
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

function toolBool(value: unknown, fallback = false): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  if (typeof value === "string") {
    const text = value.trim().toLowerCase();
    if (["true", "1", "yes", "on"].includes(text)) return true;
    if (["false", "0", "no", "off"].includes(text)) return false;
  }
  return fallback;
}

function toolNumber(value: unknown, fallback: number): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function resolveNamedItem<T>(
  items: T[],
  ref: string,
  label: string,
  ids: (item: T) => string[],
  names: (item: T) => string[],
): T | null {
  const clean = ref.trim();
  if (!clean) return null;
  const wanted = clean.toLowerCase();
  const idMatches = items.filter((item) =>
    ids(item).some((id) => id && id.toLowerCase() === wanted),
  );
  if (idMatches.length === 1) return idMatches[0];
  if (idMatches.length > 1) {
    throw new Error(`${label} id「${clean}」匹配到多个资源，请检查数据`);
  }
  const nameMatches = items.filter((item) =>
    names(item).some((name) => name && name.toLowerCase() === wanted),
  );
  if (nameMatches.length === 1) return nameMatches[0];
  if (nameMatches.length > 1) {
    const choices = nameMatches
      .map((item) => ids(item).filter(Boolean)[0] ?? "?")
      .join("、");
    throw new Error(
      `找到多个名为「${clean}」的${label}，请改用 id：${choices}`,
    );
  }
  return null;
}

function toolCharacterFields(
  raw: Record<string, unknown>,
  base?: CharacterItem,
): CharacterFields {
  const baseRecord = base as unknown as Record<string, unknown> | undefined;
  const text = (key: string, fallback = "") =>
    raw[key] !== undefined ? toolText(raw[key]) : toolText(baseRecord?.[key], fallback);
  const list = (key: string, fallback: string[] = []) =>
    raw[key] !== undefined
      ? toolList(raw[key])
      : Array.isArray(baseRecord?.[key])
        ? [...(baseRecord![key] as string[])]
        : fallback;
  return {
    name: text("name"),
    description: text("description"),
    personality: text("personality"),
    scenario: text("scenario"),
    first_mes: text("first_mes"),
    mes_example: text("mes_example"),
    system_prompt: text("system_prompt"),
    post_history_instructions: text("post_history_instructions"),
    creator_notes: text("creator_notes"),
    tags: list("tags"),
    alternate_greetings: list("alternate_greetings"),
    nickname: text("nickname", base?.nickname ?? ""),
    group_only_greetings: list("group_only_greetings"),
    source: list("source"),
    creator_notes_multilingual: base?.creator_notes_multilingual ?? {},
    assets: base?.assets ?? [],
    spec: base?.spec,
  };
}

function toolBookEntry(raw: Record<string, unknown>, index: number): Record<string, unknown> {
  const extensions = {
    ...toolObject(raw.extensions),
    position: typeof raw.position === "number" ? raw.position : toolNumber(raw.position, 0),
    depth: toolNumber(raw.depth, 4),
    probability: toolNumber(raw.probability, 100),
    display_index: index,
    useProbability: true,
    selectiveLogic: 0,
    role: 0,
    ignoreBudget: false,
  };
  const idCandidate = Number(raw.id);
  return {
    id: Number.isFinite(idCandidate) ? Math.trunc(idCandidate) : index,
    comment: toolText(raw.comment ?? raw.name),
    keys: raw.keys !== undefined ? toolList(raw.keys) : toolList(raw.key),
    secondary_keys:
      raw.secondary_keys !== undefined
        ? toolList(raw.secondary_keys)
        : toolList(raw.keysecondary ?? raw.secondaryKeys),
    content: toolText(raw.content),
    enabled: raw.enabled !== undefined ? toolBool(raw.enabled, true) : !toolBool(raw.disabled, false),
    constant: toolBool(raw.constant, false),
    selective: toolBool(raw.selective, false),
    insertion_order: toolNumber(raw.order ?? raw.insertion_order, 100),
    position: typeof raw.position === "string" ? raw.position : toolNumber(raw.position, 0),
    extensions,
  };
}

function toolCharacterBookFromArgs(
  entries: unknown,
  name: string,
  current?: unknown,
): Record<string, unknown> {
  const base = toolObject(current);
  const list = Array.isArray(entries) ? entries : [];
  return {
    ...base,
    name: toolText(base.name) || `${name} 的角色世界书`,
    description: toolText(base.description),
    entries: list.map((entry, index) =>
      toolBookEntry(toolObject(entry), index),
    ),
  };
}

async function toolCharacters(): Promise<CharacterItem[]> {
  return JSON.parse(await Tavern.listCharacters()) as CharacterItem[];
}

async function toolFindCharacter(name: string): Promise<CharacterItem> {
  const found = resolveNamedItem(
    await toolCharacters(),
    name,
    "角色",
    (character) => [characterId(character)],
    (character) => [character.name],
  );
  if (!found) throw new Error(`找不到角色「${name}」`);
  return found;
}

async function toolWorldBooks(): Promise<WorldBookItem[]> {
  return JSON.parse(await Tavern.listWorldBooks()) as WorldBookItem[];
}

async function toolFindWorldBook(ref: string): Promise<WorldBookItem> {
  const found = resolveNamedItem(
    await toolWorldBooks(),
    ref,
    "世界书",
    (book) => [book.file_id],
    (book) => [book.name ?? "", book.name ? `${book.name}.json` : ""],
  );
  if (!found) throw new Error(`找不到世界书「${ref}」`);
  return found;
}

async function toolWorldEntries(book: WorldBookItem): Promise<WorldEntryItem[]> {
  const raw = await Tavern.readWorldBook(book.file_id);
  return JSON.parse(await Tavern.parseWorldEntries(raw)) as WorldEntryItem[];
}

async function toolPromptPresetRecords(): Promise<PromptPresetRecord[]> {
  return JSON.parse(await Tavern.listPromptPresets()).presets as PromptPresetRecord[];
}

async function toolFindPreset(ref: string): Promise<PromptPresetRecord> {
  const found = resolveNamedItem(
    await toolPromptPresetRecords(),
    ref,
    "提示词预设",
    (preset) => [preset.id],
    (preset) => [preset.name],
  );
  if (!found) throw new Error(`找不到提示词预设「${ref}」`);
  return found;
}

async function toolPersonaLibrary(): Promise<PersonaLibrary> {
  return JSON.parse(await Tavern.listPersonas()) as PersonaLibrary;
}

async function toolFindPersona(ref: string): Promise<Persona> {
  const found = resolveNamedItem(
    (await toolPersonaLibrary()).personas,
    ref,
    "人设",
    (persona) => [persona.id],
    (persona) => [persona.name],
  );
  if (!found) throw new Error(`找不到人设「${ref}」`);
  return found;
}

type WorkspaceResourceKind =
  | "status"
  | "config"
  | "character"
  | "worldbook"
  | "preset"
  | "persona"
  | "chat";

interface WorkspaceResourcePath {
  kind: WorkspaceResourceKind;
  path: string;
  id?: string;
  characterId?: string;
  file?: string;
}

function workspaceHasOwn(object: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function workspaceNormalizePath(raw: string): string {
  const trimmed = toolText(raw).trim();
  if (!trimmed) throw new Error("路径不能为空");
  if (trimmed.includes("\0") || trimmed.includes("\\")) {
    throw new Error("路径包含非法字符");
  }
  let path = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  path = path.replace(/\/+/g, "/");
  if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  for (const part of path.split("/")) {
    if (part === "." || part === "..") throw new Error("路径不能包含 . 或 ..");
  }
  return path;
}

function workspaceJsonId(segment: string, label: string): string {
  if (!segment.toLowerCase().endsWith(".json")) {
    throw new Error(`${label}路径需要以 .json 结尾`);
  }
  const id = segment.slice(0, -5).trim();
  if (!id) throw new Error(`${label}路径缺少 id`);
  return id;
}

function parseWorkspaceResource(raw: string): WorkspaceResourcePath {
  const path = workspaceNormalizePath(raw);
  const parts = path.split("/").filter(Boolean);
  if (parts.length === 1 && parts[0] === "status.json") {
    return { kind: "status", path };
  }
  if (
    parts.length === 2 &&
    parts[0] === "config" &&
    parts[1].toLowerCase() === "app.json"
  ) {
    return { kind: "config", path };
  }
  if (parts.length === 2 && parts[0] === "characters") {
    return {
      kind: "character",
      path,
      id: workspaceJsonId(parts[1], "角色"),
    };
  }
  if (parts.length === 2 && parts[0] === "worldbooks") {
    return {
      kind: "worldbook",
      path,
      id: workspaceJsonId(parts[1], "世界书"),
    };
  }
  if (parts.length === 2 && parts[0] === "presets") {
    return {
      kind: "preset",
      path,
      id: workspaceJsonId(parts[1], "预设"),
    };
  }
  if (parts.length === 2 && parts[0] === "personas") {
    return {
      kind: "persona",
      path,
      id: workspaceJsonId(parts[1], "人设"),
    };
  }
  if (parts.length === 3 && parts[0] === "chats") {
    if (!parts[2].toLowerCase().endsWith(".jsonl")) {
      throw new Error("聊天文件路径需要以 .jsonl 结尾");
    }
    return {
      kind: "chat",
      path,
      characterId: parts[1],
      file: parts[2],
    };
  }
  throw new Error(
    `未知工作区路径「${path}」。用 workspace 的 ls 查看目录。`,
  );
}

async function workspaceFindCharacterMaybe(
  ref: string,
): Promise<CharacterItem | null> {
  return resolveNamedItem(
    await toolCharacters(),
    ref,
    "角色",
    (character) => [characterId(character)],
    (character) => [character.name],
  );
}

async function workspaceFindWorldBookMaybe(
  ref: string,
): Promise<WorldBookItem | null> {
  return resolveNamedItem(
    await toolWorldBooks(),
    ref,
    "世界书",
    (book) => [book.file_id],
    (book) => [book.name ?? ""],
  );
}

async function workspaceFindPresetMaybe(
  ref: string,
): Promise<PromptPresetRecord | null> {
  return resolveNamedItem(
    await toolPromptPresetRecords(),
    ref,
    "提示词预设",
    (preset) => [preset.id],
    (preset) => [preset.name],
  );
}

async function workspaceFindPersonaMaybe(
  ref: string,
): Promise<Persona | null> {
  return resolveNamedItem(
    (await toolPersonaLibrary()).personas,
    ref,
    "人设",
    (persona) => [persona.id],
    (persona) => [persona.name],
  );
}

async function workspaceChatTargets(): Promise<CharacterItem[]> {
  const all = await toolCharacters();
  const groupTargets = groups().map(groupVirtualCharacter);
  return [...all, ...groupTargets];
}

async function workspaceFindChatTarget(
  ref: string,
): Promise<CharacterItem> {
  const found = resolveNamedItem(
    await workspaceChatTargets(),
    ref,
    "会话所属角色",
    (target) => [characterId(target)],
    (target) => [target.name],
  );
  if (!found) throw new Error(`找不到会话所属角色「${ref}」`);
  return found;
}

async function workspaceCharacterDoc(
  character: CharacterItem,
): Promise<Record<string, unknown>> {
  let characterBook: unknown = null;
  try {
    const rawBook = await Tavern.getCharacterBook(characterId(character));
    const view = JSON.parse(rawBook) as { book: unknown };
    if (view.book !== null && view.book !== undefined) {
      characterBook = JSON.parse(
        await Tavern.parseCharacterBook(
          JSON.stringify(view.book),
          character.name,
        ),
      );
    }
  } catch {
    characterBook = null;
  }
  return {
    id: characterId(character),
    name: character.name,
    built_in: isBuiltinAssistantCharacter(character),
    description: character.description,
    personality: character.personality,
    scenario: character.scenario,
    first_mes: character.first_mes,
    mes_example: character.mes_example,
    system_prompt: character.system_prompt,
    post_history_instructions: character.post_history_instructions,
    creator_notes: character.creator_notes,
    creator: character.creator,
    character_version: character.character_version,
    tags: character.tags,
    alternate_greetings: character.alternate_greetings,
    nickname: character.nickname ?? "",
    source: character.source ?? [],
    group_only_greetings: character.group_only_greetings ?? [],
    extensions: character.extensions ?? {},
    character_book: characterBook,
  };
}

async function workspaceWorldBookDoc(
  book: WorldBookItem,
): Promise<Record<string, unknown>> {
  const rawText = await Tavern.readWorldBook(book.file_id);
  const raw = toolObject(JSON.parse(rawText));
  const entries = JSON.parse(
    await Tavern.parseWorldEntries(rawText),
  ) as WorldEntryItem[];
  return {
    file_id: book.file_id,
    name: book.name || book.file_id,
    description: toolText(raw.description),
    built_in: isBuiltinAssistantManualBook(book.file_id),
    entries,
  };
}

async function workspaceChatDoc(
  target: CharacterItem,
  file: string,
  offset?: unknown,
  limit?: unknown,
): Promise<Record<string, unknown>> {
  const id = characterId(target);
  const raw = await Tavern.readChat(id, file);
  const chat = JSON.parse(raw) as ChatData;
  let bindings: unknown = null;
  try {
    bindings = JSON.parse(await Tavern.getChatBindings(id, file));
  } catch {
    bindings = null;
  }
  const total = chat.messages.length;
  const explicitOffset =
    offset === undefined || offset === null
      ? null
      : Math.max(0, Math.floor(toolNumber(offset, 0)));
  const explicitLimit =
    limit === undefined || limit === null
      ? null
      : Math.min(200, Math.max(0, Math.floor(toolNumber(limit, 20))));
  let start: number;
  let count: number;
  if (explicitOffset !== null) {
    start = explicitOffset;
    count = explicitLimit ?? 20;
  } else if (explicitLimit !== null) {
    count = explicitLimit;
    start = Math.max(0, total - count);
  } else {
    count = 20;
    start = Math.max(0, total - count);
  }
  start = Math.min(start, total);
  const end = Math.min(total, start + count);
  const messages = chat.messages.slice(start, end).map((message, offsetIndex) => {
    const truncated = message.mes.length > 4000;
    return {
      index: start + offsetIndex,
      name: message.name,
      is_user: message.is_user,
      is_system: message.is_system,
      visibility: message.visibility,
      mes: truncated ? `${message.mes.slice(0, 4000)}…` : message.mes,
      ...(truncated ? { mes_truncated: true } : {}),
    };
  });
  return {
    character: target.name,
    character_id: id,
    file: chat.file_name ?? file,
    bindings,
    messages_total: total,
    messages_offset: start,
    messages_shown: messages.length,
    messages,
    ...(end < total
      ? {
          messages_after: total - end,
          hint: `还有 ${total - end} 条更新消息；用 offset=${end} 继续读取`,
        }
      : {}),
    ...(start > 0
      ? { messages_before: start, hint_older: "读取更早消息请传 offset（从 0 开始）" }
      : {}),
  };
}
async function workspaceReadStatus(): Promise<Record<string, unknown>> {
  const cfg = config();
  const list = await toolCharacters();
  const books = await toolWorldBooks();
  const presets = await toolPromptPresetRecords();
  const library = await toolPersonaLibrary();
  const activePresetId = activePromptPresetId() ?? cfg.active_prompt_preset_id ?? null;
  return {
    model_configured: cfg.base_url.trim() !== "" && cfg.model.trim() !== "",
    provider: cfg.provider,
    api_format: cfg.api_format,
    model: cfg.model,
    active_persona:
      library.personas.find((item) => item.id === library.active_id)?.name ??
      null,
    active_preset:
      presets.find((item) => item.id === activePresetId)?.name ?? null,
    active_world_books: cfg.active_world_books,
    characters: list.map((character) => ({
      id: characterId(character),
      name: character.name,
      built_in: isBuiltinAssistantCharacter(character),
    })),
    world_books: books.map((book) => ({
      file_id: book.file_id,
      name: book.name || book.file_id,
      built_in: isBuiltinAssistantManualBook(book.file_id),
    })),
    prompt_presets: presets.map((preset) => ({
      id: preset.id,
      name: preset.name,
      built_in: isBuiltinAssistantPresetName(preset.name),
    })),
    personas: library.personas.map((persona) => ({
      id: persona.id,
      name: persona.name,
    })),
    selected_character: selected()?.name ?? null,
    current_chat: currentChat()?.file_name ?? null,
  };
}

async function workspaceReadConfig(): Promise<Record<string, unknown>> {
  const cfg = config();
  return {
    provider: cfg.provider,
    api_format: cfg.api_format,
    base_url: cfg.base_url,
    model: cfg.model,
    has_key: cfg.has_key,
    temperature: cfg.temperature,
    max_tokens: cfg.max_tokens,
    top_p: cfg.top_p,
    context_window: cfg.context_window,
    top_k: cfg.top_k,
    active_persona_id: cfg.active_persona_id ?? null,
    active_prompt_preset_id:
      activePromptPresetId() ?? cfg.active_prompt_preset_id ?? null,
    active_world_books: cfg.active_world_books,
    world_info: cfg.world_info,
    stop_strings: cfg.stop_strings,
    global_variables: cfg.global_variables,
  };
}

async function workspaceReadResource(
  target: WorkspaceResourcePath,
): Promise<Record<string, unknown>> {
  if (target.kind === "status") return workspaceReadStatus();
  if (target.kind === "config") return workspaceReadConfig();
  if (target.kind === "character") {
    const character = await workspaceFindCharacterMaybe(target.id ?? "");
    if (!character) throw new Error(`找不到角色「${target.id}」`);
    return workspaceCharacterDoc(character);
  }
  if (target.kind === "worldbook") {
    const book = await workspaceFindWorldBookMaybe(target.id ?? "");
    if (!book) throw new Error(`找不到世界书「${target.id}」`);
    return workspaceWorldBookDoc(book);
  }
  if (target.kind === "preset") {
    const preset = await workspaceFindPresetMaybe(target.id ?? "");
    if (!preset) throw new Error(`找不到提示词预设「${target.id}」`);
    return { ...preset };
  }
  if (target.kind === "persona") {
    const persona = await workspaceFindPersonaMaybe(target.id ?? "");
    if (!persona) throw new Error(`找不到人设「${target.id}」`);
    return { ...persona };
  }
  const character = await workspaceFindChatTarget(target.characterId ?? "");
  return workspaceChatDoc(character, target.file ?? "");
}

async function workspaceReadText(rawPath: string): Promise<string> {
  const target = parseWorkspaceResource(rawPath);
  const doc = await workspaceReadResource(target);
  return `${JSON.stringify(doc, null, 2)}\n`;
}

const WORLD_VIEW_FIELDS = new Set([
  "id",
  "comment",
  "keys",
  "content",
  "disabled",
  "constant",
  "order",
  "position",
  "depth",
  "position_explicit",
  "probability",
  "secondary_keys",
  "selective",
  "selective_logic",
  "case_sensitive",
  "match_whole_words",
  "use_regex",
  "exclude_recursion",
  "prevent_recursion",
  "delay_until_recursion",
  "sticky",
  "cooldown",
  "delay",
  "outlet",
  "scan_depth",
  "group",
  "group_override",
  "group_weight",
  "role",
  "ignore_budget",
  "use_probability",
]);

function workspaceExistingWorldEntries(
  raw: Record<string, unknown>,
): Map<string, Record<string, unknown>> {
  const map = new Map<string, Record<string, unknown>>();
  const entries = raw.entries;
  const add = (key: string, value: unknown, fallback: number) => {
    const entry = toolObject(value);
    if (Object.keys(entry).length === 0) return;
    const id = entry.id ?? entry.uid ?? key ?? fallback;
    for (const alias of [String(id), String(entry.id ?? ""), String(entry.uid ?? ""), key]) {
      if (alias && alias !== "undefined") map.set(alias, entry);
    }
  };
  if (Array.isArray(entries)) {
    entries.forEach((item, index) => add(String(index), item, index));
  } else if (entries && typeof entries === "object") {
    Object.entries(entries as Record<string, unknown>).forEach(([key, item], index) =>
      add(key, item, index),
    );
  }
  return map;
}

function workspaceWorldEntryDocument(
  raw: Record<string, unknown>,
  index: number,
  existingValue?: Record<string, unknown>,
): Record<string, unknown> {
  const existing = existingValue ? { ...existingValue } : {};
  const output: Record<string, unknown> = { ...existing };
  const assign = (primary: string, aliases: string[], value: unknown) => {
    output[primary] = value;
    for (const alias of aliases) {
      if (alias in output) output[alias] = value;
    }
  };
  const has = (key: string) => Object.prototype.hasOwnProperty.call(raw, key);
  const keys = has("keys") ? toolList(raw.keys) : toolList(raw.key ?? existing.key ?? existing.keys);
  assign("key", ["keys"], keys);
  const secondary = has("secondary_keys")
    ? toolList(raw.secondary_keys)
    : toolList(raw.keysecondary ?? raw.secondary_keys ?? existing.keysecondary ?? existing.secondary_keys ?? existing.secondaryKeys);
  assign("keysecondary", ["secondary_keys", "secondaryKeys"], secondary);
  assign("comment", ["name"], toolText(raw.comment ?? raw.name ?? existing.comment ?? existing.name));
  output.content = toolText(raw.content ?? existing.content);
  const disabled = has("disabled")
    ? toolBool(raw.disabled, false)
    : has("disable")
      ? toolBool(raw.disable, false)
      : toolBool(existing.disable ?? existing.disabled, false);
  assign("disable", ["disabled"], disabled);
  output.constant = toolBool(raw.constant ?? existing.constant, false);
  output.selective = toolBool(raw.selective ?? existing.selective, false);
  output.selectiveLogic = has("selective_logic")
    ? toolNumber(raw.selective_logic, 0)
    : toolNumber(existing.selectiveLogic ?? existing.selective_logic, 0);
  output.order = has("order")
    ? toolNumber(raw.order, 100)
    : toolNumber(existing.order ?? existing.insertion_order, 100);
  output.position = has("position")
    ? toolNumber(raw.position, 0)
    : toolNumber(existing.position, 0);
  output.depth = has("depth")
    ? toolNumber(raw.depth, 4)
    : toolNumber(existing.depth, 4);
  output.probability = has("probability")
    ? toolNumber(raw.probability, 100)
    : toolNumber(existing.probability, 100);
  output.useProbability = has("use_probability")
    ? toolBool(raw.use_probability, true)
    : toolBool(existing.useProbability ?? existing.use_probability, true);
  output.useRegex = has("use_regex")
    ? toolBool(raw.use_regex, false)
    : toolBool(raw.useRegex ?? existing.useRegex ?? existing.use_regex, false);
  output.excludeRecursion = has("exclude_recursion")
    ? toolBool(raw.exclude_recursion, false)
    : toolBool(existing.excludeRecursion ?? existing.exclude_recursion, false);
  output.preventRecursion = has("prevent_recursion")
    ? toolBool(raw.prevent_recursion, false)
    : toolBool(existing.preventRecursion ?? existing.prevent_recursion, false);
  output.delayUntilRecursion = has("delay_until_recursion")
    ? toolBool(raw.delay_until_recursion, false)
    : toolBool(existing.delayUntilRecursion ?? existing.delay_until_recursion, false);
  output.sticky = has("sticky")
    ? toolNumber(raw.sticky, 0)
    : toolNumber(existing.sticky, 0);
  output.cooldown = has("cooldown")
    ? toolNumber(raw.cooldown, 0)
    : toolNumber(existing.cooldown, 0);
  output.delay = has("delay")
    ? toolNumber(raw.delay, 0)
    : toolNumber(existing.delay, 0);
  const outlet = has("outlet")
    ? toolText(raw.outlet)
    : toolText(existing.outlet_name ?? existing.outletName ?? existing.outlet);
  assign("outlet_name", ["outletName"], outlet);
  if ("outlet" in output) output.outlet = outlet;
  const optionalBool = (primary: string, aliases: string[], valueKey: string) => {
    const value = raw[valueKey];
    if (typeof value !== "boolean") return;
    output[primary] = value;
    for (const alias of aliases) {
      if (alias in output) output[alias] = value;
    }
  };
  optionalBool("caseSensitive", ["case_sensitive"], "case_sensitive");
  optionalBool("matchWholeWords", ["match_whole_words"], "match_whole_words");
  if (typeof raw.scan_depth === "number") {
    output.scan_depth = Math.floor(raw.scan_depth);
    if ("scanDepth" in output) output.scanDepth = output.scan_depth;
  }
  output.group = has("group") ? toolText(raw.group) : toolText(existing.group);
  output.groupOverride = has("group_override")
    ? toolBool(raw.group_override, false)
    : toolBool(existing.groupOverride ?? existing.group_override, false);
  output.groupWeight = has("group_weight")
    ? toolNumber(raw.group_weight, 100)
    : toolNumber(existing.groupWeight ?? existing.group_weight, 100);
  const role = has("role")
    ? toolText(raw.role)
    : toolText(existing.role);
  output.role =
    role === "user" ? 1 : role === "assistant" ? 2 : role === "1" || role === "2" ? Number(role) : 0;
  output.ignoreBudget = has("ignore_budget")
    ? toolBool(raw.ignore_budget, false)
    : toolBool(existing.ignoreBudget ?? existing.ignore_budget, false);
  for (const [key, value] of Object.entries(raw)) {
    if (!WORLD_VIEW_FIELDS.has(key)) output[key] = value;
  }
  output.uid = index;
  return output;
}
async function workspaceWriteCharacter(
  target: WorkspaceResourcePath,
  doc: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const existing = await workspaceFindCharacterMaybe(target.id ?? "");
  if (existing && isBuiltinAssistantCharacter(existing)) {
    throw new Error(`${existing.name} 是内置助手，只读`);
  }
  const fields = toolCharacterFields(doc, existing ?? undefined);
  fields.name = fields.name.trim() || existing?.name || target.id || "";
  if (!fields.name.trim()) throw new Error("角色名称不能为空");
  if (!existing && !fields.first_mes.trim()) {
    throw new Error("新角色至少需要 name 和 first_mes");
  }
  let updated: CharacterItem;
  if (existing) {
    const cardJson = await Tavern.buildCharacterCard(
      JSON.stringify(fields),
      JSON.stringify(existing),
    );
    updated = JSON.parse(
      await Tavern.updateCharacter(characterId(existing), cardJson),
    ) as CharacterItem;
  } else {
    if (fields.name === BUILTIN_ASSISTANT_NAME) {
      throw new Error(`${BUILTIN_ASSISTANT_NAME} 是内置助手，不能创建`);
    }
    const cardJson = await Tavern.buildCharacterCard(
      JSON.stringify(fields),
      "",
    );
    updated = JSON.parse(await Tavern.createCharacter(cardJson)) as CharacterItem;
  }
  if (
    workspaceHasOwn(doc, "character_book") &&
    doc.character_book !== null &&
    doc.character_book !== undefined
  ) {
    const serialized = await Tavern.serializeCharacterBook(
      JSON.stringify(doc.character_book),
    );
    updated = JSON.parse(
      await Tavern.saveCharacterBook(characterId(updated), serialized),
    ) as CharacterItem;
  }
  await refreshCharactersInternal(updated.avatar);
  if (selected()?.avatar === updated.avatar) selected.set(updated);
  if (characterDetail()?.avatar === updated.avatar) {
    characterDetail.set(updated);
  }
  return {
    path: `/characters/${characterId(updated)}.json`,
    character: updated.name,
  };
}

async function workspaceWriteWorldBook(
  target: WorkspaceResourcePath,
  doc: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const existing = await workspaceFindWorldBookMaybe(target.id ?? "");
  if (
    (existing && isBuiltinAssistantManualBook(existing.file_id)) ||
    isBuiltinAssistantManualBook(target.id ?? "")
  ) {
    throw new Error("内置助手手册世界书只读");
  }
  if (!Array.isArray(doc.entries)) {
    throw new Error("世界书文档需要 entries 数组");
  }
  let existingRaw: Record<string, unknown> = {};
  if (existing) {
    try {
      existingRaw = toolObject(
        JSON.parse(await Tavern.readWorldBook(existing.file_id)),
      );
    } catch {
      existingRaw = {};
    }
  }
  const entries: Record<string, unknown> = {};
  const existingEntries = workspaceExistingWorldEntries(existingRaw);
  doc.entries.forEach((item, index) => {
    const raw = toolObject(item);
    const idValue = raw.id ?? raw.uid ?? index;
    const key = String(idValue);
    const existingEntry =
      existingEntries.get(key) ??
      existingEntries.get(String(index));
    const entry = workspaceWorldEntryDocument(raw, index, existingEntry);
    entry.uid = /^\d+$/.test(key) ? Number(key) : key;
    entries[key] = entry;
  });
  const name =
    toolText(doc.name ?? existing?.name ?? target.id).trim() ||
    existing?.name ||
    target.id ||
    "世界书";
  const document = {
    ...existingRaw,
    name,
    description: toolText(doc.description ?? existingRaw.description),
    entries,
  };
  const fileName = `${existing?.file_id ?? target.id ?? name}.json`;
  const imported = JSON.parse(
    await Tavern.importWorldBook(
      fileName,
      new TextEncoder().encode(JSON.stringify(document)),
    ),
  ) as { name: string };
  const fileId = imported.name;
  if (selectedBookName() === existing?.file_id || selectedBookName() === fileId) {
    await loadWorldBooks(fileId);
  } else {
    await loadWorldBooks();
  }
  return {
    path: `/worldbooks/${fileId}.json`,
    file_id: fileId,
    entries: doc.entries.length,
  };
}

async function workspaceWritePreset(
  target: WorkspaceResourcePath,
  doc: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const existing = await workspaceFindPresetMaybe(target.id ?? "");
  if (existing && isBuiltinAssistantPresetName(existing.name)) {
    throw new Error(`《${existing.name}》是内置预设，只读`);
  }
  const name =
    toolText(doc.name ?? existing?.name ?? target.id).trim() ||
    existing?.name ||
    target.id ||
    "";
  if (!name) throw new Error("预设名称不能为空");
  if (isBuiltinAssistantPresetName(name)) {
    throw new Error(`《${name}》是内置预设，只读`);
  }
  const payload: PromptPreset = {
    ...(existing ?? {}),
    id: existing?.id ?? null,
    name,
    layers:
      doc.layers !== undefined
        ? (doc.layers as PromptPreset["layers"])
        : existing?.layers ?? null,
    disabled_layers:
      doc.disabled_layers !== undefined
        ? toolList(doc.disabled_layers)
        : existing?.disabled_layers ?? [],
    post_history_instructions:
      doc.post_history_instructions !== undefined
        ? doc.post_history_instructions === null
          ? null
          : toolText(doc.post_history_instructions)
        : existing?.post_history_instructions ?? null,
    regex_scripts:
      doc.regex_scripts !== undefined
        ? (doc.regex_scripts as PromptPreset["regex_scripts"])
        : existing?.regex_scripts ?? [],
  };
  const saved = await savePromptPreset(payload);
  if (!saved?.id) throw new Error("保存提示词预设失败");
  return {
    path: `/presets/${saved.id}.json`,
    id: saved.id,
    name: saved.name,
  };
}

async function workspaceWritePersona(
  target: WorkspaceResourcePath,
  doc: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const existing = await workspaceFindPersonaMaybe(target.id ?? "");
  const before = new Set(
    (await toolPersonaLibrary()).personas.map((persona) => persona.id),
  );
  const name =
    toolText(doc.name ?? existing?.name ?? target.id).trim() ||
    existing?.name ||
    target.id ||
    "User";
  const input: Partial<Persona> & { user_name?: string; persona?: string } = {
    ...(existing ? { id: existing.id } : {}),
    name,
    description:
      doc.description !== undefined
        ? toolText(doc.description)
        : existing?.description ?? "",
    avatar:
      doc.avatar !== undefined
        ? toolText(doc.avatar)
        : existing?.avatar ?? "",
    color:
      doc.color !== undefined
        ? toolText(doc.color)
        : existing?.color ?? "#6366f1",
    world_book:
      doc.world_book !== undefined
        ? toolText(doc.world_book)
        : existing?.world_book ?? "",
  };
  const library = await savePersona(input);
  let savedId = existing?.id ?? "";
  if (!savedId) {
    const created = library.personas.find(
      (persona) => !before.has(persona.id),
    );
    savedId = created?.id ?? library.personas.find((p) => p.name === name)?.id ?? "";
  }
  if (!savedId) throw new Error("保存人设失败");
  return { path: `/personas/${savedId}.json`, id: savedId };
}

async function workspaceApplyConfig(
  doc: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const modelPatch: Record<string, unknown> = {};
  for (const key of [
    "provider",
    "api_format",
    "base_url",
    "model",
    "temperature",
    "max_tokens",
    "top_p",
    "context_window",
  ]) {
    if (workspaceHasOwn(doc, key)) modelPatch[key] = doc[key];
  }
  let personaTarget: Persona | null = null;
  if (workspaceHasOwn(doc, "active_persona_id")) {
    if (typeof doc.active_persona_id === "string") {
      personaTarget = await toolFindPersona(doc.active_persona_id);
    }
  }
  let presetTarget: PromptPresetRecord | null = null;
  if (workspaceHasOwn(doc, "active_prompt_preset_id")) {
    if (typeof doc.active_prompt_preset_id === "string") {
      presetTarget = await toolFindPreset(doc.active_prompt_preset_id);
    }
  }
  let worldBookIds: string[] | null = null;
  if (
    workspaceHasOwn(doc, "active_world_books") &&
    Array.isArray(doc.active_world_books)
  ) {
    const books = await toolWorldBooks();
    worldBookIds = toolList(doc.active_world_books).map((item) => {
      const found = books.find(
        (book) => book.file_id === item || (book.name || book.file_id) === item,
      );
      if (!found) throw new Error(`找不到世界书「${item}」`);
      return found.file_id;
    });
  }
  if (Object.keys(modelPatch).length > 0) {
    await saveModelSettings(modelPatch);
  }
  if (workspaceHasOwn(doc, "world_info")) {
    await saveWorldInfoSettings(
      toolObject(doc.world_info) as Partial<WorldInfoSettings>,
    );
  }
  if (personaTarget) await setActivePersona(personaTarget.id);
  if (presetTarget) await setActivePromptPreset(presetTarget.id);
  if (worldBookIds) {
    await saveOptions({ active_world_books: [...new Set(worldBookIds)] });
  }
  return workspaceReadConfig();
}

function workspaceCoerceDoc(content: unknown): Record<string, unknown> {
  let parsed: unknown = content;
  if (typeof content === "string") {
    try {
      parsed = JSON.parse(content);
    } catch (error) {
      throw new Error(`文档不是合法 JSON：${messageOf(error)}`);
    }
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("文档内容需要是 JSON 对象");
  }
  return parsed as Record<string, unknown>;
}

async function workspaceWriteResource(
  rawPath: string,
  content: unknown,
): Promise<Record<string, unknown>> {
  const target = parseWorkspaceResource(rawPath);
  const doc = workspaceCoerceDoc(content);
  if (target.kind === "status") {
    throw new Error("/status.json 是只读状态文件");
  }
  if (target.kind === "config") {
    await workspaceApplyConfig(doc);
    return { path: target.path, updated: true };
  }
  if (target.kind === "character") {
    return workspaceWriteCharacter(target, doc);
  }
  if (target.kind === "worldbook") {
    return workspaceWriteWorldBook(target, doc);
  }
  if (target.kind === "preset") {
    return workspaceWritePreset(target, doc);
  }
  if (target.kind === "persona") {
    return workspaceWritePersona(target, doc);
  }
  throw new Error("聊天记录不可写；创建/重命名/绑定请用 workspace 的 chat 动作");
}

function workspaceSliceLines(
  text: string,
  offset: unknown,
  limit: unknown,
): string {
  const lines = text.split("\n");
  const start =
    offset === undefined || offset === null
      ? 0
      : Math.max(0, Math.floor(toolNumber(offset, 1)) - 1);
  if (start >= lines.length) {
    return `（已超过文件末尾：共 ${lines.length} 行）`;
  }
  const count =
    limit === undefined || limit === null
      ? 200
      : Math.max(1, Math.min(1000, Math.floor(toolNumber(limit, 200))));
  const end = Math.min(lines.length, start + count);
  const output = lines.slice(start, end).join("\n");
  if (start > 0 || end < lines.length) {
    const next = end < lines.length ? `；继续读取用 offset=${end + 1}` : "";
    return `${output}\n…（显示第 ${start + 1}-${end} 行，共 ${lines.length} 行${next}）`;
  }
  return output;
}
async function workspaceDirectoryList(rawPath: string): Promise<string> {
  const path = workspaceNormalizePath(rawPath || "/");
  const parts = path.split("/").filter(Boolean);
  if (parts.length === 0) {
    return [
      "status.json\t只读：应用状态",
      "config/",
      "characters/",
      "worldbooks/",
      "presets/",
      "personas/",
      "chats/",
    ].join("\n");
  }
  if (parts.length === 1 && parts[0] === "config") {
    return "app.json\t模型、激活项与世界书设置";
  }
  if (parts.length === 1 && parts[0] === "characters") {
    const list = await toolCharacters();
    if (list.length === 0) return "（空）";
    return list
      .map(
        (character) =>
          `${characterId(character)}.json\t${character.name}${
            isBuiltinAssistantCharacter(character) ? " [内置·只读]" : ""
          }`,
      )
      .join("\n");
  }
  if (parts.length === 1 && parts[0] === "worldbooks") {
    const books = await toolWorldBooks();
    if (books.length === 0) return "（空）";
    const active = config().active_world_books;
    return books
      .map(
        (book) =>
          `${book.file_id}.json\t${book.name || book.file_id}${
            isBuiltinAssistantManualBook(book.file_id) ? " [内置·只读]" : ""
          }${active.includes(book.file_id) ? " [全局启用]" : ""}`,
      )
      .join("\n");
  }
  if (parts.length === 1 && parts[0] === "presets") {
    const library = JSON.parse(await Tavern.listPromptPresets()) as PromptPresetLibrary;
    if (library.presets.length === 0) return "（空）";
    return library.presets
      .map(
        (preset) =>
          `${preset.id}.json\t${preset.name}${
            isBuiltinAssistantPresetName(preset.name) ? " [内置·只读]" : ""
          }${preset.id === library.active_id ? " [全局激活]" : ""}`,
      )
      .join("\n");
  }
  if (parts.length === 1 && parts[0] === "personas") {
    const library = await toolPersonaLibrary();
    if (library.personas.length === 0) return "（空）";
    return library.personas
      .map(
        (persona) =>
          `${persona.id}.json\t${persona.name}${
            persona.id === library.active_id ? " [全局激活]" : ""
          }`,
      )
      .join("\n");
  }
  if (parts[0] === "chats" && parts.length === 1) {
    const targets = await workspaceChatTargets();
    if (targets.length === 0) return "（空）";
    return targets
      .map((target) => `${characterId(target)}/\t${target.name}`)
      .join("\n");
  }
  if (parts[0] === "chats" && parts.length === 2) {
    const target = await workspaceFindChatTarget(parts[1]);
    let chats: ChatItem[] = [];
    try {
      chats = JSON.parse(
        await Tavern.characterChats(characterId(target)),
      ) as ChatItem[];
    } catch {
      chats = [];
    }
    if (chats.length === 0) return "（空）";
    return chats
      .map((chat) => {
        const snippet = chat.last_message.replace(/\s+/g, " ").slice(0, 60);
        return `${chat.file_name}\t${chat.chat_items} 条${
          snippet ? `\t${snippet}` : ""
        }`;
      })
      .join("\n");
  }
  if (parts[0] === "chats" && parts.length === 3) {
    return `${parts[2]}`;
  }
  throw new Error(`不是可列出的目录：${path}`);
}

async function workspaceListFilesUnder(
  rawPath: string,
  includeChats = true,
): Promise<string[]> {
  const path = workspaceNormalizePath(rawPath || "/");
  const parts = path.split("/").filter(Boolean);
  if (parts.length === 0) {
    const result = ["/status.json", "/config/app.json"];
    result.push(
      ...(await workspaceListFilesUnder("/characters", includeChats)),
      ...(await workspaceListFilesUnder("/worldbooks", includeChats)),
      ...(await workspaceListFilesUnder("/presets", includeChats)),
      ...(await workspaceListFilesUnder("/personas", includeChats)),
      ...(includeChats
        ? await workspaceListFilesUnder("/chats", includeChats)
        : []),
    );
    return result;
  }
  if (parts[0] === "characters") {
    if (parts.length >= 2) return [path];
    return (await toolCharacters()).map(
      (character) => `/characters/${characterId(character)}.json`,
    );
  }
  if (parts[0] === "worldbooks") {
    if (parts.length >= 2) return [path];
    return (await toolWorldBooks()).map(
      (book) => `/worldbooks/${book.file_id}.json`,
    );
  }
  if (parts[0] === "presets") {
    if (parts.length >= 2) return [path];
    return (await toolPromptPresetRecords()).map(
      (preset) => `/presets/${preset.id}.json`,
    );
  }
  if (parts[0] === "personas") {
    if (parts.length >= 2) return [path];
    return (await toolPersonaLibrary()).personas.map(
      (persona) => `/personas/${persona.id}.json`,
    );
  }
  if (parts[0] === "chats") {
    if (!includeChats && parts.length < 2) return [];
    if (parts.length === 3) return [path];
    const targets =
      parts.length === 2
        ? [await workspaceFindChatTarget(parts[1])]
        : await workspaceChatTargets();
    const files: string[] = [];
    for (const target of targets) {
      try {
        const chats = JSON.parse(
          await Tavern.characterChats(characterId(target)),
        ) as ChatItem[];
        for (const chat of chats) {
          files.push(`/chats/${characterId(target)}/${chat.file_name}`);
        }
      } catch {
        // Ignore characters without chat directories.
      }
    }
    return files;
  }
  if (path === "/config/app.json" || path === "/status.json") return [path];
  return [path];
}

async function workspaceGrep(
  pattern: string,
  rawPath: string,
): Promise<string> {
  const needle = pattern.trim().toLowerCase();
  if (!needle) throw new Error("grep 需要搜索文本");
  const path = workspaceNormalizePath(rawPath || "/");
  const includeChats = path === "/chats" || path.startsWith("/chats/");
  const files = await workspaceListFilesUnder(path, includeChats);
  const matches: string[] = [];
  const limit = 80;
  for (const file of files) {
    let text = "";
    try {
      text = await workspaceReadText(file);
    } catch {
      continue;
    }
    const lines = text.split("\n");
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      const lower = line.toLowerCase();
      const pos = lower.indexOf(needle);
      if (pos < 0) continue;
      const start = Math.max(0, pos - 60);
      const end = Math.min(line.length, pos + needle.length + 140);
      const excerpt = `${start > 0 ? "…" : ""}${line.slice(start, end).trim()}${end < line.length ? "…" : ""}`;
      matches.push(`${file}:${index + 1}: ${excerpt}`);
      if (matches.length >= limit) return `${matches.join("\n")}\n…（仅显示前 ${limit} 条）`;
    }
  }
  return matches.length > 0
    ? matches.join("\n")
    : includeChats
      ? "无匹配"
      : "无匹配（根目录默认不搜索 /chats，搜聊天请指定 /chats 路径）";
}

async function workspaceDeleteResource(
  rawPath: string,
): Promise<Record<string, unknown>> {
  const target = parseWorkspaceResource(rawPath);
  if (target.kind === "status" || target.kind === "config") {
    throw new Error("该文件不可删除");
  }
  if (target.kind === "character") {
    const character = await workspaceFindCharacterMaybe(target.id ?? "");
    if (!character) throw new Error(`找不到角色「${target.id}」`);
    if (isBuiltinAssistantCharacter(character)) {
      throw new Error(`${character.name} 是内置助手，不能删除`);
    }
    const confirmed = await confirmDelete({
      title: "删除角色",
      description: `删除「${character.name}」及其聊天记录后无法恢复。`,
      confirmLabel: "删除角色",
    });
    if (!confirmed) throw new Error("用户取消删除");
    await Tavern.deleteCharacter(characterId(character));
    chatListCache.delete(character.avatar);
    if (selected()?.avatar === character.avatar) {
      selected.set(null);
      chats.set([]);
      currentChat.set(null);
    }
    await refreshCharactersInternal();
    return { ok: true, deleted: target.path, name: character.name };
  }
  if (target.kind === "worldbook") {
    const book = await workspaceFindWorldBookMaybe(target.id ?? "");
    if (!book) throw new Error(`找不到世界书「${target.id}」`);
    if (isBuiltinAssistantManualBook(book.file_id)) {
      throw new Error("内置助手手册世界书不能删除");
    }
    const confirmed = await confirmDelete({
      title: "删除世界书",
      description: `删除《${book.name || book.file_id}》后无法恢复。`,
      confirmLabel: "删除世界书",
    });
    if (!confirmed) throw new Error("用户取消删除");
    await Tavern.deleteWorldBook(book.file_id);
    if (config().active_world_books.includes(book.file_id)) {
      await saveOptions({
        active_world_books: config().active_world_books.filter(
          (item) => item !== book.file_id,
        ),
      });
    }
    await loadWorldBooks();
    return { ok: true, deleted: target.path, name: book.name || book.file_id };
  }
  if (target.kind === "preset") {
    const preset = await workspaceFindPresetMaybe(target.id ?? "");
    if (!preset) throw new Error(`找不到提示词预设「${target.id}」`);
    if (isBuiltinAssistantPresetName(preset.name)) {
      throw new Error(`《${preset.name}》是内置预设，不能删除`);
    }
    const confirmed = await confirmDelete({
      title: "删除提示词预设",
      description: `删除预设「${preset.name}」后无法恢复。`,
      confirmLabel: "删除预设",
    });
    if (!confirmed) throw new Error("用户取消删除");
    await deletePromptPreset(preset.id);
    return { ok: true, deleted: target.path, name: preset.name };
  }
  if (target.kind === "persona") {
    const persona = await workspaceFindPersonaMaybe(target.id ?? "");
    if (!persona) throw new Error(`找不到人设「${target.id}」`);
    const confirmed = await confirmDelete({
      title: "删除人设",
      description: `删除人设「${persona.name || persona.id}」后无法恢复。`,
      confirmLabel: "删除人设",
    });
    if (!confirmed) throw new Error("用户取消删除");
    await deletePersona(persona.id);
    return { ok: true, deleted: target.path, name: persona.name || persona.id };
  }
  const character = await workspaceFindChatTarget(target.characterId ?? "");
  if (isBuiltinAssistantCharacter(character)) {
    throw new Error(`${character.name} 的内置会话不能删除`);
  }
  const file = target.file ?? "";
  const confirmed = await confirmDelete({
    title: "删除聊天",
    description: `删除「${character.name}」的会话「${file}」后无法恢复。`,
    confirmLabel: "删除聊天",
  });
  if (!confirmed) throw new Error("用户取消删除");
  await Tavern.deleteChat(characterId(character), file);
  await refreshChatList(character);
  if (
    selected()?.avatar === character.avatar &&
    currentChat()?.file_name === file
  ) {
    currentChat.set(null);
  }
  return { ok: true, deleted: target.path };
}

async function workspaceCallAction(
  action: string,
  rawArgs: unknown,
): Promise<string> {
  const args = toolObject(rawArgs);
  if (action === "chat.create") {
    const character = await toolFindCharacter(toolText(args.character));
    if (isBuiltinAssistantCharacter(character)) {
      throw new Error(`${character.name} 只有唯一永久会话，不能新建`);
    }
    const initial =
      args.first_message !== undefined
        ? toolText(args.first_message)
        : character.first_mes;
    const created = JSON.parse(
      await Tavern.createChat(characterId(character), config().user_name, initial),
    ) as ChatData;
    const bindings: Record<string, unknown> = {};
    if (typeof args.persona_id === "string") bindings.persona_id = args.persona_id;
    if (typeof args.prompt_preset_id === "string") {
      bindings.prompt_preset_id = args.prompt_preset_id;
    }
    if (Array.isArray(args.active_world_books)) {
      bindings.active_world_books = toolList(args.active_world_books);
    }
    if (Object.keys(bindings).length > 0) {
      await Tavern.saveChatBindings(
        characterId(character),
        created.file_name,
        JSON.stringify(bindings),
      );
    }
    await refreshChatList(character);
    return JSON.stringify({
      ok: true,
      character: character.name,
      file: created.file_name,
      path: `/chats/${characterId(character)}/${created.file_name}`,
    });
  }
  if (action === "chat.rename") {
    const character = await toolFindCharacter(toolText(args.character));
    if (isBuiltinAssistantCharacter(character)) {
      throw new Error(`${character.name} 的内置会话不支持重命名`);
    }
    const file = toolText(args.file);
    const newName = toolText(args.new_name ?? args.name);
    const renamed = await Tavern.renameChat(
      characterId(character),
      file,
      newName,
    );
    await refreshChatList(character);
    return JSON.stringify({
      ok: true,
      character: character.name,
      file: renamed,
      path: `/chats/${characterId(character)}/${renamed}`,
    });
  }
  if (action === "chat.bindings.set") {
    const character = await toolFindCharacter(toolText(args.character));
    const file = toolText(args.file);
    const patch: Record<string, unknown> = {};
    for (const key of [
      "prompt_preset_id",
      "persona_id",
      "chat_lore",
      "active_world_books",
      "prompt_override",
    ]) {
      if (workspaceHasOwn(args, key)) patch[key] = args[key];
    }
    const raw = await Tavern.saveChatBindings(
      characterId(character),
      file,
      JSON.stringify(patch),
    );
    const view = JSON.parse(raw) as ChatBindingsView;
    if (
      selected()?.avatar === character.avatar &&
      currentChat()?.file_name === file
    ) {
      chatBindings.set(view);
      chatBindingsRevision.update((value) => value + 1);
    }
    return JSON.stringify({ ok: true, ...view });
  }
  throw new Error(
    `未知 call 动作「${action}」。支持：chat.create、chat.rename、chat.bindings.set`,
  );
}

async function executeWorkspaceTool(
  name: string,
  argsValue: unknown,
): Promise<string> {
  const args = toolObject(argsValue);
  if (name === "read") {
    const path = toolText(args.path);
    const target = parseWorkspaceResource(path);
    if (target.kind === "chat") {
      const character = await workspaceFindChatTarget(target.characterId ?? "");
      const doc = await workspaceChatDoc(
        character,
        target.file ?? "",
        args.offset,
        args.limit,
      );
      return `${JSON.stringify(doc, null, 2)}\n`;
    }
    const text = await workspaceReadText(path);
    return workspaceSliceLines(text, args.offset, args.limit);
  }
  if (name === "write") {
    const result = await workspaceWriteResource(
      toolText(args.path),
      args.content,
    );
    return JSON.stringify({ ok: true, ...result });
  }
  if (name === "edit") {
    const path = toolText(args.path);
    const target = parseWorkspaceResource(path);
    if (target.kind === "status" || target.kind === "chat") {
      throw new Error("该文件为只读，不能编辑");
    }
    const oldText = typeof args.old === "string" ? args.old : "";
    const newText = typeof args.new === "string" ? args.new : "";
    if (!oldText) throw new Error("edit 的 old 不能为空");
    const current = await workspaceReadText(path);
    const first = current.indexOf(oldText);
    if (first < 0) {
      throw new Error("old 未匹配到文件内容，请先 read 最新内容");
    }
    if (current.indexOf(oldText, first + oldText.length) >= 0) {
      throw new Error("old 匹配到多处，请提供更长的唯一片段");
    }
    const nextText =
      current.slice(0, first) + newText + current.slice(first + oldText.length);
    const result = await workspaceWriteResource(path, nextText);
    return JSON.stringify({ ok: true, ...result });
  }
  if (name === "workspace") {
    const action = toolText(args.action).trim().toLowerCase();
    if (action === "ls") {
      return workspaceDirectoryList(toolText(args.path) || "/");
    }
    if (action === "grep") {
      const pattern = toolText(args.pattern);
      if (!pattern.trim()) throw new Error("grep 需要提供 pattern");
      return workspaceGrep(pattern, toolText(args.path) || "/");
    }
    if (action === "rm") {
      const path = toolText(args.path).trim();
      if (!path) throw new Error("rm 需要提供 path");
      return JSON.stringify(await workspaceDeleteResource(path));
    }
    if (action === "chat") {
      const chatAction = toolText(args.chat_action ?? args.chatAction).trim();
      if (!chatAction) {
        throw new Error(
          "chat 需要提供 chat_action：chat.create / chat.rename / chat.bindings.set",
        );
      }
      let rawArgs: unknown = args.args ?? {};
      if (typeof rawArgs === "string") {
        try {
          rawArgs = JSON.parse(rawArgs);
        } catch (error) {
          throw new Error(`chat 的 args 不是合法 JSON：${messageOf(error)}`);
        }
      }
      if (!rawArgs || typeof rawArgs !== "object" || Array.isArray(rawArgs)) {
        throw new Error("chat 的 args 需要是 JSON 对象");
      }
      return workspaceCallAction(chatAction, rawArgs);
    }
    throw new Error(
      `未知 workspace 动作「${action}」，支持：ls、grep、rm、chat`,
    );
  }
  throw new Error(`未知工具：${name}`);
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
    openPanelSection("api-connections");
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
        : isBuiltinAssistantCharacter(character)
          ? Tavern.sendMessageWithTools(
              characterId(character),
              file,
              text,
              JSON.stringify(attachments),
              JSON.stringify(ROXY_TOOLS),
            )
          : attachments.length > 0
            ? Tavern.sendMessageWithAttachments(
                characterId(character),
                file,
                text,
                JSON.stringify(attachments),
              )
            : Tavern.sendMessage(characterId(character), file, text),
    () => reloadChatForRun(character, file),
    "send",
    -1,
    () => {
      if (draft().trim() === "") draft.set(text);
      if (pendingAttachments().length === 0 && attachments.length > 0) {
        pendingAttachments.set(attachments);
      }
    },
  );
}

export async function regenerateReply() {
  const character = selected();
  const chat = currentChat();
  if (!character || !chat || sending()) return;
  const cfg = config();
  if (!cfg.base_url || !cfg.model) {
    chatError.set("请先在设置中配置模型接口");
    openPanelSection("api-connections");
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
    openPanelSection("api-connections");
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
    openPanelSection("api-connections");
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
    openPanelSection("api-connections");
    return;
  }
  const file = chat.file_name;
  await runGeneration(
    character,
    file,
    () => Tavern.nudgeReply(characterId(character), file),
    () => reloadChatForRun(character, file),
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
  chatBindingsRevision.update((value) => value + 1);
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
    chatBindingsRevision.update((value) => value + 1);
    const list = JSON.parse(await Tavern.listWorldBooks()) as WorldBookItem[];
    worldBooks.set(list);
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
  const builtinAssistant = builtinAssistantForPresetName(preset?.name);
  if (builtinAssistant) {
    throw new Error(`《${builtinAssistant.presetName}》是内置预设，不能修改。`);
  }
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
  const target = promptPresets().find((preset) => preset.id === presetId);
  const builtinAssistant = builtinAssistantForPresetName(target?.name);
  if (builtinAssistant) {
    throw new Error(`《${builtinAssistant.presetName}》是内置预设，不能删除。`);
  }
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
  } catch (error) {
    worldError.set(`导入世界书失败：${messageOf(error)}`);
  }
}

export async function deleteWorldBook(book: WorldBookItem) {
  if (isBuiltinAssistantManualBook(book.file_id)) {
    const manualName = builtinAssistantForManual(book.file_id)?.manualName ?? "内置手册";
    worldNotice.set(`《${manualName}》是内置世界书，不能删除。`);
    return;
  }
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
  } catch (error) {
    worldError.set(`删除世界书失败：${messageOf(error)}`);
  }
}

export async function saveWorldEntry(
  fileId: string,
  entryId: string,
  patch: WorldEntryPatch,
) {
  if (isBuiltinAssistantManualBook(fileId)) {
    const manualName = builtinAssistantForManual(fileId)?.manualName ?? "内置手册";
    worldNotice.set(`《${manualName}》是内置世界书，不能修改。`);
    return;
  }
  try {
    worldError.set("");
    worldNotice.set("");
    await Tavern.saveWorldEntry(fileId, entryId, JSON.stringify(patch));
    await reloadWorldEntries(fileId);
  } catch (error) {
    worldError.set(`保存条目失败：${messageOf(error)}`);
  }
}

export async function addWorldEntry(fileId: string, patch: WorldEntryPatch) {
  if (isBuiltinAssistantManualBook(fileId)) {
    const manualName = builtinAssistantForManual(fileId)?.manualName ?? "内置手册";
    worldNotice.set(`《${manualName}》是内置世界书，不能修改。`);
    return;
  }
  try {
    worldError.set("");
    worldNotice.set("");
    await Tavern.addWorldEntry(fileId, JSON.stringify(patch));
    await reloadWorldEntries(fileId);
  } catch (error) {
    worldError.set(`添加条目失败：${messageOf(error)}`);
  }
}

export async function deleteWorldEntry(fileId: string, entryId: string) {
  if (isBuiltinAssistantManualBook(fileId)) {
    const manualName = builtinAssistantForManual(fileId)?.manualName ?? "内置手册";
    worldNotice.set(`《${manualName}》是内置世界书，不能修改。`);
    return;
  }
  try {
    worldError.set("");
    worldNotice.set("");
    await Tavern.deleteWorldEntry(fileId, entryId);
    await reloadWorldEntries(fileId);
  } catch (error) {
    worldError.set(`删除条目失败：${messageOf(error)}`);
  }
}
