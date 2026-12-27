import { boot, characters, characterDetail, config, librarySection, loadWorldBooks, openSettings, page, settingsSection, settingsStack, showCharacterDetail, type LibrarySection, type Page, type SettingsSection } from "./src/store";
import { computed, keyboardFrame, keymap, mount, platform, safeArea, signal, Text, token, View } from "nsh";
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
import { BackupPage } from "./src/pages/BackupPage";
import { SearchPage } from "./src/pages/SearchPage";
import { AppDialog, compact, DesktopNavHeader, iosHeaderAction, iosSaveHeaderItems, isTestHost, nativeIOSHeader, ToastHost, wide } from "./src/components/ui";
import { HeaderToolbar, headerItems, libraryHeaderActions, type HeaderAction } from "./src/headerActions";
import { FilePickerDialog } from "./src/components/FilePickerDialog";
import { chatMobilePane, commandPaletteOpen, librarySubpage, searchOpen } from "./src/uiState";

type TabEntry = { id: Page; icon: string; label: string; detail: string };

const TABS: TabEntry[] = [
  { id: "chat", icon: "💬", label: "聊天", detail: "和角色对话" },
  { id: "library", icon: "📚", label: "库", detail: "角色、人设、世界书、预设与工具" },
  { id: "settings", icon: "👤", label: "我的", detail: "模型连接、数据与后续扩展" },
];

const libraryStack = createNavStack(["library"]);
const TAB_SVGS = [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#000" d="M4 4h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H9l-5 4v-4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z"/></svg>',
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#000" d="M5 3h4v18H5zM11 3h3v18h-3zM16 4l4 1-4 16-3-1z"/></svg>',
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#000" d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm0 2c-4 0-7 2.2-7 5v1h14v-1c0-2.8-3-5-7-5z"/></svg>',
];

function nativeTabIcon(symbol: string, svg: string) {
  // With both props the SVG is primary; iOS should use the SF Symbol directly.
  return platform.os === "ios"
    ? Icon({ symbol })
    : Icon({ symbol, svg });
}

const NATIVE_TAB_ITEMS = [
  {
    title: TABS[0].label,
    icon: nativeTabIcon("bubble.left.and.bubble.right", TAB_SVGS[0]),
    selectedIcon: nativeTabIcon(
      "bubble.left.and.bubble.right.fill",
      TAB_SVGS[0],
    ),
  },
  {
    title: TABS[1].label,
    icon: nativeTabIcon("books.vertical", TAB_SVGS[1]),
    selectedIcon: nativeTabIcon("books.vertical.fill", TAB_SVGS[1]),
  },
  {
    title: TABS[2].label,
    icon: nativeTabIcon("person", TAB_SVGS[2]),
    selectedIcon: nativeTabIcon("person.fill", TAB_SVGS[2]),
  },
];

