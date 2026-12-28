import { Clipboard, signal } from "nsh";
import { Tavern } from "tavern-nsh-native";
import { pickImport } from "./filePicker";
import { fileFilter } from "./fileFormats";
import { boot, messageOf, resetMountedOverlays } from "./store";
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
    // Restored data replaces everything on disk: drop cached overlays so they
    // remount and reload fresh data on the next visit.
    resetMountedOverlays();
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
