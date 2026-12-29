import { batch, Clipboard, computed, host, signal } from "nsh";
import { createNavStack } from "nsh/base";
import { Tavern } from "tavern-nsh-native";
import { pickImport } from "./filePicker";
import { fileFilter, fileStem } from "./fileFormats";
import { isCompact } from "./adaptation";
import { invalidateAvatarCache } from "./avatarCache";
import { decodeRoxyAsset, ROXY_ASSET_FILES, ROXY_AVATAR_BASE64 } from "./roxyAssets";
import { loadCharacterSprites } from "./sprites";
import { createAttachmentFromBytes } from "./attachments";
import { loadMediaSettings } from "./media";
import { loadPreferences, preferences } from "./preferences";
import { messageOf } from "./errors";
import { confirmDelete } from "./components/ui";
import { ROXY_TOOLS } from "./roxyTools";
import { isRoxyCharacter, isRoxyManualBook, ROXY_CARD_BASE, ROXY_FIELDS, ROXY_MANUAL_NAME, ROXY_PROMPT_POST_HISTORY, ROXY_PROMPT_PRESET_NAME } from "./roxy";
export { messageOf };
import type { AdvancedConfigPatch, CharacterFields, CharacterItem, ChatBindingsView, ChatCheckpointItem, ChatData, ChatItem, ConnectionProfile, ContextStats, DeletedMessageSnapshot, GenerationChunk, GroupInfo, ImportCharacterResult, LlmConfigInfo, MessageAttachment, MessageVisibility, ModelSettingsPatch, Persona, PersonaLibrary, PromptDefaults, PromptPreset, PromptPresetLibrary, PromptPresetRecord, PromptPreviewDetail, PromptPreviewMessage, ProviderCatalog, ProviderConfigPatch, ProviderModelList, ProviderProbeRequest, WorldActivation, WorldBookItem, WorldEntryItem, WorldEntryPatch, WorldInfoSettings } from "./types";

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
export const roxyCharacter = computed(
  () => characters().find((character) => isRoxyCharacter(character)) ?? null,
);
export const characterDetail = signal<CharacterItem | null>(null);
export const selected = signal<CharacterItem | null>(null);
export const chats = signal<ChatItem[]>([]);
export const currentChat = signal<ChatData | null>(null);
export const draft = signal("");
export const sending = signal(false);
export const streamingText = signal("");
export const generationStatus = signal("");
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
  ...characters().filter((character) => !isRoxyCharacter(character)),
  ...groups().map(groupVirtualCharacter),
]);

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
    () => reloadChat(character, chat.file_name),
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
    streamingText.set("");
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
  if (isRoxyCharacter(character)) {
    await openRoxyAssistant();
    return;
  }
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

