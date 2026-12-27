import { computed, List, Scroll, Text, View } from "nsh";
import { Input } from "nsh/base";
import {
  cancelFilePathPrompt,
  chooseLocalFile,
  confirmFilePathPrompt,
  confirmRemoteUrl,
  fileBrowserEntries,
  fileBrowserHome,
  fileBrowserLoading,
  fileBrowserParent,
  fileBrowserPath,
  fileBrowserTruncated,
  filePathBusy,
  filePathError,
  filePathPrompt,
  filePathValue,
  loadLocalDirectory,
  remoteUrlBusy,
  remoteUrlError,
  remoteUrlValue,
} from "../filePicker";
import { ActionButton, AppDialog } from "./ui";
import { isCompact, usesPathFilePicker } from "../adaptation";

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function matchesExtensions(name: string, extensions: string[]): boolean {
  if (extensions.length === 0) return true;
  const lower = name.toLowerCase();
  for (const extension of extensions) {
    if (lower.endsWith(`.${extension.toLowerCase()}`)) return true;
  }
  return false;
}

export function FilePickerDialog() {
  const prompt = () => filePathPrompt();
  const extensionHint = () => {
    const extensions = prompt()?.extensions ?? [];
    return extensions.length > 0
      ? `支持格式：${extensions.map((extension) => `.${extension}`).join(" / ")}`
      : "支持常见文本与二进制文件";
  };
  const visibleEntries = computed(() => {
    const extensions = prompt()?.extensions ?? [];
    return fileBrowserEntries().filter(
      (entry) => entry.is_dir || matchesExtensions(entry.name, extensions),
    );
  });
  return (
    <AppDialog
      open={prompt() !== null}
      testID="file-picker-dialog"
      accessibilityLabel="选择文件"
      size="lg"
      panelTestID="file-picker-panel"
      onCancel={cancelFilePathPrompt}
    >
      {prompt() ? (
        <>
          <View class="gap-1">
            <Text class="text-base font-semibold text-card-foreground">
              {prompt()!.title}
            </Text>
            <Text class="text-xs text-muted-foreground">
              {usesPathFilePicker()
                ? "终端模式无法打开系统文件选择框：可以浏览目录选择本机文件，也可以从网络链接导入。"
                : "可以从本机目录选择文件，也可以直接粘贴网络链接导入。"}
            </Text>
            <Text class="text-xs text-muted-foreground">
              {extensionHint()}
            </Text>
          </View>

          <View class="gap-2">
            <Text class="text-xs font-medium text-muted-foreground">
              文件路径（支持 ~/ 开头的路径）
            </Text>
            <View class="flex-row items-center gap-2">
              <View class="flex-1">
                <Input
                  testID="file-picker-path"
                  accessibilityLabel="文件路径"
                  value={filePathValue()}
                  placeholder="例如：/home/user/card.png 或 ~/card.json"
                  autoFocus={!isCompact()}
                  autoCapitalize="none"
                  autoCorrect={false}
                  selectTextOnFocus
                  submitBehavior="submit"
                  onChange={(event: { value: string }) =>
                    filePathValue.set(event.value)
                  }
                  onSubmit={() => void confirmFilePathPrompt()}
                  class="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                />
              </View>
              <ActionButton
                testID="file-picker-confirm"
                label={filePathBusy() ? "读取中…" : "读取并导入"}
                tone="primary"
                size="md"
                disabled={filePathBusy() || remoteUrlBusy()}
                onPress={() => void confirmFilePathPrompt()}
              />
            </View>
            {filePathError() ? (
              <Text
                testID="file-picker-error"
                class="text-xs text-destructive"
              >
                {filePathError()}
              </Text>
            ) : null}
          </View>

          <View class="gap-2 rounded-xl border border-border bg-background p-2.5">
            <Text class="text-xs font-medium text-muted-foreground">
              或从网络链接导入
            </Text>
            <View class="flex-row items-center gap-2">
              <View class="flex-1">
                <Input
                  testID="file-picker-url"
                  accessibilityLabel="文件链接"
                  value={remoteUrlValue()}
                  placeholder="https://example.com/card.png"
                  autoCapitalize="none"
                  autoCorrect={false}
                  selectTextOnFocus
                  submitBehavior="submit"
                  onChange={(event: { value: string }) =>
                    remoteUrlValue.set(event.value)
                  }
                  onSubmit={() => void confirmRemoteUrl()}
                  class="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                />
              </View>
              <ActionButton
                testID="file-picker-url-confirm"
                label={remoteUrlBusy() ? "下载中…" : "从链接导入"}
                tone="primary"
                size="md"
                disabled={remoteUrlBusy() || filePathBusy()}
                onPress={() => void confirmRemoteUrl()}
              />
            </View>
            {remoteUrlError() ? (
              <Text
                testID="file-picker-url-error"
                class="text-xs text-destructive"
              >
                {remoteUrlError()}
              </Text>
            ) : null}
            <Text class="text-xs text-muted-foreground">
              支持 http/https 链接，会自动按文件内容识别 PNG 或 JSON；单个文件最大 64 MiB。
            </Text>
          </View>

          <View class="gap-2 rounded-xl border border-border bg-background p-2.5">
            <View class="flex-row flex-wrap items-center justify-between gap-2">
              <Text
                testID="file-picker-dir"
                class="flex-1 text-xs text-muted-foreground"
                style={{ numberOfLines: 1 }}
              >
                {fileBrowserPath() ||
                  (fileBrowserLoading() ? "正在读取目录…" : "当前目录")}
              </Text>
              <View class="flex-row items-center gap-2">
                <ActionButton
                  testID="file-picker-up"
                  label="上一级"
                  tone="outline"
                  disabled={!fileBrowserParent() || fileBrowserLoading()}
                  onPress={() => void loadLocalDirectory(fileBrowserParent())}
                />
                <ActionButton
                  testID="file-picker-home"
                  label="主目录"
                  tone="outline"
                  disabled={fileBrowserLoading()}
                  onPress={() => void loadLocalDirectory(fileBrowserHome())}
                />
              </View>
            </View>

            <List
              testID="file-picker-list"
              each={visibleEntries()}
              keyExtractor={(entry) => entry.path}
              estimatedItemSize={36}
              style={{ height: 220 }}
              contentClass="gap-1"
              empty={
                !fileBrowserLoading() ? (
                  <Text class="px-2 py-3 text-xs text-muted-foreground">
                    这里没有可选的文件
                  </Text>
                ) : (
                  <Text class="px-2 py-3 text-xs text-muted-foreground">
                    正在读取目录…
                  </Text>
                )
              }
              footer={
                fileBrowserTruncated() ? (
                  <Text class="px-2 py-2 text-xs text-muted-foreground">
                    目录条目过多，只显示前 2000 项，请直接输入路径缩小范围。
                  </Text>
                ) : undefined
              }
            >
              {(entry) => (
                <View
                  testID={
                    entry().is_dir
                      ? `file-picker-dir-${entry().name}`
                      : `file-picker-file-${entry().name}`
                  }
                  onPress={() => {
                    if (entry().is_dir) {
                      void loadLocalDirectory(entry().path);
                    } else {
                      chooseLocalFile(entry().path);
                    }
                  }}
                  class="flex-row items-center gap-2 rounded-lg px-2 py-1.5 active:opacity-80 hover:bg-muted"
                >
                  <Text class="text-sm">{entry().is_dir ? "📁" : "📄"}</Text>
                  <Text
                    class="flex-1 text-sm text-card-foreground"
                    style={{ numberOfLines: 1 }}
                  >
                    {entry().name}
                  </Text>
                  {entry().is_dir ? (
                    <Text class="text-xs text-muted-foreground">›</Text>
                  ) : (
                    <Text class="text-xs text-muted-foreground">
                      {formatSize(entry().size)}
                    </Text>
                  )}
                </View>
              )}
            </List>
          </View>

          <View class="flex-row flex-wrap items-center justify-between gap-3">
            <Text class="flex-1 text-xs text-muted-foreground">
              点击文件夹进入目录，点击文件直接导入；也可在上方输入完整路径后按 Enter。
            </Text>
            <ActionButton
              testID="file-picker-cancel"
              label="取消"
              tone="outline"
              disabled={filePathBusy() || remoteUrlBusy()}
              onPress={cancelFilePathPrompt}
            />
          </View>
        </>
      ) : null}
    </AppDialog>
  );
}
