import { boot, characters, characterDetail, config, librarySection, mountedPages, openSettings, page, settingsSection, settingsStack, showCharacterDetail, showPage, type LibrarySection, type Page, type SettingsSection } from "./src/store";
import { effect, keymap, mount, safeArea, Text, token, View } from "nsh";
import {
  Button,
  Command,
  createNavStack,
  Input,
  NavPage,
  NavStack,
  Tab,
  Tabs,
} from "nsh/base";
import { Icon, TabBar } from "nsh/mobile";
import { ChatPage } from "./src/pages/ChatPage";
import { LibraryPage } from "./src/pages/LibraryPage";
import { ModelSettingsPage, MyPage } from "./src/pages/SettingsPage";
import { AppearanceSettingsPage, ExtensionsSettingsPage, MediaSettingsPage } from "./src/pages/EcosystemPages";
import { BackupPage } from "./src/pages/BackupPage";
import { SearchPage } from "./src/pages/SearchPage";
import { AppDialog, DesktopNavHeader, iosHeaderAction, iosSaveHeaderItems, ToastHost } from "./src/components/ui";
import {
  appSidebar,
  isCompact,
  isIOS,
  keyboardHeight,
  keyboardOpen,
  usesNativeIOSHeader,
  usesNativeTabBar,
} from "./src/adaptation";
import { HeaderToolbar, headerItems, libraryHeaderActions, type HeaderAction } from "./src/headerActions";
import { FilePickerDialog } from "./src/components/FilePickerDialog";
import { chatMobilePane, commandPaletteOpen, librarySubpage, searchOpen } from "./src/uiState";
import { applyAccentTheme, preferences } from "./src/preferences";
import { t } from "./src/i18n";

type TabEntry = { id: Page; icon: string; labelKey: string; detailKey: string };

const TABS: TabEntry[] = [
  { id: "chat", icon: "💬", labelKey: "nav.chat", detailKey: "nav.chatDetail" },
  { id: "library", icon: "📚", labelKey: "nav.library", detailKey: "nav.libraryDetail" },
  { id: "settings", icon: "👤", labelKey: "nav.settings", detailKey: "nav.settingsDetail" },
];

const libraryStack = createNavStack(["library"]);
const TAB_SVGS = [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#000" d="M4 4h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H9l-5 4v-4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z"/></svg>',
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#000" d="M5 3h4v18H5zM11 3h3v18h-3zM16 4l4 1-4 16-3-1z"/></svg>',
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#000" d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm0 2c-4 0-7 2.2-7 5v1h14v-1c0-2.8-3-5-7-5z"/></svg>',
];

function nativeTabIcon(symbol: string, svg: string) {
  // With both props the SVG is primary; iOS should use the SF Symbol directly.
  return isIOS
    ? Icon({ symbol })
    : Icon({ symbol, svg });
}

function nativeTabItems() {
  return [
    {
      title: t(TABS[0].labelKey),
      icon: nativeTabIcon("bubble.left.and.bubble.right", TAB_SVGS[0]),
      selectedIcon: nativeTabIcon(
        "bubble.left.and.bubble.right.fill",
        TAB_SVGS[0],
      ),
    },
    {
      title: t(TABS[1].labelKey),
      icon: nativeTabIcon("books.vertical", TAB_SVGS[1]),
      selectedIcon: nativeTabIcon("books.vertical.fill", TAB_SVGS[1]),
    },
    {
      title: t(TABS[2].labelKey),
      icon: nativeTabIcon("person", TAB_SVGS[2]),
      selectedIcon: nativeTabIcon("person.fill", TAB_SVGS[2]),
    },
  ];
}

