import { signal, Text, View } from "nsh";
import { backupBusy, backupError, backupImported, backupNotice, backupSummary, exportBackup, importBackup, resetBusy, resetData, RESET_DATA_OPTIONS } from "../backup";
import { dataRoot } from "../store";
import { ActionButton, confirmDelete, PageScaffold, SwitchControl } from "../components/ui";
import { SettingsFrame } from "./settingsFrame";
import { toastSignal } from "../toast";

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
  const selected = signal<Record<string, boolean>>({});
  const chosen = () => RESET_DATA_OPTIONS.map((item) => item.key).filter((key) => selected()[key]);
  toastSignal(() => backupError(), () => backupError.set(""), { tone: "error", testID: "backup-error" });

  toastSignal(() => backupNotice(), () => backupNotice.set(""), { testID: "backup-notice" });

  return (
    <View class="gap-3">
      <View class="overflow-hidden rounded-2xl border border-border bg-card">
        <View class="gap-4 p-5">
          <View class="flex-row flex-wrap items-center justify-between gap-3">
            <View class="flex-1 gap-1" style={{ minWidth: 180 }}>
              <Text class="text-sm font-semibold text-card-foreground">
                完整备份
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

        <View class="gap-4 p-5">
          <View class="flex-row flex-wrap items-center justify-between gap-3">
            <View class="flex-1 gap-1" style={{ minWidth: 180 }}>
              <Text class="text-sm font-semibold text-card-foreground">
                恢复备份
              </Text>
            </View>
            <ActionButton
              testID="backup-import"
              label={backupBusy() ? "处理中…" : "导入备份"}
              tone="outline"
              size="md"
              disabled={backupBusy()}
              onPress={() => void importBackup()}
            />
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

        <View class="gap-2 p-5">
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

      <View class="overflow-hidden rounded-2xl border border-border bg-card">
        <View class="gap-3 p-5">
          <View class="gap-1">
            <Text class="text-sm font-semibold text-card-foreground">
              重置数据
            </Text>
            <Text class="text-xs text-muted-foreground">
              选择要清空的数据类别，重置前会再次确认。未勾选的数据和配置会保留。
            </Text>
          </View>
          {RESET_DATA_OPTIONS.map((item) => (
            <SwitchControl
              testID={`reset-toggle-${item.key}`}
              checked={selected()[item.key] === true}
              label={item.label}
              onChange={(checked) =>
                selected.update((current) => ({
                  ...current,
                  [item.key]: checked,
                }))
              }
            />
          ))}
          <View class="flex-row justify-end border-t border-border pt-3">
            <ActionButton
              testID="reset-data"
              label={resetBusy() ? "重置中…" : `重置所选数据${chosen().length > 0 ? `（${chosen().length}）` : ""}`}
              tone="ghost"
              disabled={resetBusy() || chosen().length === 0}
              onPress={() => {
                const categories = chosen();
                if (categories.length === 0) return;
                const names = RESET_DATA_OPTIONS
                  .filter((item) => categories.includes(item.key))
                  .map((item) => item.label)
                  .join("、");
                void confirmDelete({
                  title: "重置数据",
                  description: `将永久清空：${names}。此操作无法撤销。`,
                  confirmLabel: "确认重置",
                }).then((ok) => {
                  if (ok) void resetData(categories);
                });
              }}
            />
          </View>
        </View>
      </View>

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
    <SettingsFrame route="data">
      <PageScaffold testID="backup-panel" maxWidth={780}>
        <BackupContent />
      </PageScaffold>
    </SettingsFrame>
  );
}