export async function openRoxyAssistant() {
  const roxy = roxyCharacter() ?? (await ensureRoxyCharacter());
  if (!roxy) return;
  await ensureRoxySprites(roxy);
  const setup = await ensureRoxySetup();
  openChatPane();
  goToChat();
  await selectCharacter(roxy);
  const chat = currentChat();
  if (chat) {
    await ensureRoxyChatConfigured(roxy, chat.file_name, setup);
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
  if (isRoxyCharacter(character)) {
    chatError.set("");
    notice.set("Roxy 的内置对话会永久保留，不能删除。");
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
  } catch (error) {
    chatError.set(`删除聊天失败：${messageOf(error)}`);
  }
}

export async function renameChat(
  character: CharacterItem,
  file: string,
  newName: string,
): Promise<boolean> {
  if (isRoxyCharacter(character)) {
    notice.set("Roxy 的内置对话不支持重命名。");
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
  if (sending()) return;
  if (isRoxyCharacter(character)) {
    notice.set("Roxy 的内置对话不支持分支。");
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
  if (!target) target = list.find((item) => !isRoxyCharacter(item)) ?? list[0];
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

interface RoxySetup {
  presetId: string | null;
}

async function applyRoxyAvatar(character: CharacterItem): Promise<CharacterItem> {
  try {
    const id = characterId(character);
    const updated = JSON.parse(
      await Tavern.setCharacterAvatar(
        id,
        decodeRoxyAsset(ROXY_AVATAR_BASE64),
      ),
    ) as CharacterItem;
    invalidateAvatarCache(id);
    return updated;
  } catch {
    return character;
  }
}

async function ensureRoxySprites(character: CharacterItem): Promise<void> {
  try {
    const id = characterId(character);
    const raw = await Tavern.getCharacterSprites(id);
    const library = JSON.parse(raw) as {
      default?: { name?: string } | null;
      emotions?: Record<string, { name?: string } | undefined>;
    };
    const entries = Object.entries(ROXY_ASSET_FILES);
    const missing = entries.filter(([emotion]) => {
      const record =
        emotion === "default"
          ? library.default
          : library.emotions?.[emotion];
      return record?.name !== `roxy-${emotion}.png`;
    });
    if (missing.length === 0) return;
    for (const [emotion, encoded] of missing) {
      await Tavern.importCharacterSprite(
        id,
        emotion,
        `roxy-${emotion}.png`,
        decodeRoxyAsset(encoded),
      );
    }
    await loadCharacterSprites(character);
  } catch {
    // Visual assets are decorative; never block opening Roxy.
  }
}

async function ensureRoxyCharacter(): Promise<CharacterItem> {
  const list = JSON.parse(await Tavern.listCharacters()) as CharacterItem[];
  const existing = list.find((character) => isRoxyCharacter(character));
  if (existing) return existing;
  const cardJson = await Tavern.buildCharacterCard(
    JSON.stringify(ROXY_FIELDS),
    JSON.stringify(ROXY_CARD_BASE),
  );
  const created = JSON.parse(
    await Tavern.createCharacter(cardJson),
  ) as CharacterItem;
  return applyRoxyAvatar(created);
}

async function ensureRoxyPreset(): Promise<string | null> {
  const library = JSON.parse(
    await Tavern.listPromptPresets(),
  ) as PromptPresetLibrary;
  const record =
    library.presets.find((preset) => preset.name === ROXY_PROMPT_PRESET_NAME) ??
    null;
  const upToDate =
    record &&
    record.layers == null &&
    (record.disabled_layers ?? []).length === 0 &&
    record.post_history_instructions === ROXY_PROMPT_POST_HISTORY;
  if (upToDate) return record.id;
  const previousActive = library.active_id ?? null;
  const raw = await Tavern.savePromptPreset(
    JSON.stringify({
      ...(record ? { id: record.id } : {}),
      name: ROXY_PROMPT_PRESET_NAME,
      layers: null,
      disabled_layers: [],
      post_history_instructions: ROXY_PROMPT_POST_HISTORY,
      regex_scripts: record?.regex_scripts ?? [],
    }),
  );
  const saved = JSON.parse(raw) as PromptPresetRecord;
  if (previousActive !== saved.id) {
    await Tavern.setActivePromptPreset(previousActive ?? "");
  }
  await loadPromptPresets();
  return saved.id;
}

async function ensureRoxySetup(): Promise<RoxySetup> {
  await ensureRoxyCharacter();
  const presetId = await ensureRoxyPreset();
  return { presetId };
}

function summarizeNames(names: string[], limit = 12): string {
  if (names.length === 0) return "无";
  const shown = names.slice(0, limit).join("、");
  return names.length > limit
    ? `${shown} 等 ${names.length} 个`
    : shown;
}

async function buildRoxyEnvironmentNote(): Promise<string> {
  const cfg = config();
  const modelConfigured = cfg.base_url.trim() !== "" && cfg.model.trim() !== "";
  const books = JSON.parse(await Tavern.listWorldBooks()) as WorldBookItem[];
  const library = JSON.parse(
    await Tavern.listPromptPresets(),
  ) as PromptPresetLibrary;
  const characterNames = characters()
    .filter((character) => !isRoxyCharacter(character))
    .map((character) => character.name);
  const personaName =
    cfg.personas?.find((persona) => persona.id === cfg.active_persona_id)?.name ||
    cfg.user_name ||
    "未设置";
  const otherBooks = books
    .filter((book) => !isRoxyManualBook(book.file_id))
    .map((book) => book.name || book.file_id);
  const presetNames = library.presets.map((preset) => preset.name);
  return [
    "【酒馆当前状态（自动生成，供回答时参考；如需最新状态可重新打开 Roxy）】",
    `- 模型接口：${
      modelConfigured
        ? `已配置（${cfg.provider || "custom"} / ${cfg.model}）`
        : "未配置（需要到“API 连接”设置）"
    }`,
    `- 当前全局人设：${personaName}`,
    `- 角色卡：${characterNames.length} 个（${summarizeNames(characterNames)}）`,
    `- 世界书：${books.length} 本（含 Roxy 内嵌世界书《${ROXY_MANUAL_NAME}》${otherBooks.length > 0 ? `；其他：${summarizeNames(otherBooks)}` : ""}）`,
    `- 提示词预设：${library.presets.length} 个（${summarizeNames(presetNames)}）`,
    `- 内置助手内嵌《${ROXY_MANUAL_NAME}》世界书，绑定《Roxy 助手》预设，并跟随用户当前全局人设。`,
  ].join("\n");
}

async function ensureRoxyChatConfigured(
  character: CharacterItem,
  file: string,
  setup: RoxySetup,
) {
  try {
    const override = await buildRoxyEnvironmentNote();
    const raw = await Tavern.saveChatBindings(
      characterId(character),
      file,
      JSON.stringify({
        prompt_preset_id: setup.presetId,
        active_world_books: [],
        prompt_override: override,
      }),
    );
    const view = JSON.parse(raw) as ChatBindingsView;
    chatBindings.set(view);
    chatBindingsRevision.update((value) => value + 1);
  } catch (error) {
    chatError.set(`初始化 Roxy 对话绑定失败：${messageOf(error)}`);
  }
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
    await ensureRoxyCharacter();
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
    if (isRoxyCharacter(character)) {
      await ensureRoxySprites(character);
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
  if (isRoxyCharacter(character)) {
    charactersError.set("Roxy 是内置助手，暂不支持修改。");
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
  if (isRoxyCharacter(character)) {
    charactersError.set("Roxy 是内置助手，不能删除。");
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

const ROXY_TOOL_LABELS: Record<string, string> = Object.fromEntries(
  ROXY_TOOLS.map((tool) => [
    tool.function.name,
    tool.function.description.split(/[：:。]/)[0] || tool.function.name,
  ]),
);

function roxyToolLabel(name: string): string {
  return ROXY_TOOL_LABELS[name] ?? name;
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
    if (snapshot.delta) {
      generationStatus.set("");
      queueDelta(snapshot.delta);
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
      generationStatus.set(
        calls.length > 0
          ? `正在调用工具：${calls.map((call) => roxyToolLabel(call.name)).join("、")}`
          : "正在处理工具调用…",
      );
      // Let the UI paint the tool status before running actions (some open dialogs).
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      const results: { tool_call_id: string; content: string }[] = [];
      for (const call of calls) {
        generationStatus.set(`正在调用工具：${roxyToolLabel(call.name)}`);
        let content: string;
        try {
          const parsed = call.arguments.trim()
            ? JSON.parse(call.arguments)
            : {};
          content = await executeRoxyTool(call.name, parsed);
        } catch (error) {
          content = JSON.stringify({ ok: false, error: messageOf(error) });
        }
        results.push({ tool_call_id: call.id, content });
        generationStatus.set("正在整理工具结果…");
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      }
      generationStatus.set("正在继续生成…");
      await Tavern.continueToolGeneration(id, JSON.stringify(results));
      continue;
    }
    flush();
    if (snapshot.status === "done") {
      const nextChat = snapshot.chat
        ? (JSON.parse(snapshot.chat) as ChatData)
        : null;
      batch(() => {
        sending.set(false);
        streamId.set("");
        streamingText.set("");
        generationStatus.set("");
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
        generationStatus.set("");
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
        generationStatus.set("");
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
  onStartFailure?: () => void,
) {
  if (sending()) return;
  batch(() => {
    generationAction.set(action);
    generationTargetIndex.set(targetIndex);
    sending.set(true);
    streamingText.set("");
    generationStatus.set("");
  });
  chatError.set("");
  notice.set("");
  let started = false;
  try {
    const id = await start();
    started = true;
    streamId.set(id);
    if (afterStart) await afterStart();
    await pollGeneration(id, character, file);
  } catch (error) {
    batch(() => {
      sending.set(false);
      streamId.set("");
      streamingText.set("");
      generationStatus.set("");
      chatError.set(messageOf(error));
    });
    if (!started && onStartFailure) onStartFailure();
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

function toolWorldEntryDocument(
  raw: Record<string, unknown>,
  index: number,
): Record<string, unknown> {
  return {
    uid: index,
    key: raw.keys !== undefined ? toolList(raw.keys) : toolList(raw.key),
    keysecondary:
      raw.secondary_keys !== undefined
        ? toolList(raw.secondary_keys)
        : toolList(raw.keysecondary ?? raw.secondaryKeys),
    comment: toolText(raw.comment ?? raw.name),
    content: toolText(raw.content),
    constant: toolBool(raw.constant, false),
    selective: toolBool(raw.selective, false),
    selectiveLogic: 0,
    disable: raw.disabled !== undefined ? toolBool(raw.disabled, false) : toolBool(raw.disable, false),
    order: toolNumber(raw.order ?? raw.insertion_order, 100),
    position: toolNumber(raw.position, 0),
    depth: toolNumber(raw.depth, 4),
    probability: toolNumber(raw.probability, 100),
    useProbability: true,
    useRegex: false,
    excludeRecursion: false,
    preventRecursion: false,
    delayUntilRecursion: false,
    sticky: 0,
    cooldown: 0,
    delay: 0,
    outlet_name: "",
    group: "",
    groupOverride: false,
    groupWeight: 100,
    role: 0,
    ignoreBudget: false,
  };
}

async function toolCharacters(): Promise<CharacterItem[]> {
  return JSON.parse(await Tavern.listCharacters()) as CharacterItem[];
}

async function toolFindCharacter(name: string): Promise<CharacterItem> {
  const wanted = name.trim().toLowerCase();
  const all = await toolCharacters();
  const found = all.find(
    (character) =>
      character.name.toLowerCase() === wanted ||
      characterId(character).toLowerCase() === wanted,
  );
  if (!found) throw new Error(`找不到角色「${name}」`);
  return found;
}

async function toolWorldBooks(): Promise<WorldBookItem[]> {
  return JSON.parse(await Tavern.listWorldBooks()) as WorldBookItem[];
}

async function toolFindWorldBook(ref: string): Promise<WorldBookItem> {
  const wanted = ref.trim().toLowerCase();
  const books = await toolWorldBooks();
  const found = books.find(
    (book) =>
      book.file_id.toLowerCase() === wanted ||
      (book.name ?? "").toLowerCase() === wanted ||
      `${(book.name ?? "").toLowerCase()}.json` === wanted,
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
  const wanted = ref.trim().toLowerCase();
  const presets = await toolPromptPresetRecords();
  const found = presets.find(
    (preset) =>
      preset.id.toLowerCase() === wanted ||
      preset.name.toLowerCase() === wanted,
  );
  if (!found) throw new Error(`找不到提示词预设「${ref}」`);
  return found;
}

async function toolPersonaLibrary(): Promise<PersonaLibrary> {
  return JSON.parse(await Tavern.listPersonas()) as PersonaLibrary;
}

async function toolFindPersona(ref: string): Promise<Persona> {
  const wanted = ref.trim().toLowerCase();
  const library = await toolPersonaLibrary();
  const found = library.personas.find(
    (persona) =>
      persona.id.toLowerCase() === wanted ||
      persona.name.toLowerCase() === wanted,
  );
  if (!found) throw new Error(`找不到人设「${ref}」`);
  return found;
}

async function executeRoxyTool(name: string, argsValue: unknown): Promise<string> {
  const args = toolObject(argsValue);
  if (name === "get_app_state") {
    const cfg = config();
    const list = await toolCharacters();
    const books = await toolWorldBooks();
    const presets = await toolPromptPresetRecords();
    const library = await toolPersonaLibrary();
    return JSON.stringify({
      model_configured: cfg.base_url.trim() !== "" && cfg.model.trim() !== "",
      provider: cfg.provider,
      api_format: cfg.api_format,
      model: cfg.model,
      active_persona: library.personas.find((p) => p.id === library.active_id)?.name ?? null,
      active_preset: presets.find((p) => p.id === config().active_prompt_preset_id)?.name ?? null,
      active_world_books: cfg.active_world_books,
      characters: list.map((c) => c.name),
      world_books: books.map((b) => b.name || b.file_id),
      prompt_presets: presets.map((p) => p.name),
      personas: library.personas.map((p) => p.name),
      selected_character: selected()?.name ?? null,
      current_chat: currentChat()?.file_name ?? null,
    });
  }
  if (name === "list_characters") {
    const list = await toolCharacters();
    const result = [];
    for (const character of list) {
      let chatCount = 0;
      try {
        chatCount = (JSON.parse(await Tavern.characterChats(characterId(character))) as ChatItem[]).length;
      } catch {
        chatCount = 0;
      }
      const book = character.character_book as Record<string, unknown> | null;
      result.push({
        name: character.name,
        avatar_id: characterId(character),
        creator: character.creator,
        version: character.character_version,
        tags: character.tags,
        built_in: isRoxyCharacter(character),
        linked_world: toolObject(character.extensions).world ?? null,
        embedded_book_entries: Array.isArray(book?.entries) ? book!.entries.length : 0,
        chat_count: chatCount,
      });
    }
    return JSON.stringify({ characters: result });
  }
  if (name === "get_character") {
    const character = await toolFindCharacter(toolText(args.name));
    return JSON.stringify({
      name: character.name,
      description: character.description,
      personality: character.personality,
      scenario: character.scenario,
      first_mes: character.first_mes,
      mes_example: character.mes_example,
      system_prompt: character.system_prompt,
      post_history_instructions: character.post_history_instructions,
      creator_notes: character.creator_notes,
      tags: character.tags,
      alternate_greetings: character.alternate_greetings,
      nickname: character.nickname,
      creator: character.creator,
      version: character.character_version,
      character_book: character.character_book,
      extensions: character.extensions,
    });
  }
  if (name === "create_character") {
    const rawName = toolText(args.name).trim();
    if (!rawName) throw new Error("角色名称不能为空");
    const fields = toolCharacterFields(args);
    if (!fields.name.trim()) fields.name = rawName;
    let cardJson: string;
    if (Array.isArray(args.character_book_entries)) {
      const book = toolCharacterBookFromArgs(args.character_book_entries, fields.name);
      cardJson = await Tavern.buildCharacterCard(
        JSON.stringify(fields),
        JSON.stringify({ spec: "chara_card_v2", spec_version: "2.0", creator: "酒馆", character_version: "1.0", character_book: book }),
      );
    } else {
      cardJson = await Tavern.buildCharacterCard(JSON.stringify(fields), "");
    }
    const created = JSON.parse(await Tavern.createCharacter(cardJson)) as CharacterItem;
    await refreshCharactersInternal();
    return JSON.stringify({ ok: true, created: { name: created.name, avatar_id: characterId(created) } });
  }
  if (name === "update_character") {
    const character = await toolFindCharacter(toolText(args.name));
    if (isRoxyCharacter(character)) throw new Error("Roxy 是内置助手，不能修改");
    const patch = toolObject(args.patch);
    const fields = toolCharacterFields({ ...patch, name: patch.name ?? character.name }, character);
    const cardJson = await Tavern.buildCharacterCard(JSON.stringify(fields), JSON.stringify(character));
    const updated = JSON.parse(await Tavern.updateCharacter(characterId(character), cardJson)) as CharacterItem;
    await refreshCharactersInternal();
    if (selected()?.avatar === updated.avatar) selected.set(updated);
    return JSON.stringify({ ok: true, updated: updated.name });
  }
  if (name === "delete_character") {
    const character = await toolFindCharacter(toolText(args.name));
    if (isRoxyCharacter(character)) throw new Error("Roxy 是内置助手，不能删除");
    const confirmed = await confirmDelete({
      title: "删除角色",
      description: `删除「${character.name}」及其聊天记录后无法恢复。`,
      confirmLabel: "删除角色",
    });
    if (!confirmed) throw new Error("用户取消删除");
    await Tavern.deleteCharacter(characterId(character));
    chatListCache.delete(character.avatar);
    await refreshCharactersInternal();
    return JSON.stringify({ ok: true, deleted: character.name });
  }
  if (name === "get_character_book") {
    const character = await toolFindCharacter(toolText(args.name));
    const view = JSON.parse(await Tavern.getCharacterBook(characterId(character))) as { book: unknown; world: string };
    const draft = JSON.parse(await Tavern.parseCharacterBook(JSON.stringify(view.book ?? null), character.name));
    return JSON.stringify({ character: character.name, world: view.world, book: draft });
  }
  if (name === "save_character_book") {
    const character = await toolFindCharacter(toolText(args.name));
    if (isRoxyCharacter(character)) throw new Error("Roxy 的内置世界书是只读的");
    const view = JSON.parse(await Tavern.getCharacterBook(characterId(character))) as { book: unknown; world: string };
    const current = toolObject(view.book);
    const book = toolCharacterBookFromArgs(args.entries, character.name, current);
    if (args.book_name !== undefined) book.name = toolText(args.book_name);
    if (args.description !== undefined) book.description = toolText(args.description);
    await Tavern.saveCharacterBook(characterId(character), JSON.stringify(book));
    await refreshCharactersInternal();
    return JSON.stringify({ ok: true, character: character.name, entries: Array.isArray(args.entries) ? args.entries.length : 0 });
  }
  if (name === "list_world_books") {
    const books = await toolWorldBooks();
    return JSON.stringify({
      active: config().active_world_books,
      books: books.map((book) => ({
        file_id: book.file_id,
        name: book.name || book.file_id,
        built_in: isRoxyManualBook(book.file_id),
      })),
    });
  }
  if (name === "get_world_book") {
    const book = await toolFindWorldBook(toolText(args.book));
    const entries = await toolWorldEntries(book);
    return JSON.stringify({ file_id: book.file_id, name: book.name || book.file_id, built_in: isRoxyManualBook(book.file_id), entries });
  }
  if (name === "create_world_book") {
    const rawName = toolText(args.name).trim();
    if (!rawName) throw new Error("世界书名称不能为空");
    const existing = await toolWorldBooks();
    const names = new Set(existing.map((book) => book.name || book.file_id));
    let name = rawName;
    let suffix = 2;
    while (names.has(name)) {
      name = `${rawName} ${suffix}`;
      suffix += 1;
    }
    const list = Array.isArray(args.entries) ? args.entries : [];
    const entries: Record<string, unknown> = {};
    list.forEach((entry, index) => {
      entries[String(index)] = toolWorldEntryDocument(toolObject(entry), index);
    });
    const imported = JSON.parse(await Tavern.importWorldBook(`${name}.json`, new TextEncoder().encode(JSON.stringify({ name, description: toolText(args.description), entries })))) as { name: string };
    await loadWorldBooks();
    return JSON.stringify({ ok: true, name, file_id: imported.name, entries: list.length });
  }
  if (name === "add_world_entry") {
    const book = await toolFindWorldBook(toolText(args.book));
    if (isRoxyManualBook(book.file_id)) throw new Error(`《${ROXY_MANUAL_NAME}》是内置世界书，不能修改`);
    const patch = JSON.parse(await Tavern.normalizeWorldEntryDraft(JSON.stringify(toolObject(args.entry)))) as WorldEntryPatch;
    await Tavern.addWorldEntry(book.file_id, JSON.stringify(patch));
    if (selectedBookName() === book.file_id) await loadWorldBooks(book.file_id);
    else await loadWorldBooks();
    return JSON.stringify({ ok: true, book: book.name || book.file_id, comment: patch.comment });
  }
  if (name === "update_world_entry") {
    const book = await toolFindWorldBook(toolText(args.book));
    if (isRoxyManualBook(book.file_id)) throw new Error(`《${ROXY_MANUAL_NAME}》是内置世界书，不能修改`);
    const entries = await toolWorldEntries(book);
    const wanted = toolText(args.entry_id);
    const existing = entries.find((entry) => entry.id === wanted || entry.comment === wanted);
    if (!existing) throw new Error(`找不到世界书条目「${wanted}」`);
    const merged = { ...existing, ...toolObject(args.patch), comment: toolObject(args.patch).comment ?? existing.comment, keys: toolObject(args.patch).keys ?? existing.keys, content: toolObject(args.patch).content ?? existing.content };
    const patch = JSON.parse(await Tavern.normalizeWorldEntryDraft(JSON.stringify(merged))) as WorldEntryPatch;
    await Tavern.saveWorldEntry(book.file_id, existing.id, JSON.stringify(patch));
    await loadWorldBooks(book.file_id);
    return JSON.stringify({ ok: true, book: book.name || book.file_id, entry_id: existing.id });
  }
  if (name === "delete_world_entry") {
    const book = await toolFindWorldBook(toolText(args.book));
    if (isRoxyManualBook(book.file_id)) throw new Error(`《${ROXY_MANUAL_NAME}》是内置世界书，不能修改`);
    const entries = await toolWorldEntries(book);
    const wanted = toolText(args.entry_id);
    const existing = entries.find((entry) => entry.id === wanted || entry.comment === wanted);
    if (!existing) throw new Error(`找不到世界书条目「${wanted}」`);
    const confirmed = await confirmDelete({
      title: "删除世界书条目",
      description: `删除「${existing.comment || `条目 #${existing.id}`}」后无法恢复。`,
      confirmLabel: "删除条目",
    });
    if (!confirmed) throw new Error("用户取消删除");
    await Tavern.deleteWorldEntry(book.file_id, existing.id);
    await loadWorldBooks(book.file_id);
    return JSON.stringify({ ok: true, book: book.name || book.file_id, entry_id: existing.id });
  }
  if (name === "delete_world_book") {
    const book = await toolFindWorldBook(toolText(args.book));
    if (isRoxyManualBook(book.file_id)) throw new Error(`《${ROXY_MANUAL_NAME}》是内置世界书，不能删除`);
    const confirmed = await confirmDelete({
      title: "删除世界书",
      description: `删除《${book.name || book.file_id}》后无法恢复。`,
      confirmLabel: "删除世界书",
    });
    if (!confirmed) throw new Error("用户取消删除");
    await Tavern.deleteWorldBook(book.file_id);
    if (config().active_world_books.includes(book.file_id)) {
      await saveOptions({ active_world_books: config().active_world_books.filter((item) => item !== book.file_id) });
    }
    await loadWorldBooks();
    return JSON.stringify({ ok: true, deleted: book.name || book.file_id });
  }
  if (name === "set_active_world_books") {
    const requested = toolList(args.books);
    const books = await toolWorldBooks();
    const ids = requested.map((item) => {
      const found = books.find((book) => book.file_id === item || (book.name || book.file_id) === item);
      if (!found) throw new Error(`找不到世界书「${item}」`);
      return found.file_id;
    });
    await saveOptions({ active_world_books: [...new Set(ids)] });
    return JSON.stringify({ ok: true, active_world_books: config().active_world_books });
  }
  if (name === "list_personas") {
    return JSON.stringify(await toolPersonaLibrary());
  }
  if (name === "save_persona") {
    const library = await savePersona({
      ...(args.id ? { id: toolText(args.id) } : {}),
      name: toolText(args.name),
      description: args.description !== undefined ? toolText(args.description) : undefined,
      avatar: args.avatar !== undefined ? toolText(args.avatar) : undefined,
      color: args.color !== undefined ? toolText(args.color) : undefined,
      world_book: args.world_book !== undefined ? toolText(args.world_book) : undefined,
    } as Partial<Persona>);
    return JSON.stringify({ ok: true, library });
  }
  if (name === "set_active_persona") {
    const persona = await toolFindPersona(toolText(args.persona));
    const library = await setActivePersona(persona.id);
    return JSON.stringify({ ok: true, library });
  }
  if (name === "delete_persona") {
    const persona = await toolFindPersona(toolText(args.persona));
    const confirmed = await confirmDelete({
      title: "删除人设",
      description: `删除人设「${persona.name || persona.id}」后无法恢复。`,
      confirmLabel: "删除人设",
    });
    if (!confirmed) throw new Error("用户取消删除");
    const library = await deletePersona(persona.id);
    return JSON.stringify({ ok: true, library });
  }
  if (name === "list_prompt_presets") {
    const raw = JSON.parse(await Tavern.listPromptPresets()) as PromptPresetLibrary;
    return JSON.stringify({
      active_id: raw.active_id,
      presets: raw.presets.map((preset) => ({
        id: preset.id,
        name: preset.name,
        built_in: preset.name === ROXY_PROMPT_PRESET_NAME,
        layers: Array.isArray(preset.layers) ? preset.layers.length : null,
        post_history_instructions: preset.post_history_instructions,
        regex_scripts: preset.regex_scripts?.length ?? 0,
      })),
    });
  }
  if (name === "get_prompt_preset") {
    return JSON.stringify(await toolFindPreset(toolText(args.preset)));
  }
  if (name === "save_prompt_preset") {
    const existing = args.id ? await toolFindPreset(toolText(args.id)) : null;
    if (existing?.name === ROXY_PROMPT_PRESET_NAME || toolText(args.name) === ROXY_PROMPT_PRESET_NAME) {
      throw new Error(`《${ROXY_PROMPT_PRESET_NAME}》是内置预设，不能修改`);
    }
    const payload: PromptPreset = {
      ...(existing ?? {}),
      id: existing?.id ?? null,
      name: toolText(args.name, existing?.name ?? ""),
      layers: args.layers !== undefined ? (args.layers as PromptPreset["layers"]) : existing?.layers ?? null,
      disabled_layers: args.disabled_layers !== undefined ? toolList(args.disabled_layers) : existing?.disabled_layers ?? [],
      post_history_instructions: args.post_history_instructions !== undefined ? toolText(args.post_history_instructions) : existing?.post_history_instructions ?? null,
      regex_scripts: args.regex_scripts !== undefined ? (args.regex_scripts as PromptPreset["regex_scripts"]) : existing?.regex_scripts ?? [],
    };
    if (!payload.name.trim()) throw new Error("预设名称不能为空");
    const saved = await savePromptPreset(payload);
    return JSON.stringify({ ok: true, id: saved?.id ?? null, name: saved?.name ?? payload.name });
  }
  if (name === "set_active_prompt_preset") {
    const preset = await toolFindPreset(toolText(args.preset));
    const saved = await setActivePromptPreset(preset.id);
    return JSON.stringify({ ok: true, active: saved?.name ?? null });
  }
  if (name === "delete_prompt_preset") {
    const preset = await toolFindPreset(toolText(args.preset));
    if (preset.name === ROXY_PROMPT_PRESET_NAME) {
      throw new Error(`《${ROXY_PROMPT_PRESET_NAME}》是内置预设，不能删除`);
    }
    const confirmed = await confirmDelete({
      title: "删除提示词预设",
      description: `删除预设「${preset.name}」后无法恢复。`,
      confirmLabel: "删除预设",
    });
    if (!confirmed) throw new Error("用户取消删除");
    const library = await deletePromptPreset(preset.id);
    return JSON.stringify({ ok: true, library });
  }
  if (name === "list_chats") {
    const filter = toolText(args.character).trim().toLowerCase();
    const all = await toolCharacters();
    const groupTargets = groups().map(groupVirtualCharacter);
    const targets = filter
      ? [...all, ...groupTargets].filter(
          (target) =>
            target.name.toLowerCase() === filter ||
            characterId(target).toLowerCase() === filter,
        )
      : [...all, ...groupTargets];
    const result = [];
    for (const target of targets) {
      try {
        const items = JSON.parse(await Tavern.characterChats(characterId(target))) as ChatItem[];
        for (const item of items) {
          result.push({
            character: target.name,
            character_id: characterId(target),
            file: item.file_name,
            messages: item.chat_items,
            last_message: item.last_message,
            last_date: item.last_message_date,
          });
        }
      } catch {
        // Ignore targets without a chat directory.
      }
    }
    return JSON.stringify({ chats: result });
  }
  if (name === "read_chat") {
    const character = await toolFindCharacter(toolText(args.character));
    const chat = JSON.parse(await Tavern.readChat(characterId(character), toolText(args.file))) as ChatData;
    return JSON.stringify({
      character: character.name,
      file: chat.file_name,
      messages: chat.messages.map((message, index) => ({
        index,
        name: message.name,
        is_user: message.is_user,
        is_system: message.is_system,
        mes: message.mes.length > 2000 ? `${message.mes.slice(0, 2000)}…` : message.mes,
      })),
    });
  }
  if (name === "create_chat") {
    const character = await toolFindCharacter(toolText(args.character));
    if (isRoxyCharacter(character)) throw new Error("Roxy 只有唯一永久会话，不能新建");
    const initial = args.first_message !== undefined ? toolText(args.first_message) : character.first_mes;
    const created = JSON.parse(await Tavern.createChat(characterId(character), config().user_name, initial)) as ChatData;
    const bindings: Record<string, unknown> = {};
    if (typeof args.persona_id === "string") bindings.persona_id = args.persona_id;
    if (typeof args.prompt_preset_id === "string") bindings.prompt_preset_id = args.prompt_preset_id;
    if (Array.isArray(args.active_world_books)) bindings.active_world_books = toolList(args.active_world_books);
    if (Object.keys(bindings).length > 0) {
      await Tavern.saveChatBindings(characterId(character), created.file_name, JSON.stringify(bindings));
    }
    await refreshChatList(character);
    return JSON.stringify({ ok: true, character: character.name, file: created.file_name });
  }
  if (name === "rename_chat") {
    const character = await toolFindCharacter(toolText(args.character));
    if (isRoxyCharacter(character)) throw new Error("Roxy 的内置会话不支持重命名");
    const renamed = await Tavern.renameChat(characterId(character), toolText(args.file), toolText(args.new_name));
    await refreshChatList(character);
    return JSON.stringify({ ok: true, file: renamed });
  }
  if (name === "delete_chat") {
    const character = await toolFindCharacter(toolText(args.character));
    if (isRoxyCharacter(character)) throw new Error("Roxy 的内置会话不能删除");
    const file = toolText(args.file);
    const confirmed = await confirmDelete({
      title: "删除聊天",
      description: `删除「${character.name}」的会话「${file}」后无法恢复。`,
      confirmLabel: "删除聊天",
    });
    if (!confirmed) throw new Error("用户取消删除");
    await Tavern.deleteChat(characterId(character), file);
    await refreshChatList(character);
    if (selected()?.avatar === character.avatar && currentChat()?.file_name === file) {
      currentChat.set(null);
    }
    return JSON.stringify({ ok: true, deleted: file });
  }
  if (name === "get_chat_bindings") {
    const character = await toolFindCharacter(toolText(args.character));
    const raw = await Tavern.getChatBindings(characterId(character), toolText(args.file));
    return raw;
  }
  if (name === "set_chat_bindings") {
    const character = await toolFindCharacter(toolText(args.character));
    const file = toolText(args.file);
    const patch: Record<string, unknown> = {};
    for (const key of ["prompt_preset_id", "persona_id", "chat_lore", "active_world_books", "prompt_override"]) {
      if (Object.prototype.hasOwnProperty.call(args, key)) patch[key] = args[key];
    }
    const raw = await Tavern.saveChatBindings(characterId(character), file, JSON.stringify(patch));
    const view = JSON.parse(raw) as ChatBindingsView;
    if (selected()?.avatar === character.avatar && currentChat()?.file_name === file) {
      chatBindings.set(view);
      chatBindingsRevision.update((value) => value + 1);
    }
    return JSON.stringify(view);
  }
  if (name === "get_config") {
    const cfg = config();
    return JSON.stringify({
      provider: cfg.provider,
      api_format: cfg.api_format,
      base_url: cfg.base_url,
      model: cfg.model,
      has_key: cfg.has_key,
      context_window: cfg.context_window,
      temperature: cfg.temperature,
      max_tokens: cfg.max_tokens,
      top_p: cfg.top_p,
      top_k: cfg.top_k,
      active_persona_id: cfg.active_persona_id,
      active_prompt_preset_id: cfg.active_prompt_preset_id,
      active_world_books: cfg.active_world_books,
      world_info: cfg.world_info,
      stop_strings: cfg.stop_strings,
      global_variables: cfg.global_variables,
    });
  }
  if (name === "update_model_config") {
    const patch: Record<string, unknown> = {};
    for (const key of ["provider", "api_format", "base_url", "model", "temperature", "max_tokens", "top_p", "context_window"]) {
      if (Object.prototype.hasOwnProperty.call(args, key)) patch[key] = args[key];
    }
    const updated = await saveModelSettings(patch);
    return JSON.stringify({ ok: true, provider: updated.provider, api_format: updated.api_format, base_url: updated.base_url, model: updated.model });
  }
  if (name === "update_world_info_settings") {
    const saved = await saveWorldInfoSettings(toolObject(args.patch) as Partial<WorldInfoSettings>);
    return JSON.stringify({ ok: true, world_info: saved });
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
        : isRoxyCharacter(character)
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
    () => reloadChat(character, file),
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
  if (preset && preset.name === ROXY_PROMPT_PRESET_NAME) {
    throw new Error("《Roxy 助手》是内置预设，不能修改。");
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
  if (target?.name === ROXY_PROMPT_PRESET_NAME) {
    throw new Error("《Roxy 助手》是内置预设，不能删除。");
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
  if (isRoxyManualBook(book.file_id)) {
    worldNotice.set(`《${ROXY_MANUAL_NAME}》是 Roxy 的内置世界书，不能删除。`);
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
  if (isRoxyManualBook(fileId)) {
    worldNotice.set(`《${ROXY_MANUAL_NAME}》是 Roxy 的内置世界书，不能修改。`);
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
  if (isRoxyManualBook(fileId)) {
    worldNotice.set(`《${ROXY_MANUAL_NAME}》是 Roxy 的内置世界书，不能修改。`);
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
  if (isRoxyManualBook(fileId)) {
    worldNotice.set(`《${ROXY_MANUAL_NAME}》是 Roxy 的内置世界书，不能修改。`);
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
