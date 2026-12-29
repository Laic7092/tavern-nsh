import { signal } from "nsh";
import {
  chatError,
  charactersError,
  groupError,
  notice,
  page,
} from "../../store";
import { toastSignal } from "../../toast";
import { createChatCheckpoints } from "./chatCheckpoints";
import { createChatMedia } from "./chatMedia";
import { createChatSelectors } from "./chatSelectors";
import { createChatScroll } from "./chatScroll";
import { createChatEffects } from "./chatEffects";
import { createChatActions } from "./chatActions";
import { createChatHeaderActions } from "./chatHeaderActions";

export function createChatSession() {
  const chatQuery = signal("");
  const renamingChat = signal(false);
  const renameDraft = signal("");
  const editingIndex = signal(-1);
  const editingText = signal("");
  const expandedReasoningIndex = signal(-1);
  const tokenDialogIndex = signal(-1);
  const contextOpen = signal(false);
  const sidebarCollapsed = signal(false);
  const collapsedCharacter = signal("");
  const quickTrayOpen = signal(false);
  const expandedChats = signal<string[]>([]);
  const collapsedChats = signal<{ file: string; nodes: string[] }>({
    file: "",
    nodes: [],
  });
  const showHiddenMessages = signal(false);

  const checkpoints = createChatCheckpoints();
  const media = createChatMedia();
  const data = createChatSelectors({
    chatQuery,
    showHiddenMessages,
    expandedChats,
    collapsedChats,
    collapsedCharacter,
  });
  const scroll = createChatScroll();
  createChatEffects({ chatQuery });
  const actions = createChatActions({
    contextOpen,
    setContextOpen: (value) => contextOpen.set(value),
    setEditingIndex: (value) => editingIndex.set(value),
    setRenamingChat: (value) => renamingChat.set(value),
    renameDraft,
    setRenameDraft: (value) => renameDraft.set(value),
    expandedChats,
    setExpandedChats: (value) => expandedChats.set(value),
    collapsedChats,
    setCollapsedChats: (value) => collapsedChats.set(value),
    collapsedCharacter,
    setCollapsedCharacter: (value) => collapsedCharacter.set(value),
    setQuickTrayOpen: (value) => quickTrayOpen.set(value),
    showHiddenMessages,
    setShowHiddenMessages: (value) => showHiddenMessages.set(value),
    setFollowOutput: (value) => scroll.followOutput.set(value),
    chatRows: data.chatRows,
    currentChildCount: data.currentChildCount,
    openCheckpointsDialog: checkpoints.openCheckpointsDialog,
    transcribeAudioFile: media.transcribeAudioFile,
  });
  const header = createChatHeaderActions({
    selectConversationContext: actions.selectConversationContext,
  });

  toastSignal(() => notice(), () => notice.set(""), {
    testID: "notice-text",
    when: () => page() === "chat",
  });
  toastSignal(() => chatError(), () => chatError.set(""), {
    tone: "error",
    testID: "chat-error",
  });
  toastSignal(() => charactersError(), () => charactersError.set(""), {
    tone: "error",
    testID: "characters-error",
    when: () => page() === "chat",
  });
  toastSignal(() => groupError(), () => groupError.set(""), {
    tone: "error",
    testID: "group-error",
    when: () => page() === "chat",
  });

  return {
    ui: {
      chatQuery,
      renamingChat,
      renameDraft,
      editingIndex,
      editingText,
      expandedReasoningIndex,
      tokenDialogIndex,
      contextOpen,
      sidebarCollapsed,
      collapsedCharacter,
      quickTrayOpen,
      expandedChats,
      collapsedChats,
      showHiddenMessages,
    },
    data,
    actions,
    media,
    checkpoints,
    scroll,
    header,
  };
}

export type ChatSession = ReturnType<typeof createChatSession>;
