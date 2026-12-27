import { computed, effect, Scroll, Text, token, View } from "nsh";
import { Button, createNavStack, NavStack } from "nsh/base";
import {
  characters,
  closeOverlay,
  contextAsset,
  librarySection,
  libraryStack,
  openCharacterDetail,
  openSettings,
  selectLibrarySection,
  selected,
  type LibrarySection,
} from "../store";
import { isCompact } from "../adaptation";
import { PageFrame } from "../components/PageFrame";
import { ActionButton, PageScaffold } from "../components/ui";
import { AppIcon, type IconName } from "../icons";
import { CharacterAvatar } from "../components/CharacterAvatar";
import { t } from "../i18n";
import { CharactersPage } from "./CharactersPage";
import { GroupPage } from "./GroupPage";
import { PersonaPage } from "./PersonaPage";
import { WorldInfoPage } from "./WorldInfoPage";
import { PromptPage } from "./PromptPage";
import { QuickRepliesPage } from "./QuickRepliesPage";
import { RegexPage } from "./RegexPage";

const PRIMARY_SECTIONS: {
  value: LibrarySection;
  labelKey: string;
  icon: IconName;
}[] = [
  { value: "characters", labelKey: "library.characters", icon: "person" },
  { value: "groups", labelKey: "library.groups", icon: "users" },
];

const GLOBAL_SECTIONS: {
  value: LibrarySection;
  labelKey: string;
  icon: IconName;
}[] = [
  { value: "persona", labelKey: "library.persona", icon: "persona" },
  { value: "worldinfo", labelKey: "library.worldinfo", icon: "book" },
  { value: "prompts", labelKey: "library.prompts", icon: "prompt" },
  { value: "quickreplies", labelKey: "library.quickreplies", icon: "bolt" },
  { value: "regex", labelKey: "library.regex", icon: "wand" },
];

/**
 * A section stays mounted once visited; each condition only reads its own
 * latched boolean so switching sections never remounts the previous one.
 */
function visitedSection(
  section: LibrarySection,
  active: () => LibrarySection | null,
) {
  return computed<boolean>(
    (previous) => previous === true || active() === section,
  );
}

function sectionSubtitle(section: LibrarySection): string {
  switch (section) {
    case "characters":
      return "角色卡、开场白与世界书";
    case "groups":
      return "多角色群聊与发言顺序";
    case "persona":
      return "你的名字与用户人设";
    case "worldinfo":
      return "世界设定与触发规则";
    case "prompts":
      return "提示词模板与模块";
    case "quickreplies":
      return "常用回复模板";
    case "regex":
      return "消息替换规则";
  }
}

