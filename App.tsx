import { boot, characters, characterDetail, chatPaneOpen, config, libraryInSection, librarySection, mountedPages, openLibrarySection, openSettings, page, settingsSection, settingsStack, showCharacterDetail, showPage, type Page } from "./src/store";
import { effect, keymap, mount, safeArea, Text, token, View } from "nsh";
import {
  Button,
  Command,
  Input,
  Tab,
  Tabs,
} from "nsh/base";
import { Icon, TabBar } from "nsh/mobile";
import { ChatPage } from "./src/pages/ChatPage";
import { LibraryPage } from "./src/pages/LibraryPage";
import { SettingsPage } from "./src/pages/SettingsPage";
import { SearchPage } from "./src/pages/SearchPage";
import { AppDialog, ToastHost } from "./src/components/ui";
import {
  appSidebar,
  isCompact,
  isIOS,
  keyboardHeight,
  keyboardOpen,
  sidebarCollapsed,
  usesNativeTabBar,
} from "./src/adaptation";
import { FilePickerDialog } from "./src/components/FilePickerDialog";
import { AppIcon, type IconName } from "./src/icons";
import { commandPaletteOpen } from "./src/uiState";
import { applyAccentTheme, preferences } from "./src/preferences";
import { t } from "./src/i18n";

type TabEntry = { id: Page; icon: IconName; labelKey: string };

const TABS: TabEntry[] = [
  { id: "chat", icon: "chat", labelKey: "nav.chat" },
  { id: "library", icon: "books", labelKey: "nav.library" },
  { id: "settings", icon: "person", labelKey: "nav.settings" },
  { id: "search", icon: "search", labelKey: "shell.search" },
];
const SIDEBAR_TABS = TABS.filter((tab) => tab.id !== "search");

const TAB_VISUALS: Record<
  Page,
  { symbol: string; selectedSymbol: string; svg: string }
> = {
  chat: {
    symbol: "bubble.left.and.bubble.right",
    selectedSymbol: "bubble.left.and.bubble.right.fill",
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#000" d="M4 4h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H9l-5 4v-4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z"/></svg>',
  },
  library: {
    symbol: "books.vertical",
    selectedSymbol: "books.vertical.fill",
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#000" d="M5 3h4v18H5zM11 3h3v18h-3zM16 4l4 1-4 16-3-1z"/></svg>',
  },
  settings: {
    symbol: "person",
    selectedSymbol: "person.fill",
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#000" d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm0 2c-4 0-7 2.2-7 5v1h14v-1c0-2.8-3-5-7-5z"/></svg>',
  },
  search: {
    symbol: "magnifyingglass",
    selectedSymbol: "magnifyingglass",
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="none" stroke="#000" stroke-width="2" stroke-linecap="round" d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm5 12l4 4"/></svg>',
  },
};

function nativeTabIcon(symbol: string, svg: string) {
  // With both props the SVG is primary; iOS should use the SF Symbol directly.
  return isIOS
    ? Icon({ symbol })
    : Icon({ symbol, svg });
}

function nativeTabItems() {
  return TABS.map((tab) => {
    const visual = TAB_VISUALS[tab.id];
    return {
      title: t(tab.labelKey),
      icon: nativeTabIcon(visual.symbol, visual.svg),
      selectedIcon: nativeTabIcon(visual.selectedSymbol, visual.svg),
    };
  });
}

function openTab(tab: Page) {
  showPage(tab);
  if (tab === "settings") {
    if (isCompact()) {
      settingsStack.setRoutes(["home"]);
    } else {
      settingsStack.setRoutes([settingsSection()]);
    }
  }
  if (tab === "library") {
    if (
      librarySection() === "characters" &&
      !characterDetail() &&
      characters()[0]
    ) {
      void showCharacterDetail(characters()[0]);
    }
  }
}

