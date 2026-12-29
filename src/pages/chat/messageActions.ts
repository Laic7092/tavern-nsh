import { Clipboard } from "nsh";
import {
  branchChat,
  clearMessageTranslation,
  currentChat,
  deleteMessage,
  deleteSwipe,
  editMessage,
  notice,
  regenerateReply,
  selected,
  sending,
  setMessageVisibility,
  translateMessage,
  translatingMessageIndex,
} from "../../store";
import type { ChatMessage } from "../../types";
import { t } from "../../i18n";
import { swipePosition } from "./chatModel";

export function messageActionItems(
  index: number,
  message: ChatMessage,
  isLast: boolean,
  swipeCount: number,
  options: { imageBusy: boolean; ttsBusy: boolean },
) {
    const visibility = message.visibility;
    const items: {
      id: string;
      label: string;
      testID: string;
      disabled?: boolean;
      destructive?: boolean;
    }[] = [
      { id: "copy", label: "复制消息", testID: `copy-message-${index}` },
      {
        id: "edit",
        label: "编辑消息",
        testID: `edit-message-${index}`,
        disabled: sending(),
      },
      {
        id: "branch",
        label: "从这里创建分支",
        testID: `branch-message-${index}`,
        disabled: sending(),
      },
      {
        id: "checkpoint",
        label: "保存为检查点",
        testID: `checkpoint-message-${index}`,
        disabled: sending(),
      },
      {
        id: "visibility-visible",
        label: "恢复显示",
        testID: `visibility-visible-${index}`,
        disabled: sending() || visibility === "visible",
      },
      {
        id: "visibility-prompt-only",
        label: "设为仅提示词（聊天中隐藏）",
        testID: `visibility-prompt-only-${index}`,
        disabled: sending() || visibility === "prompt_only",
      },
      {
        id: "visibility-hidden",
        label: "设为隐藏（不进入提示词）",
        testID: `visibility-hidden-${index}`,
        disabled: sending() || visibility === "hidden",
      },
    ];
    if ((message.extra?.token_probabilities?.length ?? 0) > 0) {
      items.push({
        id: "token-probabilities",
        label: "Token 概率 / 局部候选",
        testID: `token-prob-${index}`,
      });
    }
    items.push(
      {
        id: "translate",
        label: t("chat.action.translate"),
        testID: `translate-message-${index}`,
        disabled:
          sending() || translatingMessageIndex() >= 0 || !message.mes.trim(),
      },
      {
        id: "generate-image",
        label: t("chat.action.generateImage"),
        testID: `generate-image-message-${index}`,
        disabled: sending() || options.imageBusy,
      },
      {
        id: "speak",
        label: t("chat.action.speak"),
        testID: `speak-message-${index}`,
        disabled: sending() || options.ttsBusy || !message.mes.trim(),
      },
    );
    if (message.extra?.translation?.text) {
      items.push({
        id: "clear-translation",
        label: t("chat.action.clearTranslation"),
        testID: `clear-translation-message-${index}`,
        disabled: sending(),
      });
    }
    if (!message.is_user && isLast && !sending()) {
      items.push({
        id: "regenerate",
        label: "重新生成回复",
        testID: "regenerate-message",
      });
    }
    if (!message.is_user && swipeCount > 1) {
      items.push({
        id: "delete-swipe",
        label: "删除当前候选回复",
        testID: `delete-swipe-${index}`,
        disabled: sending(),
      });
    }
    items.push({
      id: "delete",
      label: "删除消息",
      testID: `delete-message-${index}`,
      disabled: sending(),
      destructive: true,
    });
    return items;
  }

export function applyTokenAlternative(
  messageIndex: number,
  tokenIndex: number,
  replacement: string,
  setTokenDialogIndex: (value: number) => void,
) {
    const character = selected();
    const chat = currentChat();
    const message = chat?.messages[messageIndex];
    const tokens = message?.extra?.token_probabilities ?? [];
    if (!character || !chat || tokens.length === 0 || sending()) return;
    const text = tokens
      .map((entry, index) =>
        index === tokenIndex ? replacement : entry.token,
      )
      .join("");
    setTokenDialogIndex(-1);
    void editMessage(character, chat.file_name, messageIndex, text);
    notice.set("已应用候选 Token");
  }

export function runMessageAction(
  index: number,
  message: ChatMessage,
  isLast: boolean,
  action: string,
  options: {
    openCheckpoints: (index: number) => void;
    openImageDialog: (message: ChatMessage, index: number) => void;
    speakMessage: (message: ChatMessage) => void;
    setEditingIndex: (index: number) => void;
    setEditingText: (text: string) => void;
    setTokenDialogIndex: (index: number) => void;
  },
) {
    const localActions: Record<string, () => void> = {
      copy: () => {
        void Clipboard.writeText(message.mes);
        notice.set("已复制消息");
      },
      edit: () => {
        options.setEditingText(message.mes);
        options.setEditingIndex(index);
      },
      "token-probabilities": () => options.setTokenDialogIndex(index),
    };
    const local = localActions[action];
    if (local) {
      local();
      return;
    }
    const character = selected();
    const chat = currentChat();
    if (!character || !chat) return;
    const actions: Record<string, () => void> = {
      branch: () => void branchChat(character, chat.file_name, index),
      checkpoint: () => options.openCheckpoints(index),
      translate: () =>
        void translateMessage(character, chat.file_name, index),
      "clear-translation": () =>
        void clearMessageTranslation(character, chat.file_name, index),
      "generate-image": () => options.openImageDialog(message, index),
      speak: () => options.speakMessage(message),
      "visibility-visible": () =>
        void setMessageVisibility(character, chat.file_name, index, "visible"),
      "visibility-prompt-only": () =>
        void setMessageVisibility(
          character,
          chat.file_name,
          index,
          "prompt_only",
        ),
      "visibility-hidden": () =>
        void setMessageVisibility(character, chat.file_name, index, "hidden"),
      regenerate: () => {
        if (isLast) void regenerateReply();
      },
      "delete-swipe": () =>
        void deleteSwipe(
          character,
          chat.file_name,
          index,
          swipePosition(message),
        ),
      delete: () => void deleteMessage(character, chat.file_name, index),
    };
    actions[action]?.();
  }