function LibraryHome() {
  const stack = createNavStack(["root"]);
  const activeCharacter = computed(() => selected() ?? characters()[0] ?? null);
  const entryStyle = (): { width: "100%" | "48%" } => ({
    width: isCompact() ? "100%" : "48%",
  });

  function sectionCard(entry: {
    value: LibrarySection;
    labelKey: string;
    icon: IconName;
  }) {
    return (
      <Button
        testID={`library-home-entry-${entry.value}`}
        accessibilityLabel={t(entry.labelKey)}
        onPress={() => selectLibrarySection(entry.value)}
        class="flex-row items-center gap-3 rounded-2xl border border-border bg-card px-3.5 py-3.5 active:opacity-80"
        style={entryStyle()}
      >
        <View class="h-9 w-9 items-center justify-center rounded-xl bg-primary/10">
          <AppIcon name={entry.icon} size={18} color={token("primary")} />
        </View>
        <View class="flex-1 gap-0.5">
          <Text
            class="text-left text-sm font-semibold text-card-foreground"
            style={{ numberOfLines: 1 }}
          >
            {t(entry.labelKey)}
          </Text>
          <Text
            class="text-left text-[11px] text-muted-foreground"
            style={{ numberOfLines: 1 }}
          >
            {sectionSubtitle(entry.value)}
          </Text>
        </View>
        <Text class="text-sm text-muted-foreground">›</Text>
      </Button>
    );
  }

  return (
    <NavStack testID="library-home-nav" class="flex-1" state={stack}>
      {() => (
        <PageFrame
          testID="library-home-page"
          title={t("shell.manage")}
          onBack={closeOverlay}
          backTestID="library-close"
          rootBack
        >
          <PageScaffold testID="library-home" maxWidth={860}>
            <View class="gap-4">
              <Text
                testID="library-home-intro"
                class="px-1 text-xs text-muted-foreground"
              >
                配置角色、群聊与全局资产；返回聊天后当前对话仍然保留。
              </Text>
              {activeCharacter() ? (
                <View
                  testID="library-current-character"
                  class="gap-3 rounded-2xl border border-border bg-card p-4"
                >
                  <View class="flex-row items-center gap-3">
                    <CharacterAvatar
                      character={activeCharacter()!}
                      size={52}
                    />
                    <View class="flex-1 gap-0.5">
                      <Text class="text-[11px] font-medium text-muted-foreground">
                        当前角色
                      </Text>
                      <Text
                        testID="library-current-character-name"
                        class="text-base font-semibold text-card-foreground"
                        style={{ numberOfLines: 1 }}
                      >
                        {activeCharacter()!.name}
                      </Text>
                      <Text
                        class="text-xs text-muted-foreground"
                        style={{ numberOfLines: 1 }}
                      >
                        {activeCharacter()!.creator ||
                          activeCharacter()!.avatar}
                      </Text>
                    </View>
                    <ActionButton
                      testID="library-current-character-detail"
                      label="角色详情"
                      tone="outline"
                      onPress={() =>
                        openCharacterDetail(activeCharacter())
                      }
                    />
                  </View>
                </View>
              ) : null}

              <View class="gap-2">
                <Text class="px-1 text-xs font-medium text-muted-foreground">
                  角色与群聊
                </Text>
                <View class="flex-row flex-wrap gap-2">
                  <Each of={PRIMARY_SECTIONS} key={(entry) => entry.value}>
                    {(entry) => sectionCard(entry())}
                  </Each>
                </View>
              </View>

              <View class="gap-2">
                <Text
                  testID="library-global-assets-title"
                  class="px-1 text-xs font-medium text-muted-foreground"
                >
                  {t("library.globalAssets")}
                </Text>
                <View class="flex-row flex-wrap gap-2">
                  <Each of={GLOBAL_SECTIONS} key={(entry) => entry.value}>
                    {(entry) => sectionCard(entry())}
                  </Each>
                </View>
              </View>

              <View class="flex-row items-center gap-3 rounded-2xl border border-border bg-muted/40 px-4 py-3">
                <Text class="flex-1 text-xs text-muted-foreground">
                  模型连接、外观、媒体与备份在设置中调整。
                </Text>
                <ActionButton
                  testID="library-open-settings"
                  label="设置"
                  tone="outline"
                  onPress={() => openSettings("home")}
                />
              </View>
            </View>
          </PageScaffold>
        </PageFrame>
      )}
    </NavStack>
  );
}

function LibrarySidebar(props: { hidden: boolean }) {
  function categoryButton(entry: {
    value: LibrarySection;
    labelKey: string;
    icon: IconName;
  }) {
    return (
      <Button
        testID={`library-tab-${entry.value}`}
        accessibilityLabel={t(entry.labelKey)}
        accessibilityState={{ selected: librarySection() === entry.value }}
        onPress={() => selectLibrarySection(entry.value)}
        class={`w-full flex-row items-center gap-2.5 rounded-xl px-2.5 py-2.5 active:opacity-80 ${
          librarySection() === entry.value ? "bg-muted" : "bg-transparent"
        }`}
      >
        <View
          class={`h-8 w-8 items-center justify-center rounded-lg ${
            librarySection() === entry.value ? "bg-primary/15" : "bg-muted"
          }`}
        >
          <AppIcon
            name={entry.icon}
            size={16}
            color={token(
              librarySection() === entry.value ? "primary" : "muted-foreground",
            )}
          />
        </View>
        <Text class="flex-1 text-left text-sm font-medium text-card-foreground">
          {t(entry.labelKey)}
        </Text>
      </Button>
    );
  }

  return (
    <View
      testID="library-sidebar"
      class="flex-col border-r border-border bg-card"
      style={{
        display: props.hidden ? "none" : "flex",
        width: props.hidden ? 0 : 244,
      }}
    >
      <Scroll class="flex-1">
        <View class="gap-3 p-2.5">
          <View class="gap-1">
            <Text class="px-2 text-[11px] font-medium text-muted-foreground">
              {t("library.primaryAssets")}
            </Text>
            <Each of={PRIMARY_SECTIONS} key={(entry) => entry.value}>
              {(entry) => categoryButton(entry())}
            </Each>
          </View>
          <View class="gap-1">
            <Text class="px-2 text-[11px] font-medium text-muted-foreground">
              {t("library.globalAssets")}
            </Text>
            <Each of={GLOBAL_SECTIONS} key={(entry) => entry.value}>
              {(entry) => categoryButton(entry())}
            </Each>
          </View>
        </View>
      </Scroll>
    </View>
  );
}

