import { effect } from "nsh";
import {
  chatTargets,
  currentChat,
  groupForCharacter,
  loadAllChatLists,
  loadChatBindings,
  refreshContextStats,
  searchChatsByContent,
  selected,
  sendGroupTurn,
  sending,
} from "../../store";
import { ensureCharacterSprites } from "../../sprites";
import { config } from "../../store";

export function createChatEffects(deps: { chatQuery: () => string }) {
  effect(() => {
    const list = chatTargets();
    if (list.length > 0) void loadAllChatLists();
  });

  effect(() => {
    const character = selected();
    if (!character) return;
    const timer = setTimeout(() => void ensureCharacterSprites(character), 0);
    return () => clearTimeout(timer);
  });


  let lastBindingKey = "";
  effect(() => {
    const character = selected();
    const chat = currentChat();
    const key = `${character?.avatar ?? ""}:${chat?.file_name ?? ""}`;
    if (!character || !chat || key === lastBindingKey) return;
    lastBindingKey = key;
    void loadChatBindings().catch(() => undefined);
  });

  effect(() => {
    const query = deps.chatQuery().trim();
    const count = chatTargets().length;
    if (!query || count === 0) return;
    const timer = setTimeout(() => {
      if (deps.chatQuery().trim() === query) void searchChatsByContent(query);
    }, 200);
    return () => clearTimeout(timer);
  });

  effect(() => {
    const character = selected();
    const chat = currentChat();
    config().max_tokens;
    config().context_window;
    if (!character || !chat) return;
    void refreshContextStats(character, chat.file_name);
  });

  let wasSending = false;
  let autoGroupTimer: ReturnType<typeof setTimeout> | undefined;
  effect(() => {
    const isSending = sending();
    const character = selected();
    const chat = currentChat();
    const group = character ? groupForCharacter(character) : undefined;
    if (autoGroupTimer) {
      clearTimeout(autoGroupTimer);
      autoGroupTimer = undefined;
    }
    const finished = wasSending && !isSending;
    wasSending = isSending;
    if (!finished || !group || group.auto_mode !== true || !chat) return;
    const last = chat.messages[chat.messages.length - 1];
    if (!last || last.is_user) return;
    const delayMs = Math.max(1, group.auto_mode_delay ?? 5) * 1000;
    autoGroupTimer = setTimeout(() => {
      autoGroupTimer = undefined;
      void sendGroupTurn(group.id);
    }, delayMs);
    return () => {
      if (autoGroupTimer) {
        clearTimeout(autoGroupTimer);
        autoGroupTimer = undefined;
      }
    };
  });
}