const COMMAND_ENTRIES = [
  {
    id: "action-search",
    icon: "search",
    labelKey: "command.search",
    detailKey: "command.searchDetail",
    group: "工具",
    keywords: ["search", "搜索"],
    run: () => {
      commandPaletteOpen.set(false);
      openTab("search");
    },
  },
  {
    id: "page-chat",
    icon: "chat",
    labelKey: "command.chat",
    detailKey: "command.chatDetail",
    group: "页面",
    keywords: ["chat"],
    run: () => openTab("chat"),
  },
  {
    id: "page-library-characters",
    icon: "person",
    labelKey: "command.characters",
    detailKey: "command.charactersDetail",
    group: "页面",
    keywords: ["character", "角色"],
    run: () => openLibrarySection("characters"),
  },
  {
    id: "page-library-groups",
    icon: "users",
    labelKey: "command.groups",
    detailKey: "command.groupsDetail",
    group: "页面",
    keywords: ["group", "群聊", "多人"],
    run: () => openLibrarySection("groups"),
  },
  {
    id: "page-library-persona",
    icon: "persona",
    labelKey: "command.persona",
    detailKey: "command.personaDetail",
    group: "页面",
    keywords: ["persona", "人设"],
    run: () => openLibrarySection("persona"),
  },
  {
    id: "page-library-worldinfo",
    icon: "book",
    labelKey: "command.worldinfo",
    detailKey: "command.worldinfoDetail",
    group: "页面",
    keywords: ["world", "lorebook", "世界书"],
    run: () => openLibrarySection("worldinfo"),
  },
  {
    id: "page-library-prompts",
    icon: "puzzle",
    labelKey: "command.prompts",
    detailKey: "command.promptsDetail",
    group: "页面",
    keywords: ["prompt", "提示词"],
    run: () => openLibrarySection("prompts"),
  },
  {
    id: "page-library-quickreplies",
    icon: "bolt",
    labelKey: "command.quickreplies",
    detailKey: "command.quickrepliesDetail",
    group: "页面",
    keywords: ["quick reply", "快捷回复"],
    run: () => openLibrarySection("quickreplies"),
  },
  {
    id: "page-library-regex",
    icon: "wand",
    labelKey: "command.regex",
    detailKey: "command.regexDetail",
    group: "页面",
    keywords: ["regex", "正则"],
    run: () => openLibrarySection("regex"),
  },
  {
    id: "page-settings-model",
    icon: "settings",
    labelKey: "command.model",
    detailKey: "command.modelDetail",
    group: "页面",
    keywords: ["settings", "model", "模型", "我的"],
    run: () => openSettings("model"),
  },
  {
    id: "page-settings-appearance",
    icon: "palette",
    labelKey: "command.appearance",
    detailKey: "command.appearanceDetail",
    group: "页面",
    keywords: ["appearance", "theme", "locale", "个性化", "语言", "主题"],
    run: () => openSettings("appearance"),
  },
  {
    id: "page-settings-media",
    icon: "image",
    labelKey: "command.media",
    detailKey: "command.mediaDetail",
    group: "页面",
    keywords: ["media", "translation", "image", "tts", "翻译", "生图", "语音"],
    run: () => openSettings("media"),
  },
  {
    id: "page-settings-extensions",
    icon: "puzzle",
    labelKey: "command.extensions",
    detailKey: "command.extensionsDetail",
    group: "页面",
    keywords: ["extensions", "package", "扩展", "主题包"],
    run: () => openSettings("extensions"),
  },
  {
    id: "page-settings-data",
    icon: "drive",
    labelKey: "command.data",
    detailKey: "command.dataDetail",
    group: "页面",
    keywords: ["backup", "备份", "数据", "我的"],
    run: () => openSettings("data"),
  },
];

function commandItems() {
  return COMMAND_ENTRIES.map((entry) => ({
    id: entry.id,
    label: t(entry.labelKey),
    keywords: [...entry.keywords, t(entry.labelKey), t(entry.detailKey)],
    group: entry.group === "工具" ? (preferences().locale === "en" ? "Tools" : "工具") : (preferences().locale === "en" ? "Pages" : "页面"),
  }));
}

