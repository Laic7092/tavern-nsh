import { boot, characters, characterDetail, config, librarySection, loadWorldBooks, page, settingsSection, showCharacterDetail, type LibrarySection, type Page } from "./src/store";
import { computed, keymap, mount, signal, Text, token, View } from "nsh";
import { Button, Dialog, Input } from "nsh/base";
import { ChatPage } from "./src/pages/ChatPage";
import { LibraryPage } from "./src/pages/LibraryPage";
import { SettingsPage } from "./src/pages/SettingsPage";
import { SearchPage } from "./src/pages/SearchPage";
import { compact, wide } from "./src/components/ui";
import {
  commandPaletteOpen,
  searchOpen,
} from "./src/uiState";

type TabEntry = { id: Page; icon: string; label: string; detail: string };

const TABS: TabEntry[] = [
  { id: "chat", icon: "💬", label: "聊天", detail: "和角色对话" },
  { id: "library", icon: "📚", label: "库", detail: "角色、人设、世界书、预设与工具" },
  { id: "settings", icon: "⚙️", label: "设置", detail: "模型连接、生成与数据" },
];

function openTab(tab: Page) {
  page.set(tab);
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
  openTab("library");
}

function openSettings(section: "model" | "data") {
  settingsSection.set(section);
  page.set("settings");
}

function TabButton(props: {
  tab: TabEntry;
  layout: "full" | "rail" | "tab";
}) {
  const active = () => page() === props.tab.id;
  return (
    <View class={props.layout === "tab" ? "flex-1" : "w-full"}>
      <Button
        testID={`nav-${props.tab.id}`}
        accessibilityLabel={props.tab.label}
        accessibilityState={{ selected: active() }}
        onPress={() => openTab(props.tab.id)}
        class={
          props.layout === "tab"
            ? `w-full flex-col items-center gap-1 rounded-xl py-1.5 active:opacity-80 ${
                active() ? "bg-sidebar-accent" : "bg-transparent"
              }`
            : props.layout === "rail"
              ? `h-14 w-full flex-col items-center justify-center gap-1 rounded-xl active:opacity-80 ${
                  active() ? "bg-sidebar-accent" : "bg-transparent"
                }`
              : `w-full flex-row items-center gap-3 rounded-2xl px-3 py-2.5 active:opacity-80 ${
                  active() ? "bg-sidebar-accent" : "bg-transparent"
                }`
        }
      >
        {props.layout === "full" ? (
          <View
            class={`h-9 w-9 items-center justify-center rounded-xl ${
              active() ? "bg-primary" : "bg-muted"
            }`}
          >
            <Text class="text-base">{props.tab.icon}</Text>
          </View>
        ) : (
          <Text class={props.layout === "rail" ? "text-lg" : "text-base"}>
            {props.tab.icon}
          </Text>
        )}
        {props.layout === "full" ? (
          <View class="flex-1 gap-0.5">
            <Text class="text-sm font-medium text-sidebar-foreground">
              {props.tab.label}
            </Text>
            <Text
              class="text-xs text-muted-foreground"
              style={{ numberOfLines: 1 }}
            >
              {props.tab.detail}
            </Text>
          </View>
        ) : (
          <Text
            class={
              props.layout === "rail" ? "text-xs font-medium" : "text-xs font-medium"
            }
            style={{
              color: active()
                ? token("sidebar-accent-foreground")
                : props.layout === "tab"
                  ? token("muted-foreground")
                  : token("sidebar-foreground"),
            }}
          >
            {props.tab.label}
          </Text>
        )}
      </Button>
    </View>
  );
}