function openTab(tab: Page) {
  page.set(tab);
  librarySubpage.set(false);
  if (tab === "settings") {
    settingsSection.set("home");
    settingsStack.setRoutes(["home"]);
  }
  if (tab === "library") {
    if (librarySection() === "worldinfo") {
      void loadWorldBooks();
    }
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
  librarySection.set(section);
  librarySubpage.set(false);
  openTab("library");
}

function settingsTitle(section: SettingsSection): string {
  return section === "home"
    ? "我的"
    : section === "model"
      ? "模型与生成"
      : "数据与备份";
}

const COMMAND_ENTRIES = [
  {
    id: "action-search",
    icon: "🔍",
    label: "搜索全部内容",
    detail: "跨角色、聊天、世界书与快捷回复搜索",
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
    label: "聊天",
    detail: "和角色对话",
    group: "页面",
    keywords: ["chat"],
    run: () => openTab("chat"),
  },
  {
    id: "page-library-characters",
    icon: "👤",
    label: "库 · 角色",
    detail: "角色卡、开场白与角色世界书",
    group: "页面",
    keywords: ["character", "角色"],
    run: () => openLibrary("characters"),
  },
  {
    id: "page-library-groups",
    icon: "👥",
    label: "库 · 群聊",
    detail: "多角色群聊与发言顺序",
    group: "页面",
    keywords: ["group", "群聊", "多人"],
    run: () => openLibrary("groups"),
  },
  {
    id: "page-library-persona",
    icon: "🙋",
    label: "库 · 用户人设",
    detail: "你的名字与用户人设",
    group: "页面",
    keywords: ["persona", "人设"],
    run: () => openLibrary("persona"),
  },
  {
    id: "page-library-worldinfo",
    icon: "📖",
    label: "库 · 世界书",
    detail: "世界设定与触发规则",
    group: "页面",
    keywords: ["world", "lorebook", "世界书"],
    run: () => openLibrary("worldinfo"),
  },
  {
    id: "page-library-prompts",
    icon: "🧩",
    label: "库 · 提示词预设",
    detail: "提示词模板的导入、切换与编辑",
    group: "页面",
    keywords: ["prompt", "提示词"],
    run: () => openLibrary("prompts"),
  },
  {
    id: "page-library-quickreplies",
    icon: "⚡",
    label: "库 · 快捷回复",
    detail: "常用回复模板",
    group: "页面",
    keywords: ["quick reply", "快捷回复"],
    run: () => openLibrary("quickreplies"),
  },
  {
    id: "page-library-regex",
    icon: "🪄",
    label: "库 · 正则",
    detail: "消息查找替换规则",
    group: "页面",
    keywords: ["regex", "正则"],
    run: () => openLibrary("regex"),
  },
  {
    id: "page-settings-model",
    icon: "⚙️",
    label: "我的 · 模型与生成",
    detail: "模型连接与生成参数",
    group: "页面",
    keywords: ["settings", "model", "模型", "我的"],
    run: () => openSettings("model"),
  },
  {
    id: "page-settings-data",
    icon: "💾",
    label: "我的 · 数据与备份",
    detail: "数据目录与备份恢复",
    group: "页面",
    keywords: ["backup", "备份", "数据", "我的"],
    run: () => openSettings("data"),
  },
];

const COMMAND_ITEMS = COMMAND_ENTRIES.map((entry) => ({
  id: entry.id,
  label: entry.label,
  keywords: entry.keywords,
  group: entry.group,
}));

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
      animation="fade"
      testID="command-palette"
      accessibilityLabel="跳转与命令"
      width={540}
      top={64}
      panelClass="gap-3"
      onCancel={() => commandPaletteOpen.set(false)}
    >
      <View class="flex-row items-center justify-between gap-2">
        <Text class="text-sm font-semibold text-card-foreground">
          跳转与命令
        </Text>
        <Text class="text-xs text-muted-foreground">
          {compact() ? "下滑关闭" : "Esc 关闭"}
        </Text>
      </View>
      <Command
        items={COMMAND_ITEMS}
        placeholder="输入页面或功能，例如：世界书 / 备份…"
        accessibilityLabel="跳转与命令"
        searchAccessibilityLabel="搜索页面或命令"
        autoFocus={!compact()}
        searchBarClass="mb-2"
        searchClass="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
        listClass="max-h-80"
        itemClass="group flex-row items-center gap-3 rounded-xl px-3 py-2.5 focus:bg-muted active:opacity-80"
        onSelect={(event) => runCommand(event.id)}
        onCancel={() => commandPaletteOpen.set(false)}
        empty={
          <Text class="px-2 py-6 text-center text-xs text-muted-foreground">
            没有匹配的页面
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
                  {entry.label}
                </Text>
                <Text class="text-xs text-muted-foreground">
                  {meta?.detail ?? ""}
                </Text>
              </View>
            </View>
          );
        }}
      />
      {compact() ? null : (
        <Text class="text-xs text-muted-foreground">
          提示：⌘K 跳转任意页面；⌘F 全局搜索；⌘1 / ⌘2 / ⌘3 切换聊天、库、我的。
        </Text>
      )}
    </AppDialog>
  );
}

function SearchOverlay() {
  return (
    <AppDialog
      open={searchOpen()}
      animation="fade"
      testID="search-palette"
      accessibilityLabel="全局搜索"
      width={compact() ? "100%" : 720}
      height={compact() ? "88%" : 620}
      maxHeight="88%"
      top={compact() ? 24 : 48}
      fill
      panelClass="gap-0"
      class={compact() ? "bg-background" : "gap-0 overflow-hidden border border-border bg-background"}
      onCancel={() => searchOpen.set(false)}
    >
      <SearchPage onClose={() => searchOpen.set(false)} />
    </AppDialog>
  );
}

