import { AlertDialog } from "nsh/base";
import { confirmDelete as confirmDestructiveDelete } from "../../components/ui";
import {
  allChats,
  chatStack,
  continueReply,
  currentChat,
  deleteChat,
  duplicateChat,
  exportChat,
  exportChatTxt,
  impersonateReply,
  loadWorldBooks,
  nudgeReply,
  openChat,
  openChatPane,
  pickAttachment,
  regenerateReply,
  renameChat,
  selectCharacter,
  selected,
  sending,
  sendMessage,
  startNewChatFor,
} from "../../store";
import { draft, pendingAttachments } from "../../store";
import { loadQuickReplySets } from "../../quickReplies";
import { isSlashCommand, executeSlashScript } from "../../slashCommands";
import { isCompact } from "../../adaptation";
import { fileStem } from "../../fileFormats";
import { buildChatTree, chatRowKey, type ChatRow } from "./chatModel";
import type { CharacterItem, ChatItem } from "../../types";

export interface ChatActionsDeps {
  contextOpen: () => boolean;
  setContextOpen: (value: boolean) => void;
  setEditingIndex: (value: number) => void;
  setRenamingChat: (value: boolean) => void;
  renameDraft: () => string;
  setRenameDraft: (value: string) => void;
  expandedChats: () => string[];
  setExpandedChats: (value: string[]) => void;
  collapsedChats: () => { file: string; nodes: string[] };
  setCollapsedChats: (value: { file: string; nodes: string[] }) => void;
  collapsedCharacter: () => string;
  setCollapsedCharacter: (value: string) => void;
  setQuickTrayOpen: (value: boolean) => void;
  showHiddenMessages: () => boolean;
  setShowHiddenMessages: (value: boolean) => void;
  setFollowOutput: (value: boolean) => void;
  chatRows: () => ChatRow[];
  currentChildCount: () => number;
  openCheckpointsDialog: (position?: number) => void | Promise<void>;
  transcribeAudioFile: () => void | Promise<void>;
}

