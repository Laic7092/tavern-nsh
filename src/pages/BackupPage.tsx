import { signal, Text, token, View } from "nsh";
import { backupBusy, backupError, backupImported, backupNotice, backupSummary, exportBackup, importBackup, resetBusy, resetData, RESET_DATA_OPTIONS } from "../backup";
import { dataRoot } from "../store";
import { ActionButton, confirmDelete, IconTile, PageScaffold, SectionHeader, SwitchControl } from "../components/ui";
import { AppIcon } from "../icons";
import { surface, type } from "../styles";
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
    <View class="gap-5">
      <View class="overflow-hidden rounded-card border border-separator bg-card">
        <View class="gap-3.5 p-4">
          <View class="flex-row flex-wrap items-center justify-between gap-3">
            <View class="flex-1 flex-row items-center gap-3" style={{ minWidth: 180 }}>
              <IconTile icon="export" tone="blue" />
              <View class="flex-1 gap-0.5">
                <Text class={`${type.headline} text-card-foreground`}>
                  完整备份
                </Text>
                <Text class={`${type.footnote} text-secondary-label`}>
                  将全部角色、聊天与配置打包导出
                </Text>
              </View>
            </View>
            <ActionButton
              testID="backup-export"
              label={backupBusy() ? "处理中…" : "导出备份"}
              icon="export"
              tone="primary"
              size="md"
              disabled={backupBusy()}
              onPress={() => void exportBackup()}
            />
          </View>
          {backupSummary() ? (
            <View class="flex-row flex-wrap items-center gap-2 rounded-control bg-fill-tertiary px-3 py-2">
              <Text
                testID="backup-summary"
                class="flex-1 text-footnote text-secondary-label"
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

        <View class="h-px bg-separator" />

        <View class="gap-3.5 p-4">
          <View class="flex-row flex-wrap items-center justify-between gap-3">
            <View class="flex-1 flex-row items-center gap-3" style={{ minWidth: 180 }}>
              <IconTile icon="import" tone="green" />
              <View class="flex-1 gap-0.5">
                <Text class={`${type.headline} text-card-foreground`}>
                  恢复备份
                </Text>
                <Text class={`${type.footnote} text-secondary-label`}>
                  从备份文件恢复数据
                </Text>
              </View>
            </View>
            <ActionButton
              testID="backup-import"
              label={backupBusy() ? "处理中…" : "导入备份"}
              icon="import"
              tone="outline"
              size="md"
              disabled={backupBusy()}
              onPress={() => void importBackup()}
            />
          </View>
          {backupImported() ? (
            <View class="rounded-control bg-fill-tertiary px-3 py-2">
              <Text
                testID="backup-import-summary"
                class="text-footnote text-secondary-label"
              >
                已恢复 · {backupImported()!.files} 个文件 ·{" "}
                {formatBytes(backupImported()!.bytes)}
              </Text>
            </View>
          ) : null}
        </View>

        <View class="h-px bg-separator" />

        <View class="gap-2 p-4">
          <View class="flex-row items-center gap-2">
            <AppIcon name="folder" size={15} color={token("secondary-label")} />
            <Text class={`${type.subhead} font-semibold text-card-foreground`}>
              当前数据目录
            </Text>
          </View>
          <Text
            testID="settings-data-root"
            class={`${type.footnote} text-secondary-label`}
            style={{ numberOfLines: 3 }}
          >
            {dataRoot()}
          </Text>
        </View>
      </View>

      <View class="overflow-hidden rounded-card border border-separator bg-card">
        <View class="gap-3 p-4">
          <View class="flex-row items-start gap-3">
            <IconTile icon="delete" tone="red" />
            <View class="flex-1 gap-0.5">
              <Text class={`${type.headline} text-card-foreground`}>
                重置数据
              </Text>
              <Text class={`${type.footnote} text-secondary-label`}>
                选择要清空的数据类别，重置前会再次确认。未勾选的数据和配置会保留。
              </Text>
            </View>
          </View>
          <View class="gap-1.5">
            {RESET_DATA_OPTIONS.map((item) => (
              <View class={`${surface.rowCompact} justify-between rounded-control bg-fill-tertiary`}>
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
              </View>
            ))}
          </View>
          <View class="flex-row justify-end border-t border-separator pt-3">
            <ActionButton
              testID="reset-data"
              label={resetBusy() ? "重置中…" : `重置所选数据${chosen().length > 0 ? `（${chosen().length}）` : ""}`}
              tone="destructive"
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