function CommandPalette() {
  const query = signal("");
  const commands = computed(() => {
    const keyword = query().trim().toLowerCase();
    const list = [
      {
        id: "action-search",
        icon: "🔍",
        label: "搜索全部内容",
        detail: "跨角色、聊天、世界书与快捷回复搜索",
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
        run: () => openTab("chat"),
      },
      {
        id: "page-library-characters",
        icon: "👤",
        label: "库 · 角色",
        detail: "角色卡、开场白与角色世界书",
        run: () => openLibrary("characters"),
      },
      {
        id: "page-library-persona",
        icon: "🙋",
        label: "库 · 用户人设",
        detail: "你的名字与用户人设",
        run: () => openLibrary("persona"),
      },
      {
        id: "page-library-worldinfo",
        icon: "📖",
        label: "库 · 世界书",
        detail: "世界设定与触发规则",
        run: () => openLibrary("worldinfo"),
      },
      {
        id: "page-library-prompts",
        icon: "🧩",
        label: "库 · 提示词预设",
        detail: "提示词模板的导入、切换与编辑",
        run: () => openLibrary("prompts"),
      },
      {
        id: "page-library-quickreplies",
        icon: "⚡",
        label: "库 · 快捷回复",
        detail: "常用回复模板",
        run: () => openLibrary("quickreplies"),
      },
      {
        id: "page-library-regex",
        icon: "🪄",
        label: "库 · 正则",
        detail: "消息查找替换规则",
        run: () => openLibrary("regex"),
      },
      {
        id: "page-settings-model",
        icon: "⚙️",
        label: "设置 · 模型与生成",
        detail: "模型连接与生成参数",
        run: () => openSettings("model"),
      },
      {
        id: "page-settings-data",
        icon: "💾",
        label: "设置 · 数据与备份",
        detail: "数据目录与备份恢复",
        run: () => openSettings("data"),
      },
    ];
    if (!keyword) return list;
    return list.filter((item) =>
      `${item.label} ${item.detail}`.toLowerCase().includes(keyword),
    );
  });

  function runCommand(run: () => void) {
    commandPaletteOpen.set(false);
    query.set("");
    run();
  }

  return (
    <Dialog
      open={commandPaletteOpen()}
      animation="fade"
      testID="command-palette"
      accessibilityLabel="跳转与命令"
      onCancel={() => commandPaletteOpen.set(false)}
      onOpenChange={(event) => {
        if (!event.open) commandPaletteOpen.set(false);
      }}
      class="gap-3 rounded-2xl border border-border bg-card p-4"
      style={{ width: 540, maxWidth: "92%", alignSelf: "center", marginTop: 64 }}
      backdropClass="bg-black/30"
    >
      <View class="flex-row items-center justify-between gap-2">
        <Text class="text-sm font-semibold text-card-foreground">
          跳转与命令
        </Text>
        <Text class="text-xs text-muted-foreground">Esc 关闭</Text>
      </View>
      <Input
        testID="command-input"
        accessibilityLabel="搜索页面或命令"
        value={query()}
        placeholder="输入页面或功能，例如：世界书 / 备份…"
        onChange={(event: { value: string }) => query.set(event.value)}
        class="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
      />
      <View class="gap-1">
        {commands().length === 0 ? (
          <Text class="px-2 py-6 text-center text-xs text-muted-foreground">
            没有匹配的页面
          </Text>
        ) : null}
        <Each of={commands()} key={(item) => item.id}>
          {(item) => (
            <View
              testID={`command-${item().id}`}
              onPress={() => runCommand(item().run)}
              class="flex-row items-center gap-3 rounded-xl px-3 py-2.5 active:opacity-80"
            >
              <Text class="text-base">{item().icon}</Text>
              <View class="flex-1 gap-0.5">
                <Text class="text-sm font-medium text-card-foreground">
                  {item().label}
                </Text>
                <Text class="text-xs text-muted-foreground">
                  {item().detail}
                </Text>
              </View>
            </View>
          )}
        </Each>
      </View>
      <Text class="text-xs text-muted-foreground">
        提示：⌘K 跳转任意页面；⌘F 全局搜索；⌘1 / ⌘2 / ⌘3 切换聊天、库、设置。
      </Text>
    </Dialog>
  );
}