function openTab(tab: Page) {
  showPage(tab);
  if (tab === "settings") {
    settingsSection.set("home");
    settingsStack.setRoutes(["home"]);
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

function openLibrary(section: LibrarySection) {
  if (librarySection() !== section) {
    librarySection.set(section);
    librarySubpage.set(false);
  }
  openTab("library");
}

function settingsTitle(section: SettingsSection): string {
  if (section === "home") return t("settings.home.title");
  if (section === "model") return t("settings.model.title");
  if (section === "appearance") return t("settings.appearance.title");
  if (section === "media") return t("settings.media.title");
  if (section === "extensions") return t("settings.extensions.title");
  return t("settings.data.title");
}

const COMMAND_ENTRIES = [
  {
    id: "action-search",
    icon: "🔍",
    labelKey: "command.search",
    detailKey: "command.searchDetail",
    group: "工具",
    keywords: ["search", "搜索"],
    run: () => {
      commandPaletteOpen.set(false);
      searchOpen.set(true);
    },
  },
  {
    id: "page-chat",
    icon: "💬",
    labelKey: "command.chat",
    detailKey: "command.chatDetail",
    group: "页面",
    keywords: ["chat"],
    run: () => openTab("chat"),
  },
  {
    id: "page-library-characters",
    icon: "👤",
    labelKey: "command.characters",
    detailKey: "command.charactersDetail",
    group: "页面",
    keywords: ["character", "角色"],
    run: () => openLibrary("characters"),
  },
  {
    id: "page-library-groups",
    icon: "👥",
    labelKey: "command.groups",
    detailKey: "command.groupsDetail",
    group: "页面",
    keywords: ["group", "群聊", "多人"],
    run: () => openLibrary("groups"),
  },
  {
    id: "page-library-persona",
    icon: "🙋",
    labelKey: "command.persona",
    detailKey: "command.personaDetail",
    group: "页面",
    keywords: ["persona", "人设"],
    run: () => openLibrary("persona"),
  },
  {
    id: "page-library-worldinfo",
    icon: "📖",
    labelKey: "command.worldinfo",
    detailKey: "command.worldinfoDetail",
    group: "页面",
    keywords: ["world", "lorebook", "世界书"],
    run: () => openLibrary("worldinfo"),
  },
  {
    id: "page-library-prompts",
    icon: "🧩",
    labelKey: "command.prompts",
    detailKey: "command.promptsDetail",
    group: "页面",
    keywords: ["prompt", "提示词"],
    run: () => openLibrary("prompts"),
  },
  {
    id: "page-library-quickreplies",
    icon: "⚡",
    labelKey: "command.quickreplies",
    detailKey: "command.quickrepliesDetail",
    group: "页面",
    keywords: ["quick reply", "快捷回复"],
    run: () => openLibrary("quickreplies"),
  },
  {
    id: "page-library-regex",
    icon: "🪄",
    labelKey: "command.regex",
    detailKey: "command.regexDetail",
    group: "页面",
    keywords: ["regex", "正则"],
    run: () => openLibrary("regex"),
  },
  {
    id: "page-settings-model",
    icon: "⚙️",
    labelKey: "command.model",
    detailKey: "command.modelDetail",
    group: "页面",
    keywords: ["settings", "model", "模型", "我的"],
    run: () => openSettings("model"),
  },
  {
    id: "page-settings-appearance",
    icon: "🎨",
    labelKey: "command.appearance",
    detailKey: "command.appearanceDetail",
    group: "页面",
    keywords: ["appearance", "theme", "locale", "个性化", "语言", "主题"],
    run: () => openSettings("appearance"),
  },
  {
    id: "page-settings-media",
    icon: "🖼️",
    labelKey: "command.media",
    detailKey: "command.mediaDetail",
    group: "页面",
    keywords: ["media", "translation", "image", "tts", "翻译", "生图", "语音"],
    run: () => openSettings("media"),
  },
  {
    id: "page-settings-extensions",
    icon: "🧩",
    labelKey: "command.extensions",
    detailKey: "command.extensionsDetail",
    group: "页面",
    keywords: ["extensions", "package", "扩展", "主题包"],
    run: () => openSettings("extensions"),
  },
  {
    id: "page-settings-data",
    icon: "💾",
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
              <Text class="text-base">{meta?.icon ?? "•"}</Text>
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

function SearchOverlay() {
  return (
    <AppDialog
      open={searchOpen()}
      variant="palette"
      testID="search-palette"
      accessibilityLabel="全局搜索"
      size="lg"
      panelClass="gap-0"
      onCancel={() => searchOpen.set(false)}
    >
      <SearchPage onClose={() => searchOpen.set(false)} />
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

  const appHeaderStyle = {
    backgroundColor: token("card"),
    color: token("card-foreground"),
    tintColor: token("primary"),
  };
  const searchHeaderActions = (): HeaderAction[] => [
    {
      key: "open-search",
      testID: "open-search",
      label: "搜索全部内容",
      icon: "search",
      onPress: () => searchOpen.set(true),
    },
  ];
  const mobileHeaderRight = <HeaderToolbar actions={searchHeaderActions} />;
  const libraryHeaderRight = (
    <HeaderToolbar
      actions={() => [...libraryHeaderActions(), ...searchHeaderActions()]}
    />
  );

  const iosMobileHeaderItems = () => {
    const items = headerItems(searchHeaderActions());
    const save = iosSaveHeaderItems(iosHeaderAction());
    return save ? [...save, ...items] : items;
  };
  const iosLibraryHeaderItems = () => [
    ...iosMobileHeaderItems(),
    ...headerItems(libraryHeaderActions()),
  ];

  keymap.bind("mod+k", () => commandPaletteOpen.update((value) => !value), {
    when: "always",
  });
  keymap.bind("mod+f", () => searchOpen.set(true), { when: "always" });
  keymap.bind("mod+1", () => openTab("chat"), { when: "always" });
  keymap.bind("mod+2", () => openTab("library"), { when: "always" });
  keymap.bind("mod+3", () => openTab("settings"), { when: "always" });

  // Tab keep-alive: a tab mounts on first visit, then stays mounted and is
  // hidden when inactive, preserving local state, scroll positions and loaded
  // data instead of remounting/reloading on every switch.
  const tabPanelStyle = (tab: Page) => ({
    flex: 1,
    flexDirection: "column" as const,
    display: page() === tab ? ("flex" as const) : ("none" as const),
  });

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
            : isCompact() && usesNativeTabBar()
              ? 0
              : insets().bottom,
      }}
    >
      {isCompact() ? null : (
        <View
          class={
            sidebar().expanded
              ? "flex-col gap-3 border-r border-sidebar-border bg-sidebar px-3 py-4"
              : "flex-col items-center gap-3 border-r border-sidebar-border bg-sidebar px-2 py-4"
          }
          style={{ width: sidebar().width }}
        >
          <View
            class={
              sidebar().expanded
                ? "flex-row items-center gap-3 px-1 pb-1"
                : "items-center justify-center"
            }
          >
            <View class="h-10 w-10 items-center justify-center rounded-2xl bg-primary">
              <Text
                class="text-lg font-semibold"
                style={{ color: token("primary-foreground") }}
              >
                T
              </Text>
            </View>
            {sidebar().expanded ? (
              <View class="flex-1 gap-0.5">
                <Text class="text-sm font-semibold text-sidebar-foreground">
                  Tavern NSH
                </Text>
                <Text class="text-xs text-muted-foreground">{t("app.tagline")}</Text>
              </View>
            ) : null}
          </View>

          <Button
            testID="open-search"
            accessibilityLabel={t("shell.search")}
            onPress={() => searchOpen.set(true)}
            class={
              sidebar().expanded
                ? "h-9 w-full flex-row items-center gap-2 rounded-xl border border-sidebar-border bg-card px-2.5 active:opacity-80"
                : "h-10 w-full items-center justify-center rounded-xl border border-sidebar-border bg-card active:opacity-80"
            }
          >
            <Text class="text-sm">🔍</Text>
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
            <Each of={TABS} key={(tab) => tab.id}>
              {(tab) => {
                const active = () => page() === tab().id;
                return (
                  <Tab
                    testID={`nav-${tab().id}`}
                    selected={active()}
                    accessibilityLabel={t(tab().labelKey)}
                    onPress={() => openTab(tab().id)}
                    class={`w-full flex-row items-center gap-3 rounded-2xl px-3 py-2.5 active:opacity-80 ${
                      active() ? "bg-sidebar-accent" : "bg-transparent"
                    }`}
                  >
                    {sidebar().expanded ? (
                      <View
                        class={`h-9 w-9 items-center justify-center rounded-xl ${
                          active() ? "bg-primary" : "bg-muted"
                        }`}
                      >
                        <Text class="text-base">{tab().icon}</Text>
                      </View>
                    ) : (
                      <Text class="text-base">{tab().icon}</Text>
                    )}
                    {sidebar().expanded ? (
                      <View class="flex-1 gap-0.5">
                        <Text class="text-sm font-medium text-sidebar-foreground">
                          {t(tab().labelKey)}
                        </Text>
                        <Text
                          class="text-xs text-muted-foreground"
                          style={{ numberOfLines: 1 }}
                        >
                          {t(tab().detailKey)}
                        </Text>
                      </View>
                    ) : (
                      <Text
                        class="text-xs font-medium"
                        style={{
                          color: active()
                            ? token("sidebar-accent-foreground")
                            : token("sidebar-foreground"),
                        }}
                      >
                        {t(tab().labelKey)}
                      </Text>
                    )}
                  </Tab>
                );
              }}
            </Each>
          </Tabs>

          <View class="w-full gap-1.5 border-t border-sidebar-border pt-3">
            <Button
              testID="open-command-palette"
              accessibilityLabel={t("shell.command")}
              onPress={() => commandPaletteOpen.set(true)}
              class={
                sidebar().expanded
                  ? "h-9 w-full flex-row items-center gap-2 rounded-xl px-2.5 active:opacity-80"
                  : "h-10 w-full items-center justify-center rounded-xl active:opacity-80"
              }
            >
              <Text class="text-sm">⌘</Text>
              {sidebar().expanded ? (
                <>
                  <Text class="flex-1 text-left text-xs text-muted-foreground">
                    {t("shell.command")}
                  </Text>
                  <Text class="text-[11px] text-muted-foreground">⌘K</Text>
                </>
              ) : null}
            </Button>
            <Button
              testID="sidebar-model-status"
              accessibilityLabel="模型连接状态"
              onPress={() => openSettings("model")}
              class={
                sidebar().expanded
                  ? "w-full flex-row items-center gap-2.5 rounded-2xl border border-border bg-card px-3 py-2.5 active:opacity-80"
                  : "h-11 w-11 items-center justify-center rounded-2xl border border-border bg-card active:opacity-80"
              }
            >
              <View
                class={`h-2.5 w-2.5 rounded-full ${
                  modelReady() ? "bg-primary" : "bg-muted-foreground"
                }`}
              />
              {sidebar().expanded ? (
                <View class="flex-1 gap-0.5">
                  <Text class="text-xs font-medium text-card-foreground">
                    {modelReady() ? t("shell.modelReady") : t("shell.modelMissing")}
                  </Text>
                  <Text
                    class="text-xs text-muted-foreground"
                    style={{ numberOfLines: 1 }}
                  >
                    {modelReady() ? config().model : t("shell.goSettings")}
                  </Text>
                </View>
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
            {isCompact() ? (
              <NavStack
                testID="library-nav"
                class="flex-1"
                state={libraryStack}
              >
                {(_route) => (
                  <NavPage
                    testID="library-page"
                    title="库"
                    headerStyle={appHeaderStyle}
                    headerVisible={!librarySubpage()}
                    headerRight={usesNativeIOSHeader() ? undefined : libraryHeaderRight}
                    ios={
                      usesNativeIOSHeader()
                        ? { headerRightItems: iosLibraryHeaderItems() }
                        : undefined
                    }
                  >
                    <LibraryPage />
                  </NavPage>
                )}
              </NavStack>
            ) : (
              <LibraryPage />
            )}
          </View>
        ) : null}
        {mountedPages.settings() ? (
          <View style={tabPanelStyle("settings")}>
            <NavStack
              testID="settings-nav"
              class="flex-1"
              state={settingsStack}
              onChange={(event) => {
                const routes = event.routes;
                settingsSection.set(routes[routes.length - 1] ?? "home");
              }}
            >
              {(route) => (
                <NavPage
                  testID={
                    route === "home" ? "settings-page" : `settings-page-${route}`
                  }
                  title={settingsTitle(route)}
                  header={
                    isCompact() ? undefined : (
                      <DesktopNavHeader
                        title={settingsTitle(route)}
                        onBack={
                          route === "home"
                            ? undefined
                            : () => {
                                settingsSection.set("home");
                                settingsStack.pop();
                              }
                        }
                        backTestID="settings-back"
                        testID="settings-header"
                      />
                    )
                  }
                  headerStyle={appHeaderStyle}
                  hidesBottomBarWhenPushed={isCompact() && route !== "home"}
                  headerRight={
                    isCompact() && !usesNativeIOSHeader()
                      ? mobileHeaderRight
                      : undefined
                  }
                  ios={
                    isCompact() && usesNativeIOSHeader()
                      ? { headerRightItems: iosMobileHeaderItems() }
                      : undefined
                  }
                >
                  {route === "home" ? (
                    <MyPage
                      onOpenModel={() => openSettings("model")}
                      onOpenAppearance={() => openSettings("appearance")}
                      onOpenMedia={() => openSettings("media")}
                      onOpenExtensions={() => openSettings("extensions")}
                      onOpenData={() => openSettings("data")}
                    />
                  ) : route === "model" ? (
                    <ModelSettingsPage />
                  ) : route === "appearance" ? (
                    <AppearanceSettingsPage />
                  ) : route === "media" ? (
                    <MediaSettingsPage />
                  ) : route === "extensions" ? (
                    <ExtensionsSettingsPage />
                  ) : (
                    <BackupPage />
                  )}
                </NavPage>
              )}
            </NavStack>
          </View>
        ) : null}

        {isCompact() &&
        !keyboardOpen() &&
        !(page() === "library" && librarySubpage()) &&
        !(page() === "settings" && settingsSection() !== "home") &&
        !(page() === "chat" && chatMobilePane() === "chat") ? (
          usesNativeTabBar() ? (
            <TabBar
              testID="native-tabbar"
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
          ) : (
            <View
              testID="compact-tabbar"
              class="border-t border-border bg-card px-2 py-1"
            >
              <Tabs
                orientation="horizontal"
                accessibilityLabel="主导航"
                class="flex-row items-center gap-1"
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
                        class={`h-10 flex-1 flex-row items-center justify-center gap-1.5 rounded-xl active:opacity-80 ${
                          active() ? "bg-sidebar-accent" : "bg-transparent"
                        }`}
                      >
                        <Text class="text-sm">{tab().icon}</Text>
                        <Text class="text-xs font-medium">
                          {t(tab().labelKey)}
                        </Text>
                      </Tab>
                    );
                  }}
                </Each>
              </Tabs>
            </View>
          )
        ) : null}
      </View>

      <CommandPalette />
      <SearchOverlay />
      <FilePickerDialog />
      <ToastHost />
    </View>
  );
}

mount(App);
