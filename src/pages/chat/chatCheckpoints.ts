import { signal } from "nsh";
import { chatError, currentChat, chatStack, messageOf } from "../../store";
import {
  deleteChatCheckpoint,
  loadChatCheckpoints,
  restoreChatCheckpoint,
  saveChatCheckpoint,
} from "../../store";
import type { ChatCheckpointItem } from "../../types";

export function createChatCheckpoints() {
  const checkpointsOpen = signal(false);
  const checkpoints = signal<ChatCheckpointItem[]>([]);
  const checkpointName = signal("");
  const checkpointPosition = signal(-1);
  const checkpointSaving = signal(false);
  const confirmRestoreCheckpoint = signal("");

  async function openCheckpointsDialog(position = -1) {
    if (!currentChat()) return;
    try {
      chatError.set("");
      checkpointPosition.set(position);
      checkpointName.set("");
      confirmRestoreCheckpoint.set("");
      checkpoints.set(await loadChatCheckpoints());
      checkpointsOpen.set(true);
      const routes = chatStack.routes();
      if (routes[routes.length - 1] !== "checkpoints") chatStack.push("checkpoints");
    } catch (error) {
      chatError.set(`读取检查点失败：${messageOf(error)}`);
    }
  }

  function closeCheckpointsDialog() {
    checkpointsOpen.set(false);
    confirmRestoreCheckpoint.set("");
    const routes = chatStack.routes();
    if (routes[routes.length - 1] === "checkpoints") chatStack.pop();
  }

  async function saveCheckpointFromDialog() {
    if (checkpointSaving()) return;
    checkpointSaving.set(true);
    try {
      const list = await saveChatCheckpoint(
        checkpointName(),
        checkpointPosition(),
      );
      if (list) {
        checkpoints.set(list);
        checkpointName.set("");
      }
    } finally {
      checkpointSaving.set(false);
    }
  }

  async function restoreCheckpointFromDialog(id: string) {
    if (await restoreChatCheckpoint(id)) {
      closeCheckpointsDialog();
    }
  }

  async function deleteCheckpointFromDialog(id: string) {
    const list = await deleteChatCheckpoint(id);
    if (list) {
      checkpoints.set(list);
      if (confirmRestoreCheckpoint() === id) confirmRestoreCheckpoint.set("");
    }
  }

  return {
    checkpointsOpen,
    checkpoints,
    checkpointName,
    checkpointPosition,
    checkpointSaving,
    confirmRestoreCheckpoint,
    openCheckpointsDialog,
    closeCheckpointsDialog,
    saveCheckpointFromDialog,
    restoreCheckpointFromDialog,
    deleteCheckpointFromDialog,
  };
}
