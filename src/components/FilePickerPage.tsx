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
import { control, surface, type } from "../styles";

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
          <Text class={type.title2}>
            {prompt()!.title}
          </Text>
          <Text class={`${type.footnote} text-secondary-label`}>{extensionHint()}</Text>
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
            <View class="flex-row items-center gap-1 rounded-control bg-fill-tertiary p-1">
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
            <View class="items-center gap-3.5 rounded-card border border-separator bg-card px-4 py-8">
              <View class="h-14 w-14 items-center justify-center rounded-card bg-primary-soft">
                <AppIcon name="file" size={24} color={token("primary")} />
              </View>
              <View class="items-center gap-1">
                <Text class={`${type.headline} text-card-foreground`}>
                  从系统文件选择器选择
                </Text>
                <Text class="text-footnote text-secondary-label">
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
                  class="text-footnote text-destructive"
                >
                  {importDeviceError()}
                </Text>
              ) : null}
            </View>
          ) : null}

          {importSource() === "path" ? (
            <>
              <View class="gap-2">
                <Text class="text-footnote font-medium text-secondary-label">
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
                      class={control.field}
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
                    class="text-footnote text-destructive"
                  >
                    {filePathError()}
                  </Text>
                ) : null}
              </View>

              <View class="gap-2.5 rounded-card border border-separator bg-card p-3">
                <View class="flex-row flex-wrap items-center gap-2">
                  <Text
                    testID="file-picker-dir"
                    class={`flex-1 ${type.footnote} text-secondary-label`}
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
                  estimatedItemSize={44}
                  style={{ height: 220 }}
                  contentClass="pb-2"
                  separator={<View class={surface.separator} />}
                  empty={
                    !fileBrowserLoading() ? (
                      <Text class="px-2 py-3 text-footnote text-secondary-label">
                        这里没有可选的文件
                      </Text>
                    ) : (
                      <Text class="px-2 py-3 text-footnote text-secondary-label">
                        正在读取目录…
                      </Text>
                    )
                  }
                  footer={
                    fileBrowserTruncated() ? (
                      <Text class="px-2 py-2 text-footnote text-secondary-label">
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
                      class="min-h-11 flex-row items-center gap-2.5 px-3 py-2.5 active:bg-fill-tertiary"
                    >
                      <AppIcon name={entry().is_dir ? "folder" : "file"} size={17} color={token(entry().is_dir ? "primary" : "secondary-label")} />
                      <Text
                        class="flex-1 text-subhead text-card-foreground"
                        style={{ numberOfLines: 1 }}
                      >
                        {entry().name}
                      </Text>
                      {entry().is_dir ? (
                        <AppIcon name="chevronRight" size={14} color={token("tertiary-label")} />
                      ) : (
                        <Text class="text-footnote text-secondary-label">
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
            <View class="gap-3 rounded-card border border-separator bg-card p-3.5">
              <View class="gap-1">
                <Text class={`${type.headline} text-card-foreground`}>
                  文件链接
                </Text>
                <Text class="text-footnote text-secondary-label">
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
                    class={control.field}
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
                  class="text-footnote text-destructive"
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
        backdropClass="bg-scrim"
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
        class="bg-scrim"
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
        class="flex-col overflow-hidden rounded-sheet border border-separator bg-background shadow-sheet"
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
