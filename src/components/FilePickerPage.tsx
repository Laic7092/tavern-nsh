import { computed, List, safeArea, Scroll, Text, View } from "nsh";
import { Dialog, Input } from "nsh/base";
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
import { isCompact, usesNativeSheet, usesPageSafeArea } from "../adaptation";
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
  const sheet = () => usesNativeSheet();
  const panel = (
    <View
      class="gap-3"
      style={{
        alignSelf: "center",
        width: "100%",
        maxWidth: 760,
        paddingLeft: (sheet() ? 20 : 20 + pageInsets().left),
        paddingRight: (sheet() ? 20 : 20 + pageInsets().right),
        paddingTop: sheet() ? 12 : 16 + pageInsets().top,
        paddingBottom: sheet() ? 20 : 24 + pageInsets().bottom,
      }}
    >
      <View class="flex-row items-center justify-between gap-2">
        <View class="flex-1 gap-1">
          <Text class="text-base font-semibold text-card-foreground">
            {prompt()!.title}
          </Text>
          <Text class="text-xs text-muted-foreground">{extensionHint()}</Text>
        </View>
        <ActionButton
          testID="file-picker-cancel"
          label="取消"
          tone="ghost"
          disabled={busy()}
          onPress={cancelImportPrompt}
        />
      </View>
          {prompt()!.sources.length > 1 ? (
            <View class="flex-row items-center gap-1.5 rounded-xl bg-muted p-1">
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
            <View class="items-center gap-3 rounded-xl bg-foreground/5 px-4 py-6">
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
                      class="w-full rounded-xl bg-foreground/5 px-3 py-2 text-sm text-foreground"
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

              <View class="gap-2 rounded-xl bg-foreground/5 p-2.5">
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
                  contentClass="pb-2"
                  separator={<View class="h-px bg-border/60" />}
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
                      class="flex-row items-center gap-2 px-3 py-2.5 active:bg-muted/60"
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
            <View class="gap-3 rounded-xl bg-foreground/5 p-3">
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
                    class="w-full rounded-xl bg-foreground/5 px-3 py-2 text-sm text-foreground"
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
  );
  if (sheet()) {
    return (
      <Dialog
        testID="file-picker-dialog"
        open
        presentation="pageSheet"
        detents={["large"]}
        defaultDetent="large"
        grabber
        animation="slide"
        accessibilityLabel={prompt()!.title}
        class="bg-background"
        style={{ width: "100%", flex: 1 }}
        backdropClass="bg-black/30"
        closeOnSwipe={!busy()}
        onCancel={() => {
          if (!busy()) cancelImportPrompt();
        }}
      >
        <View testID="file-picker-panel" class="flex-1 flex-col bg-background">
          <Scroll
            class="flex-1"
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
          >
            {panel}
          </Scroll>
        </View>
      </Dialog>
    );
  }
  return (
    <View
      testID="file-picker-dialog"
      class="items-center justify-center p-5"
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top: 0,
        bottom: 0,
        zIndex: 1000,
      }}
    >
      <View
        class="bg-black/25"
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 0,
          bottom: 0,
        }}
        onPress={() => {
          if (!busy()) cancelImportPrompt();
        }}
      />
      <View
        testID="file-picker-panel"
        class="flex-col overflow-hidden rounded-2xl bg-background shadow-xl"
        style={{ width: 560, maxWidth: "100%", maxHeight: "86%" }}
      >
        <Scroll
          style={{ flexGrow: 0, flexShrink: 1 }}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
        >
          {panel}
        </Scroll>
      </View>
    </View>
  );
}