export function LibraryPage() {
  const homeVisible = computed(() => {
    if (!isCompact()) return false;
    const routes = libraryStack.routes();
    return routes[routes.length - 1] === "home";
  });
  const visibleSection = computed<LibrarySection | null>(() =>
    homeVisible() ? null : librarySection(),
  );
  const seenCharacters = visitedSection("characters", visibleSection);
  const seenGroups = visitedSection("groups", visibleSection);
  const seenPersona = visitedSection("persona", visibleSection);
  const seenWorldInfo = visitedSection("worldinfo", visibleSection);
  const seenPrompts = visitedSection("prompts", visibleSection);
  const seenQuickReplies = visitedSection("quickreplies", visibleSection);
  const seenRegex = visitedSection("regex", visibleSection);

  let previousCompact = isCompact();
  let initialized = false;
  effect(() => {
    const compact = isCompact();
    const routes = libraryStack.routes();
    const top = routes[routes.length - 1] ?? "home";
    if (!initialized) {
      initialized = true;
      if (compact && routes[0] !== "home") {
        libraryStack.setRoutes(["home"]);
      } else if (!compact && routes[0] === "home") {
        libraryStack.setRoutes([top === "home" ? "characters" : top]);
      }
    } else if (compact && !previousCompact) {
      if (routes[0] !== "home") {
        libraryStack.setRoutes(top === "home" ? ["home"] : ["home", top]);
      }
    } else if (!compact && previousCompact) {
      if (routes[0] === "home") {
        libraryStack.setRoutes([top === "home" ? "characters" : top]);
      }
    }
    previousCompact = compact;
  });

  const active = (section: LibrarySection) =>
    !homeVisible() && librarySection() === section;
  const panelStyle = (section: LibrarySection) => ({
    flex: 1,
    flexDirection: "column" as const,
    display: active(section) ? ("flex" as const) : ("none" as const),
  });

  const sections = (
    <>
      {seenCharacters() ? (
        <View
          testID="library-section-characters"
          class="flex-1 flex-col"
          style={panelStyle("characters")}
        >
          <CharactersPage />
        </View>
      ) : null}
      {seenGroups() ? (
        <View
          testID="library-section-groups"
          class="flex-1 flex-col"
          style={panelStyle("groups")}
        >
          <GroupPage />
        </View>
      ) : null}
      {seenPersona() ? (
        <View
          testID="library-section-persona"
          class="flex-1 flex-col"
          style={panelStyle("persona")}
        >
          <PersonaPage />
        </View>
      ) : null}
      {seenWorldInfo() ? (
        <View
          testID="library-section-worldinfo"
          class="flex-1 flex-col"
          style={panelStyle("worldinfo")}
        >
          <WorldInfoPage />
        </View>
      ) : null}
      {seenPrompts() ? (
        <View
          testID="library-section-prompts"
          class="flex-1 flex-col"
          style={panelStyle("prompts")}
        >
          <PromptPage embedded />
        </View>
      ) : null}
      {seenQuickReplies() ? (
        <View
          testID="library-section-quickreplies"
          class="flex-1 flex-col"
          style={panelStyle("quickreplies")}
        >
          <QuickRepliesPage />
        </View>
      ) : null}
      {seenRegex() ? (
        <View
          testID="library-section-regex"
          class="flex-1 flex-col"
          style={panelStyle("regex")}
        >
          <RegexPage />
        </View>
      ) : null}
    </>
  );

  return (
    <View testID="library-desktop" class="flex-1 flex-row bg-background">
      <LibrarySidebar hidden={isCompact() || contextAsset() !== null} />
      <View class="flex-1 flex-col">
        <View
          class="flex-1 flex-col"
          style={{
            display: isCompact() && homeVisible() ? "flex" : "none",
          }}
        >
          {isCompact() ? <LibraryHome /> : null}
        </View>
        <View
          class="flex-1 flex-col"
          style={{ display: homeVisible() ? "none" : "flex" }}
        >
          {sections}
        </View>
      </View>
    </View>
  );
}
