import { Scroll, Text, token, View } from "nsh";
import { Button } from "nsh/base";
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
import { compact, NoticeBar, PageHeader, PageScaffold } from "../components/ui";

function formatTime(millis: number): string {
  if (!millis) return "";
  try {
    return new Date(millis).toLocaleString();
  } catch {
    return String(millis);
  }
}

function BackupContent() {
  return (
    <>
      <View class="gap-3 rounded-2xl border border-border bg-card p-5">
        <Text class="text-base font-semibold text-card-foreground">导出备份</Text>
        <Text class="text-xs text-muted-foreground">
          导出为单个 JSON 文件并复制到剪贴板，可粘贴保存为 .json 文件。密钥文件不会包含在备份中。
        </Text>
        <View class="flex-row flex-wrap items-center gap-3">
          <Button
            testID="backup-export"
            disabled={backupBusy()}
            onPress={() => void exportBackup()}
            class="h-10 items-center justify-center rounded-xl px-5 active:opacity-80 disabled:opacity-50"
            style={{ backgroundColor: token("primary") }}
          >
            <Text
              class="text-sm font-medium"
              style={{ color: token("primary-foreground") }}
            >
              {backupBusy() ? "处理中…" : "导出备份"}
            </Text>
          </Button>
          {backupSummary() ? (
            <Text testID="backup-summary" class="text-xs text-muted-foreground">
              上次导出：{backupSummary()!.files} 个文件，共 {backupSummary()!.bytes} 字节
              {backupSummary()!.created_at
                ? ` · ${formatTime(backupSummary()!.created_at)}`
                : ""}
            </Text>
          ) : null}
        </View>
      </View>

      <View class="gap-3 rounded-2xl border border-border bg-card p-5">
        <Text class="text-base font-semibold text-card-foreground">导入备份</Text>
        <Text class="text-xs text-muted-foreground">
          选择之前导出的 JSON 备份文件。备份中的同名文件会覆盖当前数据，之后会自动重新载入数据目录。
        </Text>
        <View class="flex-row flex-wrap items-center gap-3">
          <Button
            testID="backup-import"
            disabled={backupBusy()}
            onPress={() => void importBackupFromPicker()}
            class="h-10 items-center justify-center rounded-xl px-5 active:opacity-80 disabled:opacity-50"
            style={{ backgroundColor: token("muted") }}
          >
            <Text class="text-sm font-medium text-foreground">
              {backupBusy() ? "处理中…" : "选择备份文件导入"}
            </Text>
          </Button>
          <Button
            testID="backup-import-url"
            disabled={backupBusy()}
            onPress={() => void importBackupFromUrl()}
            class="h-10 items-center justify-center rounded-xl px-5 active:opacity-80 disabled:opacity-50"
            style={{ backgroundColor: token("muted") }}
          >
            <Text class="text-sm font-medium text-foreground">
              {backupBusy() ? "处理中…" : "从链接导入备份"}
            </Text>
          </Button>
          {backupImported() ? (
            <Text testID="backup-import-summary" class="text-xs text-muted-foreground">
              已恢复 {backupImported()!.files} 个文件，共 {backupImported()!.bytes} 字节
            </Text>
          ) : null}
        </View>
      </View>

      <View class="gap-2 rounded-2xl border border-border bg-card p-5">
        <Text class="text-base font-semibold text-card-foreground">当前数据目录</Text>
        <Text testID="settings-data-root" class="text-xs text-muted-foreground">
          {dataRoot()}
        </Text>
        <Text class="text-xs text-muted-foreground">
          提示：导入会按路径覆盖备份内文件，不会删除备份之外的新增文件。
        </Text>
      </View>

      <NoticeBar testID="backup-error" message={backupError()} tone="error" />
      <NoticeBar testID="backup-notice" message={backupNotice()} />
    </>
  );
}

export function BackupPage(props: { embedded?: boolean } = {}) {
  if (props.embedded) {
    return (
      <View testID="backup-panel" class="gap-5">
        <View class="gap-1">
          <Text class="text-lg font-semibold text-foreground">备份与恢复</Text>
          <Text class="text-xs text-muted-foreground">
            导出当前数据目录中的角色卡、聊天记录、世界书、快捷回复与设置，或从 JSON 备份恢复。
          </Text>
        </View>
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
