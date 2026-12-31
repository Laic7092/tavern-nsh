import { List, signal, Text, View } from "nsh";
import { backupBusy, backupError, backupImported, backupNotice, backupSummary, exportBackup, importBackup, resetBusy, resetData, RESET_DATA_OPTIONS } from "../backup";
import { dataRoot } from "../store";
import { ActionButton, confirmDelete, PageScaffold, SettingsGroup, SettingsRow, SwitchRow } from "../components/ui";
import type { HeaderAction, HeaderActionProvider } from "../headerActions";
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

function backupHeaderActions(): HeaderAction[] {
  return [
    {
      key: "backup-import",
      testID: "backup-import",
      label: backupBusy() ? "处理中…" : "导入备份",
      icon: "import",
      disabled: backupBusy(),
      onPress: () => void importBackup(),
    },
    {
      key: "backup-export",
      testID: "backup-export",
      label: backupBusy() ? "处理中…" : "导出备份",
      icon: "export",
      disabled: backupBusy(),
      onPress: () => void exportBackup(),
    },
  ];
}

function BackupContent() {
  const selected = signal<Record<string, boolean>>({});
  const chosen = () => RESET_DATA_OPTIONS.map((item) => item.key).filter((key) => selected()[key]);
  toastSignal(() => backupError(), () => backupError.set(""), { tone: "error", testID: "backup-error" });

  toastSignal(() => backupNotice(), () => backupNotice.set(""), { testID: "backup-notice" });

  return (
    <View class="gap-5">
      <SettingsGroup title="备份与恢复">
        <SettingsRow icon="export" tone="blue" title="完整备份" />
        <If when={!!backupSummary()}>
          <View class="px-4 pb-3">
            <Text
              testID="backup-summary"
              class={`${type.footnote} text-secondary-label`}
            >
              上次导出 · {backupSummary()!.files} 个文件 ·{" "}
              {formatBytes(backupSummary()!.bytes)}
              {backupSummary()!.created_at
                ? ` · ${formatTime(backupSummary()!.created_at)}`
                : ""}
            </Text>
          </View>
        </If>
        <SettingsRow icon="import" tone="green" title="恢复备份" />
        <If when={!!backupImported()}>
          <View class="px-4 pb-3">
            <Text
              testID="backup-import-summary"
              class={`${type.footnote} text-secondary-label`}
            >
              已恢复 · {backupImported()!.files} 个文件 ·{" "}
              {formatBytes(backupImported()!.bytes)}
            </Text>
          </View>
        </If>
        <SettingsRow
          icon="folder"
          tone="gray"
          title="当前数据目录"
          divider={false}
        >
          <Text
            testID="settings-data-root"
            class={`${type.footnote} text-secondary-label`}
            style={{ numberOfLines: 3 }}
          >
            {dataRoot()}
          </Text>
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup title="重置数据">
        <List
          viewport="parent"
          each={RESET_DATA_OPTIONS}
          keyExtractor={(item) => item.key}
          estimatedItemSize={48}
          separator={<View class={surface.insetSeparator} />}
          contentClass="pb-0"
        >
          {(item) => (
            <View class="min-h-12 justify-center px-4 py-1">
              <SwitchRow
                testID={`reset-toggle-${item().key}`}
                checked={selected()[item().key] === true}
                label={item().label}
                onChange={(checked) =>
                  selected.update((current) => ({
                    ...current,
                    [item().key]: checked,
                  }))
                }
              />
            </View>
          )}
        </List>
        <View class="px-4 py-3">
          <ActionButton
            testID="reset-data"
            label={resetBusy() ? "重置中…" : `重置所选数据${chosen().length > 0 ? `（${chosen().length}）` : ""}`}
            tone="destructive"
            fullWidth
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
      </SettingsGroup>
    </View>
  );
}

export function BackupPage(props: {
  embedded?: boolean;
  registerHeader?: (provider: HeaderActionProvider) => void;
} = {}) {
  if (props.embedded) {
    props.registerHeader?.({ actions: backupHeaderActions });
    return (
      <PageScaffold testID="backup-panel" maxWidth={780}>
        <BackupContent />
      </PageScaffold>
    );
  }
  return (
    <SettingsFrame route="data" actions={backupHeaderActions}>
      <PageScaffold testID="backup-panel" maxWidth={780}>
        <BackupContent />
      </PageScaffold>
    </SettingsFrame>
  );
}