export function createChatActions(deps: ChatActionsDeps) {
  function submitDraft() {
    const text = draft().trim();
    const hasAttachments = pendingAttachments().length > 0;
    if (sending() || (text === "" && !hasAttachments)) return;
    if (text !== "" && isSlashCommand(text)) {
      draft.set("");
      deps.setFollowOutput(true);
      void executeSlashScript(text);
      return;
    }
    deps.setFollowOutput(true);
    void sendMessage();
  }



  function openConversationContext() {
    void loadWorldBooks();
    void loadQuickReplySets();
    if (isCompact()) {
      const routes = chatStack.routes();
      if (routes[routes.length - 1] !== "context") chatStack.push("context");
    } else {
      deps.setContextOpen(true);
    }
  }

  function closeConversationContext() {
    if (isCompact()) {
      const routes = chatStack.routes();
      if (routes[routes.length - 1] === "context") chatStack.pop();
    } else {
      deps.setContextOpen(false);
    }
  }

  function pickChat(character: CharacterItem, chat: ChatItem) {
    if (sending()) return;
    deps.setEditingIndex(-1);
    if (isCompact()) deps.setContextOpen(false);
    deps.setFollowOutput(true);
    openChatPane();
    void openChat(chat, character);
  }

  function beginNewChatWith(character: CharacterItem) {
    if (sending()) return;
    deps.setEditingIndex(-1);
    if (isCompact()) deps.setContextOpen(false);
    deps.setFollowOutput(true);
    openChatPane();
    void startNewChatFor(character);
  }

  async function openChatManagerFor(
    character: CharacterItem,
    chat: ChatItem,
    mode: "default" | "rename" = "default",
  ) {
    if (sending()) return;
    deps.setEditingIndex(-1);
    if (isCompact()) deps.setContextOpen(false);
    deps.setFollowOutput(true);
    await openChat(chat, character);
    if (currentChat()?.file_name !== chat.file_name) return;
    if (selected()?.avatar !== character.avatar) return;
    if (isCompact()) openChatPane();
    deps.setRenamingChat(mode === "rename");
    if (mode === "rename") deps.setRenameDraft(fileStem(chat.file_name));
  }

  async function confirmDeleteChatFor(
    character: CharacterItem,
    chat: ChatItem,
  ) {
    if (sending()) return;
    deps.setEditingIndex(-1);
    const related = allChats()
      .filter((entry) => entry.character.avatar === character.avatar)
      .map((entry) => entry.chat);
    const childCount = (buildChatTree(related).children.get(chat.file_name) ?? []).length;
    if (childCount > 0) {
      const result = await AlertDialog.show({
        title: "删除聊天",
        description: `当前聊天有 ${childCount} 个子分支，请选择删除方式。`,
        actions: [
          { id: "cancel", label: "取消", role: "cancel" },
          { id: "promote", label: "仅删除当前分支", role: "destructive" },
          { id: "tree", label: "删除整个分支树", role: "destructive" },
        ],
      });
      if (result.action === "promote") void deleteChat(character, chat.file_name, "promote");
      else if (result.action === "tree") void deleteChat(character, chat.file_name, "tree");
      return;
    }
    const ok = await confirmDestructiveDelete({
      title: "删除聊天",
      description: "删除后无法恢复，确定删除当前聊天吗？",
      confirmLabel: "确认删除",
    });
    if (ok) void deleteChat(character, chat.file_name);
  }

  function beginRenameChat() {
    const chat = currentChat();
    if (!chat) return;
    deps.setRenameDraft(fileStem(chat.file_name));
    deps.setRenamingChat(true);
  }

  async function beginDeleteChat() {
    if (!currentChat() || sending()) return;
    deps.setRenamingChat(false);
    if (deps.currentChildCount() > 0) {
      const result = await AlertDialog.show({
        title: "删除聊天",
        description: `当前聊天有 ${deps.currentChildCount()} 个子分支，请选择删除方式。`,
        actions: [
          { id: "cancel", label: "取消", role: "cancel" },
          { id: "promote", label: "仅删除当前分支", role: "destructive" },
          { id: "tree", label: "删除整个分支树", role: "destructive" },
        ],
      });
      if (result.action === "promote") deleteCurrentChat("promote");
      else if (result.action === "tree") deleteCurrentChat("tree");
      return;
    }
    const ok = await confirmDestructiveDelete({
      title: "删除聊天",
      description: "删除后无法恢复，确定删除当前聊天吗？",
      confirmLabel: "确认删除",
    });
    if (ok) deleteCurrentChat("simple");
  }





  function runChatMenuAction(
    character: CharacterItem,
    chat: ChatItem,
    action: string,
  ) {
    const actions: Record<string, () => void> = {
      open: () => pickChat(character, chat),
      rename: () => void openChatManagerFor(character, chat, "rename"),
      checkpoints: () => {
        void (async () => {
          if (currentChat()?.file_name !== chat.file_name) {
            await openChat(chat, character);
          }
          await deps.openCheckpointsDialog();
        })();
      },
      duplicate: () => {
        void (async () => {
          await openChat(chat, character);
          await duplicateChat(character, chat.file_name);
        })();
      },
      "export-json": () => void exportChat(character, chat.file_name),
      "export-txt": () => void exportChatTxt(character, chat.file_name),
      delete: () => void confirmDeleteChatFor(character, chat),
    };
    actions[action]?.();
  }



  function duplicateCurrentChat() {
    const character = selected();
    const chat = currentChat();
    if (!character || !chat) return;
    void duplicateChat(character, chat.file_name);
  }

  function exportCurrentChat() {
    const character = selected();
    const chat = currentChat();
    if (!character || !chat) return;
    void exportChat(character, chat.file_name);
  }

  function exportCurrentChatTxt() {
    const character = selected();
    const chat = currentChat();
    if (!character || !chat) return;
    void exportChatTxt(character, chat.file_name);
  }

  function deleteCurrentChat(mode: "simple" | "promote" | "tree" = "simple") {
    const character = selected();
    const chat = currentChat();
    if (!character || !chat) return;
    void deleteChat(character, chat.file_name, mode);
  }

  function toggleChatExpanded(character: CharacterItem, fileName: string) {
    const key = chatRowKey(character, fileName);
    const row = deps.chatRows().find(
      (item) => chatRowKey(item.character, item.chat.file_name) === key,
    );
    const currentlyExpanded = row?.expanded ?? false;
    const expanded = deps.expandedChats();
    const currentFile = currentChat()?.file_name ?? "";
    const currentKey = selected()
      ? chatRowKey(selected()!, currentFile)
      : "";
    const collapsedState = deps.collapsedChats();
    const collapsed =
      collapsedState.file === currentKey ? collapsedState.nodes : [];
    if (currentlyExpanded) {
      deps.setCollapsedChats({
        file: currentKey,
        nodes: Array.from(new Set([...collapsed, key])),
      });
      deps.setExpandedChats(expanded.filter((item) => item !== key));
    } else {
      deps.setCollapsedChats({
        file: currentKey,
        nodes: collapsed.filter((item) => item !== key),
      });
      deps.setExpandedChats(Array.from(new Set([...expanded, key])));
    }
  }

  function runQuickAction(action: "continue" | "impersonate" | "nudge") {
    if (sending()) return;
    deps.setFollowOutput(true);
    const actions: Record<"continue" | "impersonate" | "nudge", () => void> = {
      continue: () => void continueReply(),
      impersonate: () => void impersonateReply(),
      nudge: () => void nudgeReply(),
    };
    actions[action]();
  }

  function runChatManageAction(id: string) {
    const actions: Record<string, () => void> = {
      rename: beginRenameChat,
      duplicate: duplicateCurrentChat,
      checkpoints: () => void deps.openCheckpointsDialog(-1),
      "export-json": exportCurrentChat,
      "export-txt": exportCurrentChatTxt,
      delete: () => void beginDeleteChat(),
    };
    actions[id]?.();
  }

  function runInputAction(id: string) {
    const actions: Record<string, () => void> = {
      attach: () => void pickAttachment(),
      quickreplies: () => deps.setQuickTrayOpen(true),
      regenerate: () => void regenerateReply(),
      continue: () => runQuickAction("continue"),
      impersonate: () => runQuickAction("impersonate"),
      nudge: () => runQuickAction("nudge"),
      context: selectConversationContext,
      hidden: () => deps.setShowHiddenMessages(!deps.showHiddenMessages()),
      transcribe: () => void deps.transcribeAudioFile(),
    };
    actions[id]?.();
  }

  async function saveRename() {
    const character = selected();
    const chat = currentChat();
    if (!character || !chat) return;
    const ok = await renameChat(character, chat.file_name, deps.renameDraft());
    if (ok) {
      deps.setRenamingChat(false);
      }
  }

  function selectConversationContext() {
    if (isCompact()) {
      const routes = chatStack.routes();
      if (routes[routes.length - 1] === "context") {
        chatStack.pop();
      } else {
        openConversationContext();
      }
      return;
    }
    if (deps.contextOpen()) {
      deps.setContextOpen(false);
    } else {
      openConversationContext();
    }
  }

  function focusCharacter(character: CharacterItem) {
    if (sending()) return;
    if (isCompact()) {
      deps.setEditingIndex(-1);
            deps.setContextOpen(false);
      if (selected()?.avatar !== character.avatar) {
        void selectCharacter(character);
      }
      return;
    }
    if (selected()?.avatar === character.avatar) {
      deps.setCollapsedCharacter(
        deps.collapsedCharacter() === character.avatar ? "" : character.avatar,
      );
      return;
    }
    deps.setCollapsedCharacter("");
    deps.setEditingIndex(-1);
        void selectCharacter(character);
  }
  return {
    submitDraft,
    openConversationContext,
    closeConversationContext,
    selectConversationContext,
    pickChat,
    beginNewChatWith,
    openChatManagerFor,
    confirmDeleteChatFor,
    beginRenameChat,
    beginDeleteChat,
    runChatMenuAction,
    duplicateCurrentChat,
    exportCurrentChat,
    exportCurrentChatTxt,
    deleteCurrentChat,
    toggleChatExpanded,
    runQuickAction,
    runChatManageAction,
    runInputAction,
    saveRename,
    focusCharacter,
  };
}
