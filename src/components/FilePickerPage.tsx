import { colorScheme, computed, List, safeArea, Scroll, Text, View } from "nsh";
import { Button, Input } from "nsh/base";
import {
  cancelImportPrompt,
  chooseDeviceFile,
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
  filePathValue,
  importDeviceBusy,
  importDeviceError,
  importPrompt,
  importSource,
  loadLocalDirectory,
  remoteUrlBusy,
  remoteUrlError,
  remoteUrlValue,
  selectImportSource,
  type ImportSourceKind,
} from "../filePicker";
import { ActionButton } from "./ui";
import { AppIcon } from "../icons";
import { token } from "nsh";
import { isCompact, usesLiquidGlass, usesPageSafeArea } from "../adaptation";
import { fileMatchesExtensions } from "../fileFormats";

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const SOURCE_LABELS: Record<ImportSourceKind, string> = {
  device: "本地文件",
  path: "本地文件",
  url: "网络链接",
};

export function FilePickerPage() {
  const prompt = () => importPrompt();
  const insets = safeArea;
  const pageInsets = () =>
    usesPageSafeArea()
      ? insets()
      : { top: 0, right: 0, bottom: 0, left: 0 };
  const closeFallbackStyle = () => {
    const dark = colorScheme() === "dark";
    return {
      backgroundColor: dark ? "rgba(32,32,36,0.52)" : "rgba(255,255,255,0.48)",
      borderWidth: 1,
      borderColor: dark ? "rgba(255,255,255,0.18)" : "rgba(255,255,255,0.72)",
      backdropFilter: "blur(24px) saturate(190%)",
      overflow: "hidden" as const,
      boxShadow: [
        {
          x: 0,
          y: 4,
          blur: 14,
          spread: 0,
          color: dark ? "rgba(0,0,0,0.36)" : "rgba(15,23,42,0.16)",
        },
      ],
    };
  };
  const closeGlassStyle = () => {
    const dark = colorScheme() === "dark";
    return {
      glassTintColor: dark
        ? "rgba(32,32,36,0.52)"
        : "rgba(255,255,255,0.48)",
      backdropFilter: "blur(24px) saturate(190%)",
      glassEffect: "regular interactive" as const,
      overflow: "hidden" as const,
    };
  };
  const busy = () =>
    filePathBusy() || remoteUrlBusy() || importDeviceBusy();
  const extensionHint = () => {
    const extensions = prompt()?.extensions ?? [];
    return extensions.length > 0
      ? `支持格式：${extensions.map((extension) => `.${extension}`).join(" / ")}`
      : "支持常见文本与二进制文件";
  };
  const visibleEntries = computed(() => {
    const extensions = prompt()?.extensions ?? [];
    return fileBrowserEntries().filter(
      (entry) => entry.is_dir || fileMatchesExtensions(entry.name, extensions),
    );
  });
  if (!prompt()) return <View />;
  return (
    <View
      testID="file-picker-dialog"
      class="flex-1 bg-background"
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top: 0,
        bottom: 0,
        zIndex: 1000,
      }}
    >
      <Scroll
        testID="file-picker-panel"
        class="flex-1"
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
      >
        <View
          class="gap-3"
          style={{
            alignSelf: "center",
            width: "100%",
            maxWidth: 760,
            paddingLeft: 20 + pageInsets().left,
            paddingRight: 20 + pageInsets().right,
            paddingTop: 20 + pageInsets().top,
            paddingBottom: 32 + pageInsets().bottom,
          }}
        >
          <View class="flex-row items-start justify-between gap-2">
            <View class="flex-1 gap-1">
              <Text class="text-base font-semibold text-card-foreground">
                {prompt()!.title}
              </Text>
              <Text class="text-xs text-muted-foreground">{extensionHint()}</Text>
            </View>
            <Button
              testID="file-picker-cancel"
              accessibilityLabel="取消"
              disabled={busy()}
              onPress={cancelImportPrompt}
              class="h-8 w-8 items-center justify-center rounded-full active:opacity-80 disabled:opacity-45"
              style={
                usesLiquidGlass()
                  ? closeGlassStyle()
                  : closeFallbackStyle()
              }
            >
              <AppIcon name="close" size={16} color={token("foreground")} />
            </Button>
          </View>

          {prompt()!.sources.length > 1 ? (
            <View class="flex-row items-center gap-1.5 rounded-xl border border-border bg-muted p-1">
              {prompt()!.sources.map((source) => (
                <ActionButton
                  testID={`file-picker-source-${source}`}
                  label={SOURCE_LABELS[source]}
                  tone={importSource() === source ? "primary" : "ghost"}
                  selected={importSource() === source}
                  disabled={busy()}
                  class="flex-1"
                  onPress={() => selectImportSource(source)}
                />
              ))}
            </View>
          ) : null}

          {importSource() === "device" ? (
            <View class="items-center gap-3 rounded-xl border border-border bg-background px-4 py-6">
              <View class="h-12 w-12 items-center justify-center rounded-2xl bg-muted">
                <AppIcon name="file" size={24} color={token("foreground")} />
              </View>
              <View class="items-center gap-1">
                <Text class="text-sm font-medium text-card-foreground">
                  从系统文件选择器选择
                </Text>
                <Text class="text-xs text-muted-foreground">
                  支持 {prompt()!.extensions.length > 0
                    ? prompt()!.extensions.map((extension) => `.${extension}`).join(" / ")
                    : "常见文本与图片文件"}
                </Text>
              </View>
              <ActionButton
                testID="file-picker-device"
                label={importDeviceBusy() ? "选择中…" : "选择本地文件"}
                tone="primary"
                size="md"
                disabled={busy()}
                onPress={() => void chooseDeviceFile()}
              />
              {importDeviceError() ? (
                <Text
                  testID="file-picker-device-error"
                  class="text-xs text-destructive"
                >
                  {importDeviceError()}
                </Text>
              ) : null}
            </View>
          ) : null}

          {importSource() === "path" ? (
            <>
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
                    disabled={busy()}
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
                      <AppIcon name={entry().is_dir ? "folder" : "file"} size={16} color={token("foreground")} />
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
            </>
          ) : null}

          {importSource() === "url" ? (
            <View class="gap-3 rounded-xl border border-border bg-background p-3">
              <View class="gap-1">
                <Text class="text-sm font-medium text-card-foreground">
                  文件链接
                </Text>
                <Text class="text-xs text-muted-foreground">
                  支持 http/https，自动识别文件格式，单个文件最大 64 MiB。
                </Text>
              </View>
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
                  disabled={busy()}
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
            </View>
          ) : null}

        </View>
      </Scroll>
    </View>
  );
}