function CommandPalette() {
  function runCommand(id: string) {
    const entry = COMMAND_ENTRIES.find((item) => item.id === id);
    if (!entry) return;
    commandPaletteOpen.set(false);
    entry.run();
  }

  return (
    <AppDialog
      open={commandPaletteOpen()}
      testID="command-palette"
      accessibilityLabel={t("shell.command")}
      size="md"
      panelClass="gap-3"
      onCancel={() => commandPaletteOpen.set(false)}
    >
      <View class="flex-row items-center justify-between gap-2">
        <Text class="text-sm font-semibold text-card-foreground">
          {t("shell.command")}
        </Text>
        <Text class="text-xs text-muted-foreground">
          {isCompact() ? t("shell.closeHintCompact") : t("shell.closeHintDesktop")}
        </Text>
      </View>
      <Command
        items={commandItems()}
        placeholder={t("shell.commandHint")}
        accessibilityLabel={t("shell.command")}
        searchAccessibilityLabel="搜索页面或命令"
        autoFocus={!isCompact()}
        searchBarClass="mb-2"
        searchClass="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
        listClass="max-h-80"
        itemClass="group flex-row items-center gap-3 rounded-xl px-3 py-2.5 focus:bg-muted active:opacity-80"
        onSelect={(event) => runCommand(event.id)}
        onCancel={() => commandPaletteOpen.set(false)}
        empty={
          <Text class="px-2 py-6 text-center text-xs text-muted-foreground">
            {t("shell.commandEmpty")}
          </Text>
        }
        renderItem={(entry) => {
          const meta = COMMAND_ENTRIES.find((item) => item.id === entry.id);
          return (
            <View
              testID={`command-${entry.id}`}
              class="flex-1 flex-row items-center gap-3"
            >
              <AppIcon
                name={(meta?.icon as IconName | undefined) ?? "sparkles"}
                size={18}
                color={token("foreground")}
              />
              <View class="flex-1 gap-0.5">
                <Text class="text-sm font-medium text-card-foreground">
                  {t(meta?.labelKey ?? "")}
                </Text>
                <Text class="text-xs text-muted-foreground">
                  {t(meta?.detailKey ?? "")}
                </Text>
              </View>
            </View>
          );
        }}
      />
      {isCompact() ? null : (
        <Text class="text-xs text-muted-foreground">
          {t("shell.commandFooter")}
        </Text>
      )}
    </AppDialog>
  );
}