function App() {
  void boot();
  const insets = safeArea;
  const keyboard = keyboardFrame;
  const keyboardOpen = () => keyboard().height > 0;
  const modelReady = () => config().base_url !== "" && config().model !== "";
  const useNativeTabBar = () =>
    compact() &&
    (platform.os === "ios" || platform.os === "android") &&
    !isTestHost();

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

  return (
    <View
      testID="app-root"
      class="flex-1 bg-background"
      style={{
        flexDirection: compact() ? "column" : "row",
        paddingTop: compact() ? 0 : insets().top,
        paddingLeft: insets().left,
        paddingRight: insets().right,
        paddingBottom:
          keyboard().height > 0
            ? keyboard().height
            : compact() && useNativeTabBar()
              ? 0
              : insets().bottom,
      }}
    >
      {compact() ? null : (
        <View
          class={
            wide()
              ? "flex-col gap-3 border-r border-sidebar-border bg-sidebar px-3 py-4"
              : "flex-col items-center gap-3 border-r border-sidebar-border bg-sidebar px-2 py-4"
          }
          style={{ width: wide() ? 232 : 80 }}
        >
          <View
            class={
              wide()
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
            {wide() ? (
              <View class="flex-1 gap-0.5">
                <Text class="text-sm font-semibold text-sidebar-foreground">
                  Tavern NSH
                </Text>
                <Text class="text-xs text-muted-foreground">本地角色扮演</Text>
              </View>
            ) : null}
          </View>

          <Button
            testID="open-search"
            accessibilityLabel="搜索全部内容"
            onPress={() => searchOpen.set(true)}
            class={
              wide()
                ? "h-9 w-full flex-row items-center gap-2 rounded-xl border border-sidebar-border bg-card px-2.5 active:opacity-80"
                : "h-10 w-full items-center justify-center rounded-xl border border-sidebar-border bg-card active:opacity-80"
            }
          >
            <Text class="text-sm">🔍</Text>
            {wide() ? (
              <>
                <Text
                  class="flex-1 text-left text-xs text-muted-foreground"
                  style={{ numberOfLines: 1 }}
                >
                  搜索全部内容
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
                    accessibilityLabel={tab().label}
                    onPress={() => openTab(tab().id)}
                    class={`w-full flex-row items-center gap-3 rounded-2xl px-3 py-2.5 active:opacity-80 ${
                      active() ? "bg-sidebar-accent" : "bg-transparent"
                    }`}
                  >
                    {wide() ? (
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
                    {wide() ? (
                      <View class="flex-1 gap-0.5">
                        <Text class="text-sm font-medium text-sidebar-foreground">
                          {tab().label}
                        </Text>
                        <Text
                          class="text-xs text-muted-foreground"
                          style={{ numberOfLines: 1 }}
                        >
                          {tab().detail}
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
                        {tab().label}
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
              accessibilityLabel="跳转与命令"
              onPress={() => commandPaletteOpen.set(true)}
              class={
                wide()
                  ? "h-9 w-full flex-row items-center gap-2 rounded-xl px-2.5 active:opacity-80"
                  : "h-10 w-full items-center justify-center rounded-xl active:opacity-80"
              }
            >
              <Text class="text-sm">⌘</Text>
              {wide() ? (
                <>
                  <Text class="flex-1 text-left text-xs text-muted-foreground">
                    跳转与命令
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
                wide()
                  ? "w-full flex-row items-center gap-2.5 rounded-2xl border border-border bg-card px-3 py-2.5 active:opacity-80"
                  : "h-11 w-11 items-center justify-center rounded-2xl border border-border bg-card active:opacity-80"
              }
            >
              <View
                class={`h-2.5 w-2.5 rounded-full ${
                  modelReady() ? "bg-primary" : "bg-muted-foreground"
                }`}
              />
              {wide() ? (
                <View class="flex-1 gap-0.5">
                  <Text class="text-xs font-medium text-card-foreground">
                    {modelReady() ? "模型已就绪" : "未配置模型"}
                  </Text>
                  <Text
                    class="text-xs text-muted-foreground"
                    style={{ numberOfLines: 1 }}
                  >
                    {modelReady() ? config().model : "前往设置"}
                  </Text>
                </View>
              ) : null}
            </Button>
          </View>
        </View>
      )}

      <View class="flex-1 flex-col">
        <View class="flex-1">
          {page() === "chat" ? (
            <ChatPage />
          ) : page() === "library" ? (
            compact() ? (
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
                    headerRight={nativeIOSHeader() ? undefined : libraryHeaderRight}
                    ios={
                      nativeIOSHeader()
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
            )
          ) : (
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
                    compact() ? undefined : (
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
                  hidesBottomBarWhenPushed={compact() && route !== "home"}
                  headerRight={
                    compact() && !nativeIOSHeader()
                      ? mobileHeaderRight
                      : undefined
                  }
                  ios={
                    compact() && nativeIOSHeader()
                      ? { headerRightItems: iosMobileHeaderItems() }
                      : undefined
                  }
                >
                  {route === "home" ? (
                    <MyPage
                      onOpenModel={() => openSettings("model")}
                      onOpenData={() => openSettings("data")}
                    />
                  ) : route === "model" ? (
                    <ModelSettingsPage />
                  ) : (
                    <BackupPage />
                  )}
                </NavPage>
              )}
            </NavStack>
          )}
        </View>

        {compact() &&
        !keyboardOpen() &&
        !(page() === "library" && librarySubpage()) &&
        !(page() === "settings" && settingsSection() !== "home") &&
        !(page() === "chat" && chatMobilePane() === "chat") ? (
          useNativeTabBar() ? (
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
              items={NATIVE_TAB_ITEMS}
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
                        accessibilityLabel={tab().label}
                        onPress={() => openTab(tab().id)}
                        class={`h-10 flex-1 flex-row items-center justify-center gap-1.5 rounded-xl active:opacity-80 ${
                          active() ? "bg-sidebar-accent" : "bg-transparent"
                        }`}
                      >
                        <Text class="text-sm">{tab().icon}</Text>
                        <Text class="text-xs font-medium">
                          {tab().label}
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
