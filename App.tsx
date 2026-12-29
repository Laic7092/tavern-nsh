import { appStack, boot, closeOverlay, openPanelSection, sending, notice } from "./src/store";
import type { AppRoute } from "./src/store";
import { effect, keymap, mount, safeArea, Text, View } from "nsh";
import type { JSX } from "nsh";
import { NavPage, NavStack } from "nsh/base";
import { ChatPage } from "./src/pages/ChatPage";
import { PanelPage } from "./src/pages/PanelPage";
import { ActionButton, ToastHost } from "./src/components/ui";
import { PageFrame } from "./src/components/PageFrame";
import { isCompact, usesRootSafeArea } from "./src/adaptation";
import { FilePickerPage } from "./src/components/FilePickerPage";
import { applyAccentTheme, preferences } from "./src/preferences";
import { resolveHotkeys } from "./src/hotkeys";
import { playFeedbackSound } from "./src/sound";
import { importPrompt } from "./src/filePicker";
import { loadQuickReplySets } from "./src/quickReplies";
import { t } from "./src/i18n";

function Surface(props: { title: string; testID?: string; maxWidth?: number; children: JSX.Element }) {
  if (isCompact()) return props.children;
  return (
    <View
      testID="app-overlay"
      class="flex-1 flex-col items-center justify-center bg-black/25 p-5"
    >
      <View
        testID="overlay-panel"
        class="flex-1 flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-xl"
        style={{ width: "100%", maxWidth: props.maxWidth ?? 1180, maxHeight: "100%" }}
      >
        <View
          testID="overlay-header"
          class="flex-row items-center gap-3 border-b border-border bg-card px-3 py-2.5"
        >
          <Text
            class="flex-1 text-sm font-semibold text-card-foreground"
            style={{ numberOfLines: 1 }}
          >
            {props.title}
          </Text>
          <ActionButton
            testID="overlay-close"
            label={t("shell.closeOverlay")}
            accessibilityLabel={t("shell.closeOverlay")}
            icon="close"
            hideLabel
            tone="ghost"
            class="h-8 w-8 rounded-lg px-0"
            onPress={closeOverlay}
          />
        </View>
        <View testID={props.testID} class="flex-1 flex-col overflow-hidden">{props.children}</View>
      </View>
    </View>
  );
}

function routeView(route: AppRoute) {
  // The app stack only owns route transitions (push/pop and iOS swipe back).
  // Each route renders its own page frame and native header, so the outer
  // stack page must not add another system header or back button row.
  return (
    <NavPage headerVisible={false}>
      {route.kind === "chat" ? (
        <ChatPage />
      ) : (
        <Surface title={t("shell.panel")}>
          <PanelPage />
        </Surface>
      )}
    </NavPage>
  );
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
      manage: () => openPanelSection("characters"),
      settings: () => openPanelSection("api-connections"),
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
        // The app stack only hosts transitions; every route owns its own
        // native header, so the root clears the status bar inset itself.
        paddingTop: insets().top,
        paddingLeft: usesRootSafeArea() ? insets().left : 0,
        paddingRight: usesRootSafeArea() ? insets().right : 0,
        paddingBottom:
          usesRootSafeArea() && !isCompact() ? insets().bottom : 0,
      }}
    >
      <NavStack testID="app-nav" class="flex-1" state={appStack}>
        {(route) => routeView(route)}
      </NavStack>
      {importPrompt() !== null ? <FilePickerPage /> : null}
      <ToastHost />
    </View>
  );
}

mount(App);