function App() {
  void boot();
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
  const modelReady = () => config().base_url !== "" && config().model !== "";
  const sidebar = appSidebar;

  keymap.bind("mod+k", () => commandPaletteOpen.update((value) => !value), {
    when: "always",
  });
  keymap.bind("mod+f", () => openTab("search"), { when: "always" });
  keymap.bind("mod+1", () => openTab("chat"), { when: "always" });
  keymap.bind("mod+2", () => openTab("library"), { when: "always" });
  keymap.bind("mod+3", () => openTab("settings"), { when: "always" });
  keymap.bind("mod+4", () => openTab("search"), { when: "always" });

  // Tab keep-alive: a tab mounts on first visit, then stays mounted and is
  // hidden when inactive, preserving local state, scroll positions and loaded
  // data instead of remounting/reloading on every switch.
  const tabPanelStyle = (tab: Page) => ({
    flex: 1,
    flexDirection: "column" as const,
    display: page() === tab ? ("flex" as const) : ("none" as const),
  });
  const nativeTabHidden = () =>
    keyboardOpen() ||
    (page() === "library" && libraryInSection()) ||
    (page() === "settings" && settingsSection() !== "home") ||
    (page() === "chat" && chatPaneOpen());

  return (
    <View
      testID="app-root"
      class="flex-1 bg-background"
      style={{
        flexDirection: isCompact() ? "column" : "row",
        paddingTop: isCompact() ? 0 : insets().top,
        paddingLeft: insets().left,
        paddingRight: insets().right,
        paddingBottom:
          keyboardHeight() > 0
            ? keyboardHeight()
            : isCompact() && usesNativeTabBar() && !nativeTabHidden()
              ? 0
              : insets().bottom,
      }}
    >
      {isCompact() ? null : (
        <View
          testID="app-sidebar"
          class={
            sidebar().expanded
              ? "flex-col gap-3 border-r border-sidebar-border bg-sidebar px-3 py-4"
              : "flex-col items-center gap-3 border-r border-sidebar-border bg-sidebar px-2 py-4"
          }
          style={{ width: sidebar().width }}
        >
          {sidebar().expanded ? (
            <View class="flex-row items-center gap-2.5 px-1 pb-1">
              <View class="h-9 w-9 items-center justify-center rounded-2xl bg-primary">
                <Text
                  class="text-base font-semibold"
                  style={{ color: token("primary-foreground") }}
                >
                  T
                </Text>
              </View>
              <Text
                class="flex-1 text-sm font-semibold text-sidebar-foreground"
                style={{ numberOfLines: 1 }}
              >
                Tavern NSH
              </Text>
              <Button
                testID="sidebar-toggle"
                accessibilityLabel="折叠侧栏"
                hitSlop={4}
                onPress={() => sidebarCollapsed.set(true)}
                class="h-8 w-8 items-center justify-center rounded-lg active:opacity-70"
              >
                <AppIcon
                  name="sidebar"
                  size={16}
                  color={token("muted-foreground")}
                />
              </Button>
            </View>
          ) : (
            <Button
              testID="sidebar-toggle"
              accessibilityLabel="展开侧栏"
              hitSlop={4}
              onPress={() => sidebarCollapsed.set(false)}
              class="h-10 w-10 items-center justify-center rounded-2xl bg-primary active:opacity-80"
            >
              <Text
                class="text-lg font-semibold"
                style={{ color: token("primary-foreground") }}
              >
                T
              </Text>
            </Button>
          )}

          <Button
            testID="open-search"
            accessibilityLabel={t("shell.search")}
            hitSlop={4}
            onPress={() => openTab("search")}
            class={
              sidebar().expanded
                ? `h-9 w-full flex-row items-center gap-2 rounded-xl border px-2.5 active:opacity-80 ${
                    page() === "search"
                      ? "border-sidebar-border bg-sidebar-accent"
                      : "border-sidebar-border bg-card"
                  }`
                : `h-10 w-10 items-center justify-center rounded-xl border active:opacity-80 ${
                    page() === "search"
                      ? "border-sidebar-border bg-sidebar-accent"
                      : "border-sidebar-border bg-card"
                  }`
            }
          >
            <AppIcon name="search" size={16} color={token("muted-foreground")} />
            {sidebar().expanded ? (
              <>
                <Text
                  class="flex-1 text-left text-xs text-muted-foreground"
                  style={{ numberOfLines: 1 }}
                >
                  {t("shell.search")}
                </Text>
                <Text class="text-[11px] text-muted-foreground">⌘F</Text>
              </>
            ) : null}
          </Button>

          <Tabs
            orientation="vertical"
            accessibilityLabel="主导航"
            class="flex-1 flex-col gap-1"
          >
            <Each of={SIDEBAR_TABS} key={(tab) => tab.id}>
              {(tab) => {
                const active = () => page() === tab().id;
                return (
                  <Tab
                    testID={`nav-${tab().id}`}
                    selected={active()}
                    accessibilityLabel={t(tab().labelKey)}
                    onPress={() => openTab(tab().id)}
                    class={`w-full flex-row items-center rounded-xl active:opacity-80 ${
                      sidebar().expanded
                        ? "h-10 gap-3 px-3"
                        : "h-10 justify-center"
                    } ${
                      active() ? "bg-sidebar-accent" : "bg-transparent"
                    }`}
                  >
                    <AppIcon
                      name={tab().icon}
                      size={18}
                      color={token(
                        active() ? "sidebar-accent-foreground" : "sidebar-foreground",
                      )}
                    />
                    {sidebar().expanded ? (
                      <Text
                        class="text-sm font-medium"
                        style={{
                          color: token(
                            active()
                              ? "sidebar-accent-foreground"
                              : "sidebar-foreground",
                          ),
                        }}
                      >
                        {t(tab().labelKey)}
                      </Text>
                    ) : null}
                  </Tab>
                );
              }}
            </Each>
          </Tabs>

          <View
            class={
              sidebar().expanded
                ? "w-full gap-1.5 border-t border-sidebar-border pt-3"
                : "w-full items-center gap-1.5 border-t border-sidebar-border pt-3"
            }
          >
            <Button
              testID="sidebar-model-status"
              accessibilityLabel="模型连接状态"
              hitSlop={4}
              onPress={() => openSettings("model")}
              class={
                sidebar().expanded
                  ? "h-9 w-full flex-row items-center gap-2 rounded-xl px-2.5 active:opacity-80"
                  : "h-10 w-10 items-center justify-center rounded-xl active:opacity-80"
              }
            >
              <View
                class={`h-2 w-2 rounded-full ${
                  modelReady() ? "bg-primary" : "bg-muted-foreground"
                }`}
              />
              {sidebar().expanded ? (
                <Text
                  class="flex-1 text-left text-xs text-muted-foreground"
                  style={{ numberOfLines: 1 }}
                >
                  {modelReady() ? config().model : t("shell.modelMissing")}
                </Text>
              ) : null}
            </Button>
            <Button
              testID="open-command-palette"
              accessibilityLabel={t("shell.command")}
              hitSlop={4}
              onPress={() => commandPaletteOpen.set(true)}
              class={
                sidebar().expanded
                  ? "h-9 w-full flex-row items-center gap-2 rounded-xl px-2.5 active:opacity-80"
                  : "h-10 w-10 items-center justify-center rounded-xl active:opacity-80"
              }
            >
              <Text class="text-sm text-muted-foreground">⌘</Text>
              {sidebar().expanded ? (
                <>
                  <Text class="flex-1 text-left text-xs text-muted-foreground">
                    {t("shell.command")}
                  </Text>
                  <Text class="text-[11px] text-muted-foreground">⌘K</Text>
                </>
              ) : null}
            </Button>
          </View>
        </View>
      )}

      <View class="flex-1 flex-col">
        {mountedPages.chat() ? (
          <View style={tabPanelStyle("chat")}>
            <ChatPage />
          </View>
        ) : null}
        {mountedPages.library() ? (
          <View style={tabPanelStyle("library")}>
            <LibraryPage />
          </View>
        ) : null}
        {mountedPages.settings() ? (
          <View style={tabPanelStyle("settings")}>
            <SettingsPage />
          </View>
        ) : null}
        {mountedPages.search() ? (
          <View style={tabPanelStyle("search")}>
            <SearchPage />
          </View>
        ) : null}

        {isCompact() && usesNativeTabBar() ? (
          <View
            style={{
              display: nativeTabHidden() ? "none" : "flex",
              flexDirection: "column",
            }}
          >
            <TabBar
              testID="native-tabbar"
              hidden={nativeTabHidden()}
              class="bg-card"
              selectedIndex={Math.max(
                0,
                TABS.findIndex((tab) => tab.id === page()),
              )}
              onChange={(event) => {
                const tab = TABS[event.index];
                if (tab) openTab(tab.id);
              }}
              items={nativeTabItems()}
            />
          </View>
        ) : isCompact() && !nativeTabHidden() ? (
          <View
            testID="compact-tabbar"
            class="flex-row items-center gap-2 border-t border-border bg-card px-2 pt-1.5 pb-1"
          >
              <Tabs
                orientation="horizontal"
                accessibilityLabel="主导航"
                class="flex-1 flex-row items-center gap-1.5"
              >
                <Each of={TABS} key={(tab) => tab.id}>
                  {(tab) => {
                    const active = () => page() === tab().id;
                    return (
                      <Tab
                        testID={`nav-${tab().id}`}
                        selected={active()}
                        accessibilityLabel={t(tab().labelKey)}
                        onPress={() => openTab(tab().id)}
                        class={`h-12 flex-1 flex-row items-center justify-center gap-2 rounded-2xl px-2 active:opacity-80 ${
                          active() ? "bg-sidebar-accent" : "bg-transparent"
                        }`}
                      >
                        <AppIcon
                          name={tab().icon}
                          size={20}
                          color={token(active() ? "sidebar-accent-foreground" : "muted-foreground")}
                        />
                        <Text class="text-sm font-medium">
                          {t(tab().labelKey)}
                        </Text>
                      </Tab>
                    );
                  }}
                </Each>
            </Tabs>

          </View>
        ) : null}
      </View>

      <CommandPalette />
      <FilePickerDialog />
      <ToastHost />
    </View>
  );
}

mount(App);
