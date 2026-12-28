import {
  boot,
  closeOverlay,
  contextAsset,
  contextualSettings,
  mountedOverlays,
  openLibrarySection,
  openManage,
  openSearch,
  openSettings,
  page,
  sending,
  notice,
  type LibrarySection,
} from "./src/store";
import { effect, keymap, mount, safeArea, Text, token, View } from "nsh";
import { ChatPage } from "./src/pages/ChatPage";
import { LibraryPage } from "./src/pages/LibraryPage";
import { SettingsPage } from "./src/pages/SettingsPage";
import { SearchPage } from "./src/pages/SearchPage";
import { ActionButton, ToastHost } from "./src/components/ui";
import { isCompact, keyboardHeight } from "./src/adaptation";
import { FilePickerPage } from "./src/components/FilePickerPage";
import { applyAccentTheme, preferences } from "./src/preferences";
import { resolveHotkeys } from "./src/hotkeys";
import { playFeedbackSound } from "./src/sound";
import { importPrompt } from "./src/filePicker";
import { loadQuickReplySets } from "./src/quickReplies";
import { t } from "./src/i18n";
import { settingsTitle } from "./src/pages/settingsFrame";

const ASSET_TITLE_KEYS: Record<LibrarySection, string> = {
  characters: "library.characters",
  groups: "library.groups",
  persona: "library.persona",
  worldinfo: "library.worldinfo",
  prompts: "library.prompts",
  quickreplies: "library.quickreplies",
  regex: "library.regex",
};

function isContextualOverlay(): boolean {
  return contextAsset() !== null || contextualSettings() !== null;
}

function overlayTitle(): string {
  const asset = contextAsset();
  if (asset) {
    return `${t("shell.contextAsset")} · ${t(ASSET_TITLE_KEYS[asset])}`;
  }
  const settings = contextualSettings();
  if (settings) {
    return `${t("shell.contextAsset")} · ${settingsTitle(settings)}`;
  }
  if (page() === "library") return t("shell.manage");
  if (page() === "settings") return t("shell.settings");
  return t("shell.search");
}

function App() {
  void boot().then(() => loadQuickReplySets());
  let appliedThemeKey = `${preferences().accent_preset}:${
    preferences().custom_accent ?? ""
  }`;
  effect(() => {
    const prefs = preferences();
    const key = `${prefs.accent_preset}:${prefs.custom_accent ?? ""}`;
    if (key === appliedThemeKey) return;
    appliedThemeKey = key;
    setTimeout(() => applyAccentTheme(prefs), 0);
  });
  const insets = safeArea;

  effect(() => {
    const bindings = resolveHotkeys(preferences());
    const actions: Record<string, () => void> = {
      search: () => openSearch(),
      manage: () => openManage(),
      settings: () => openSettings("home"),
      closeOverlay: () => closeOverlay(),
    };
    const unbinds: (() => void)[] = [];
    for (const [id, handler] of Object.entries(actions)) {
      const keys = bindings[id]?.trim();
      if (!keys) continue;
      try {
        unbinds.push(keymap.bind(keys, handler, { when: "always" }));
      } catch {
        // Invalid custom shortcut: keep the remaining bindings active.
      }
    }
    // Search is also available on Cmd/Ctrl+F by convention.
    if (bindings.search && bindings.search !== "mod+f") {
      try {
        unbinds.push(
          keymap.bind("mod+f", () => openSearch(), { when: "always" }),
        );
      } catch {
        // ignore invalid legacy binding
      }
    }
    return () => {
      for (const unbind of unbinds) unbind();
    };
  });

  effect(() => {
    const text = notice();
    if (text) void playFeedbackSound("notice");
  });

  let wasSending = false;
  effect(() => {
    const active = sending();
    if (wasSending && !active) void playFeedbackSound("done");
    wasSending = active;
  });

  return (
    <View
      testID="app-root"
      class="flex-1 bg-background"
      style={{
        flexDirection: "column",
        paddingTop: isCompact() ? 0 : insets().top,
        paddingLeft: insets().left,
        paddingRight: insets().right,
        paddingBottom:
          keyboardHeight() > 0 ? keyboardHeight() : insets().bottom,
      }}
    >
      <View
        class="flex-1 flex-col"
        style={{ display: page() === "chat" ? "flex" : "none" }}
      >
        <ChatPage />
      </View>

      <View
        testID="app-overlay"
        class={
          isCompact()
            ? "flex-1 flex-col bg-background"
            : "flex-1 flex-col items-center justify-center bg-black/25 p-5"
        }
        style={{ display: page() === "chat" ? "none" : "flex" }}
      >
          <View
            testID="overlay-panel"
            class={
              isCompact()
                ? "flex-1 flex-col bg-background"
                : "flex-1 flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-xl"
            }
            style={
              isCompact()
                ? undefined
                : {
                    width: "100%",
                    maxWidth: isContextualOverlay() ? 980 : 1180,
                    maxHeight: "100%",
                  }
            }
          >
            {isCompact() ? null : (
              <View
                testID="overlay-header"
                class="flex-row items-center gap-3 border-b border-border bg-card px-3 py-2.5"
              >
                {isContextualOverlay() ? (
                  <ActionButton
                    testID="overlay-close"
                    label={t("shell.backToContext")}
                    tone="ghost"
                    onPress={closeOverlay}
                  />
                ) : null}
                <Text
                  class="flex-1 text-sm font-semibold text-card-foreground"
                  style={{ numberOfLines: 1 }}
                >
                  {overlayTitle()}
                </Text>
                {isContextualOverlay() ? null : (
                  <ActionButton
                    testID="overlay-close"
                    label={t("shell.closeOverlay")}
                    icon="close"
                    tone="outline"
                    onPress={closeOverlay}
                  />
                )}
              </View>
            )}

            <View
              class="flex-1 flex-col"
              style={{ display: page() === "library" ? "flex" : "none" }}
            >
              {mountedOverlays.library() ? <LibraryPage /> : null}
            </View>
            <View
              class="flex-1 flex-col"
              style={{ display: page() === "settings" ? "flex" : "none" }}
            >
              {mountedOverlays.settings() ? <SettingsPage /> : null}
            </View>
            <View
              class="flex-1 flex-col"
              style={{ display: page() === "search" ? "flex" : "none" }}
            >
              {mountedOverlays.search() ? <SearchPage /> : null}
            </View>
          </View>
      </View>
      {importPrompt() !== null ? <FilePickerPage /> : null}
      <ToastHost />
    </View>
  );
}

mount(App);
