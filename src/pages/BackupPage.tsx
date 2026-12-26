import { Text, View } from "nsh";
import { MenuItem } from "nsh/base";
import {
  backupBusy,
  backupError,
  backupImported,
  backupNotice,
  backupSummary,
  exportBackup,
  importBackupFromPicker,
  importBackupFromUrl,
} from "../backup";
import { dataRoot } from "../store";
import {
  ActionButton,
  compact,
  MENU_ITEM_CLASS,
  MoreMenu,
  NoticeBar,
  PageScaffold,
} from "../components/ui";

function formatTime(millis: number): string {
  if (!millis) return "";
  try {
    return new Date(millis).toLocaleString();
  } catch {
    return String(millis);
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function BackupContent() {
  return (
    <View class="gap-3">
      <View class="overflow-hidden rounded-2xl border border-border bg-card">
        <View
          class={compact() ? "gap-3 p-4" : "gap-4 p-5"}
        >
          <View class="flex-row flex-wrap items-center justify-between gap-3">
            <View class="flex-1 gap-1" style={{ minWidth: 180 }}>
              <Text class="text-sm font-semibold text-card-foreground">
                完整备份
              </Text>
              <Text class="text-xs text-muted-foreground">
                导出全部数据为 JSON，并复制到剪贴板
              </Text>
            </View>
            <ActionButton
              testID="backup-export"
              label={backupBusy() ? "处理中…" : "导出备份"}
              tone="primary"
              size="md"
              disabled={backupBusy()}
              onPress={() => void exportBackup()}
            />
          </View>
          {backupSummary() ? (
            <View class="flex-row flex-wrap items-center gap-2 rounded-xl bg-muted px-3 py-2">
              <Text
                testID="backup-summary"
                class="flex-1 text-xs text-muted-foreground"
              >
                上次导出 · {backupSummary()!.files} 个文件 ·{" "}
                {formatBytes(backupSummary()!.bytes)}
                {backupSummary()!.created_at
                  ? ` · ${formatTime(backupSummary()!.created_at)}`
                  : ""}
              </Text>
            </View>
          ) : null}
        </View>

        <View class="h-px bg-border" />

        <View
          class={compact() ? "gap-3 p-4" : "gap-4 p-5"}
        >
          <View class="flex-row flex-wrap items-center justify-between gap-3">
            <View class="flex-1 gap-1" style={{ minWidth: 180 }}>
              <Text class="text-sm font-semibold text-card-foreground">
                恢复备份
              </Text>
              <Text class="text-xs text-muted-foreground">
                从备份文件或链接恢复；同名文件会被覆盖
              </Text>
            </View>
            <View class="flex-row items-center gap-2">
              <ActionButton
                testID="backup-import"
                label={backupBusy() ? "处理中…" : "导入备份"}
                tone="outline"
                size="md"
                disabled={backupBusy()}
                onPress={() => void importBackupFromPicker()}
              />
              <MoreMenu
                testID="backup-more"
                accessibilityLabel="更多备份操作"
                disabled={backupBusy()}
              >
                <MenuItem
                  testID="backup-import-url"
                  onSelect={() => void importBackupFromUrl()}
                  class={MENU_ITEM_CLASS}
                >
                  <Text class="text-sm text-card-foreground">从链接导入</Text>
                </MenuItem>
              </MoreMenu>
            </View>
          </View>
          {backupImported() ? (
            <View class="rounded-xl bg-muted px-3 py-2">
              <Text
                testID="backup-import-summary"
                class="text-xs text-muted-foreground"
              >
                已恢复 · {backupImported()!.files} 个文件 ·{" "}
                {formatBytes(backupImported()!.bytes)}
              </Text>
            </View>
          ) : null}
        </View>

        <View class="h-px bg-border" />

        <View
          class={compact() ? "gap-1.5 p-4" : "gap-2 p-5"}
        >
          <Text class="text-sm font-semibold text-card-foreground">
            当前数据目录
          </Text>
          <Text
            testID="settings-data-root"
            class="text-xs text-muted-foreground"
            style={{ numberOfLines: 3 }}
          >
            {dataRoot()}
          </Text>
        </View>
      </View>

      <NoticeBar testID="backup-error" message={backupError()} tone="error" />
      <NoticeBar testID="backup-notice" message={backupNotice()} />
    </View>
  );
}

export function BackupPage(props: { embedded?: boolean } = {}) {
  if (props.embedded) {
    return (
      <View testID="backup-panel" class="gap-3">
        <BackupContent />
      </View>
    );
  }
  return (
    <PageScaffold
      title="数据备份"
      description="导出当前数据目录中的角色卡、聊天记录、世界书、快捷回复与设置，或从 JSON 备份恢复。"
      testID="backup-panel"
      maxWidth={780}
    >
      <BackupContent />
    </PageScaffold>
  );
}
