import { Clipboard, signal } from "nsh";
import { Tavern } from "tavern-nsh-native";
import { pickImport } from "./filePicker";
import { fileFilter } from "./fileFormats";
import { boot, messageOf } from "./store";
import { loadQuickReplySets } from "./quickReplies";

export interface BackupSummary {
  files: number;
  bytes: number;
  created_at: number;
}

export const backupBusy = signal(false);
export const backupSummary = signal<BackupSummary | null>(null);
export const backupImported = signal<{ files: number; bytes: number } | null>(null);
export const backupError = signal("");
export const backupNotice = signal("");
export const resetBusy = signal(false);

export const RESET_DATA_OPTIONS = [
  { key: "characters", label: "角色卡与立绘" },
  { key: "chats", label: "聊天记录" },
  { key: "worldbooks", label: "世界书" },
  { key: "presets", label: "提示词预设与正则" },
  { key: "personas", label: "人设" },
  { key: "groups", label: "群聊" },
  { key: "extensions", label: "扩展、快捷回复与媒体" },
  { key: "preferences", label: "用户设置与外观" },
  { key: "model", label: "模型与 API 连接（含密钥）" },
] as const;

export async function exportBackup() {
  if (backupBusy()) return;
  try {
    backupBusy.set(true);
    backupError.set("");
    backupNotice.set("");
    const raw = await Tavern.exportBackup();
    const summary = JSON.parse(
      await Tavern.summarizeBackup(raw),
    ) as BackupSummary;
    await Clipboard.writeText(raw);
    backupSummary.set(summary);
    backupNotice.set(
      `已导出备份：${summary.files} 个文件，共 ${summary.bytes} 字节，JSON 已复制到剪贴板`,
    );
  } catch (error) {
    backupError.set(`导出备份失败：${messageOf(error)}`);
  } finally {
    backupBusy.set(false);
  }
}

export async function importBackup() {
  if (backupBusy()) return;
  try {
    backupBusy.set(true);
    backupError.set("");
    backupNotice.set("");
    const picked = await pickImport({
      title: "导入备份",
      filters: [fileFilter("backup")],
    });
    if (!picked) return;
    const result = JSON.parse(
      await Tavern.importBackupBytes(picked.bytes),
    ) as { files: number; bytes: number };
    await boot();
    await loadQuickReplySets();
    backupImported.set(result);
    backupNotice.set(
      `已导入备份：${result.files} 个文件，共 ${result.bytes} 字节`,
    );
  } catch (error) {
    backupError.set(`导入备份失败：${messageOf(error)}`);
  } finally {
    backupBusy.set(false);
  }
}

export async function resetData(categories: string[]) {
  if (resetBusy()) return false;
  try {
    resetBusy.set(true);
    backupError.set("");
    backupNotice.set("");
    await Tavern.resetData(JSON.stringify(categories));
    await boot();
    await loadQuickReplySets();
    backupImported.set(null);
    backupSummary.set(null);
    backupNotice.set(`已重置 ${categories.length} 类数据`);
    return true;
  } catch (error) {
    backupError.set(`重置数据失败：${messageOf(error)}`);
    return false;
  } finally {
    resetBusy.set(false);
  }
}
