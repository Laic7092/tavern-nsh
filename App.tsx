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
import { continuous, layout, surface, type } from "./src/styles";

function Surface(props: { title: string; testID?: string; maxWidth?: number; children: JSX.Element }) {
  if (isCompact()) return props.children;
  return (
    <View testID="app-overlay" class={surface.scrim}>
      <View
        testID="overlay-panel"
        class={surface.overlayPanel}
        style={{
          ...continuous,
          width: "100%",
          maxWidth: props.maxWidth ?? 1240,
          maxHeight: "100%",
        }}
      >
        <View
          testID="overlay-header"
          class={`min-h-14 flex-row items-center gap-3 px-5 py-(--space-2) ${surface.chrome}`}
        >
          <Text
            class={`flex-1 ${type.title3} text-foreground`}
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
            class="h-9 w-9 rounded-full px-0"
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
      class={`flex-1 bg-background`}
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
