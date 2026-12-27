import { View } from "nsh";
import {
  characterDetail,
  characters,
  librarySection,
  showCharacterDetail,
  type LibrarySection,
} from "../store";
import { librarySubpage } from "../uiState";
import { SectionTabs } from "../components/ui";
import { isCompact, pageSpacing } from "../adaptation";
import { t } from "../i18n";
import { CharactersPage } from "./CharactersPage";
import { GroupPage } from "./GroupPage";
import { PersonaPage } from "./PersonaPage";
import { WorldInfoPage } from "./WorldInfoPage";
import { PromptPage } from "./PromptPage";
import { QuickRepliesPage } from "./QuickRepliesPage";
import { RegexPage } from "./RegexPage";

const SECTIONS: { value: LibrarySection; labelKey: string }[] = [
  { value: "characters", labelKey: "library.characters" },
  { value: "groups", labelKey: "library.groups" },
  { value: "persona", labelKey: "library.persona" },
  { value: "worldinfo", labelKey: "library.worldinfo" },
  { value: "prompts", labelKey: "library.prompts" },
  { value: "quickreplies", labelKey: "library.quickreplies" },
  { value: "regex", labelKey: "library.regex" },
];

export function LibraryPage() {
  function selectSection(section: LibrarySection) {
    librarySection.set(section);
    librarySubpage.set(false);
    if (section === "characters" && !characterDetail() && characters()[0]) {
      void showCharacterDetail(characters()[0]);
    }
  }

  const tabs = (
    <SectionTabs
      testID="library-tabs"
      accessibilityLabel="库分类"
      items={SECTIONS.map((item) => ({
        value: item.value,
        label: t(item.labelKey),
        testID: `library-tab-${item.value}`,
      }))}
      value={librarySection()}
      onChange={(section) => selectSection(section)}
    />
  );

  const spacing = pageSpacing;
  return (
    <View class="flex-1 flex-col bg-background">
      {isCompact() && librarySubpage() ? null : (
        <View class="border-b border-border bg-card">
          <View
            class="gap-2"
            style={{
              alignSelf: "center",
              width: "100%",
              paddingLeft: spacing().x,
              paddingRight: spacing().x,
              paddingTop: spacing().sectionTop,
              paddingBottom: spacing().sectionBottom,
            }}
          >
            {tabs}
          </View>
        </View>
      )}
      <View class="flex-1">
        {librarySection() === "worldinfo" ? (
          <WorldInfoPage />
        ) : librarySection() === "groups" ? (
          <GroupPage />
        ) : librarySection() === "persona" ? (
          <PersonaPage />
        ) : librarySection() === "prompts" ? (
          <PromptPage embedded />
        ) : librarySection() === "quickreplies" ? (
          <QuickRepliesPage />
        ) : librarySection() === "regex" ? (
          <RegexPage />
        ) : (
          <CharactersPage />
        )}
      </View>
    </View>
  );
}
