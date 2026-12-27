import { computed, effect, Text, token, View } from "nsh";
import { Button, createNavStack, NavStack } from "nsh/base";
import {
  librarySection,
  libraryStack,
  selectLibrarySection,
  type LibrarySection,
} from "../store";
import { LibraryTabs } from "../components/LibraryTabs";
import { isCompact } from "../adaptation";
import { PageFrame } from "../components/PageFrame";
import { PageScaffold } from "../components/ui";
import { AppIcon, type IconName } from "../icons";
import { t } from "../i18n";
import { CharactersPage } from "./CharactersPage";
import { GroupPage } from "./GroupPage";
import { PersonaPage } from "./PersonaPage";
import { WorldInfoPage } from "./WorldInfoPage";
import { PromptPage } from "./PromptPage";
import { QuickRepliesPage } from "./QuickRepliesPage";
import { RegexPage } from "./RegexPage";

const LIBRARY_SECTIONS: {
  value: LibrarySection;
  labelKey: string;
  icon: IconName;
}[] = [
  { value: "characters", labelKey: "library.characters", icon: "person" },
  { value: "groups", labelKey: "library.groups", icon: "users" },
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

function LibraryHome() {
  const stack = createNavStack(["root"]);
  return (
    <NavStack testID="library-home-nav" class="flex-1" state={stack}>
      {() => (
        <PageFrame testID="library-home-page" title={t("nav.library")}>
          <PageScaffold testID="library-home" maxWidth={860}>
            <View class="overflow-hidden rounded-2xl border border-border bg-card">
              <Each of={LIBRARY_SECTIONS} key={(entry) => entry.value}>
                {(entry) => (
                  <Button
                    testID={`library-home-entry-${entry().value}`}
                    accessibilityLabel={t(entry().labelKey)}
                    onPress={() => selectLibrarySection(entry().value)}
                    class="w-full flex-row items-center gap-3 border-b border-border px-4 py-3.5 active:opacity-80"
                  >
                    <View class="h-9 w-9 items-center justify-center rounded-xl bg-muted">
                      <AppIcon
                        name={entry().icon}
                        size={18}
                        color={token("foreground")}
                      />
                    </View>
                    <Text class="flex-1 text-left text-sm font-medium text-card-foreground">
                      {t(entry().labelKey)}
                    </Text>
                    <Text class="text-base text-muted-foreground">›</Text>
                  </Button>
                )}
              </Each>
            </View>
          </PageScaffold>
        </PageFrame>
      )}
    </NavStack>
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

  return (
    <View class="flex-1 flex-col bg-background">
      {isCompact() ? null : <LibraryTabs />}
      <View
        style={{
          flex: 1,
          flexDirection: "column",
          display: homeVisible() ? "flex" : "none",
        }}
      >
        {isCompact() ? <LibraryHome /> : null}
      </View>
      <View
        style={{
          flex: 1,
          flexDirection: "column",
          display: homeVisible() ? "none" : "flex",
        }}
      >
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
      </View>
    </View>
  );
}
