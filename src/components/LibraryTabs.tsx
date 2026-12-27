import { View } from "nsh";
import {
  characterDetail,
  characters,
  librarySection,
  showCharacterDetail,
  type LibrarySection,
} from "../store";
import { pageSpacing } from "../adaptation";
import { librarySubpage } from "../uiState";
import { SectionTabs } from "./ui";
import { t } from "../i18n";

const SECTIONS: { value: LibrarySection; labelKey: string }[] = [
  { value: "characters", labelKey: "library.characters" },
  { value: "groups", labelKey: "library.groups" },
  { value: "persona", labelKey: "library.persona" },
  { value: "worldinfo", labelKey: "library.worldinfo" },
  { value: "prompts", labelKey: "library.prompts" },
  { value: "quickreplies", labelKey: "library.quickreplies" },
  { value: "regex", labelKey: "library.regex" },
];

export function LibraryTabs() {
  const spacing = pageSpacing;
  function selectSection(section: LibrarySection) {
    librarySection.set(section);
    librarySubpage.set(false);
    if (section === "characters" && !characterDetail() && characters()[0]) {
      void showCharacterDetail(characters()[0]);
    }
  }
  return (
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
      </View>
    </View>
  );
}
