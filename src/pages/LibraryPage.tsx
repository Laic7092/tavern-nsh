import { computed, View } from "nsh";
import { librarySection, type LibrarySection } from "../store";
import { LibraryTabs } from "../components/LibraryTabs";
import { isCompact } from "../adaptation";
import { CharactersPage } from "./CharactersPage";
import { GroupPage } from "./GroupPage";
import { PersonaPage } from "./PersonaPage";
import { WorldInfoPage } from "./WorldInfoPage";
import { PromptPage } from "./PromptPage";
import { QuickRepliesPage } from "./QuickRepliesPage";
import { RegexPage } from "./RegexPage";

/**
 * A section stays mounted once visited; each condition only reads its own
 * latched boolean so switching sections never remounts the previous one.
 */
function visitedSection(section: LibrarySection) {
  return computed<boolean>(
    (previous) => previous === true || librarySection() === section,
  );
}

export function LibraryPage() {
  const seenCharacters = visitedSection("characters");
  const seenGroups = visitedSection("groups");
  const seenPersona = visitedSection("persona");
  const seenWorldInfo = visitedSection("worldinfo");
  const seenPrompts = visitedSection("prompts");
  const seenQuickReplies = visitedSection("quickreplies");
  const seenRegex = visitedSection("regex");
  const active = (section: LibrarySection) => librarySection() === section;
  const panelStyle = (section: LibrarySection) => ({
    flex: 1,
    flexDirection: "column" as const,
    display: active(section) ? ("flex" as const) : ("none" as const),
  });
  return (
    <View class="flex-1 flex-col bg-background">
      {isCompact() ? null : <LibraryTabs />}
      <View class="flex-1">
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