function SearchOverlay() {
  return (
    <Dialog
      open={searchOpen()}
      animation="fade"
      testID="search-palette"
      accessibilityLabel="全局搜索"
      onCancel={() => searchOpen.set(false)}
      onOpenChange={(event) => {
        if (!event.open) searchOpen.set(false);
      }}
      class="rounded-2xl border border-border bg-background"
      style={{
        width: compact() ? "100%" : 720,
        maxWidth: "96%",
        height: compact() ? "88%" : 620,
        maxHeight: "88%",
        alignSelf: "center",
        marginTop: compact() ? 24 : 48,
      }}
      backdropClass="bg-black/30"
    >
      <SearchPage onClose={() => searchOpen.set(false)} />
    </Dialog>
  );
}

function App() {
  void boot();
  const currentTab = computed(
    () => TABS.find((tab) => tab.id === page()) ?? TABS[0],
  );
  const modelReady = () => config().base_url !== "" && config().model !== "";

  keymap.bind("mod+k", () => commandPaletteOpen.update((value) => !value), {
    when: "always",
  });
  keymap.bind("mod+f", () => searchOpen.set(true), { when: "always" });
  keymap.bind("mod+1", () => openTab("chat"), { when: "always" });
  keymap.bind("mod+2", () => openTab("library"), { when: "always" });
  keymap.bind("mod+3", () => openTab("settings"), { when: "always" });

  return (
    <View
      class="flex-1 bg-background"
      style={{ flexDirection: compact() ? "column" : "row" }}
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

          <View class="flex-1 gap-1">
            <Each of={TABS} key={(tab) => tab.id}>
              {(tab) => (
                <TabButton
                  tab={tab()}
                  layout={wide() ? "full" : "rail"}
                />
              )}
            </Each>
          </View>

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
        {compact() ? (
          <View class="flex-row items-center justify-between border-b border-border bg-card px-3 py-2.5">
            <View class="flex-row items-center gap-2.5" style={{ minWidth: 0 }}>
              <View class="h-9 w-9 items-center justify-center rounded-xl bg-primary">
                <Text
                  class="text-base font-semibold"
                  style={{ color: token("primary-foreground") }}
                >
                  T
                </Text>
              </View>
              <View class="gap-0.5">
                <Text class="text-sm font-semibold text-card-foreground">
                  {currentTab().label}
                </Text>
                <Text class="text-xs text-muted-foreground">Tavern NSH</Text>
              </View>
            </View>
            <View class="flex-row items-center gap-1.5">
              <Button
                testID="open-search"
                accessibilityLabel="搜索全部内容"
                onPress={() => searchOpen.set(true)}
                class="h-9 w-9 items-center justify-center rounded-xl border border-border bg-background active:opacity-80"
              >
                <Text class="text-sm">🔍</Text>
              </Button>
              <Button
                testID="compact-model-status"
                accessibilityLabel="模型连接状态"
                onPress={() => openSettings("model")}
                class="h-9 flex-row items-center gap-1.5 rounded-full border border-border bg-background px-2.5 active:opacity-80"
              >
                <View
                  class={`h-2 w-2 rounded-full ${
                    modelReady() ? "bg-primary" : "bg-muted-foreground"
                  }`}
                />
                <Text
                  class="text-xs text-muted-foreground"
                  style={{ numberOfLines: 1, maxWidth: 88 }}
                >
                  {modelReady() ? config().model : "未配置模型"}
                </Text>
              </Button>
            </View>
          </View>
        ) : null}

        <View class="flex-1">
          {page() === "chat" ? (
            <ChatPage />
          ) : page() === "library" ? (
            <LibraryPage />
          ) : (
            <SettingsPage />
          )}
        </View>

        {compact() ? (
          <View class="flex-row items-center gap-1 border-t border-border bg-card px-2 py-1.5">
            <Each of={TABS} key={(tab) => tab.id}>
              {(tab) => <TabButton tab={tab()} layout="tab" />}
            </Each>
          </View>
        ) : null}
      </View>

      <CommandPalette />
      <SearchOverlay />
    </View>
  );
}

mount(App);
