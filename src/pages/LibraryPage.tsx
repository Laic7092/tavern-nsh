import { safeArea, Text, View } from "nsh";
import {
  characterDetail,
  characters,
  librarySection,
  loadWorldBooks,
  showCharacterDetail,
  type LibrarySection,
} from "../store";
import { librarySubpage, searchOpen } from "../uiState";
import { ActionButton, compact, SectionTabs } from "../components/ui";
import { CharactersPage } from "./CharactersPage";
import { PersonaPage } from "./PersonaPage";
import { WorldInfoPage } from "./WorldInfoPage";
import { PromptPage } from "./PromptPage";
import { QuickRepliesPage } from "./QuickRepliesPage";
import { RegexPage } from "./RegexPage";

const SECTIONS: { value: LibrarySection; label: string }[] = [
  { value: "characters", label: "角色" },
  { value: "persona", label: "人设" },
  { value: "worldinfo", label: "世界书" },
  { value: "prompts", label: "提示词预设" },
  { value: "quickreplies", label: "快捷回复" },
  { value: "regex", label: "正则" },
];

export function LibraryPage() {
  function selectSection(section: LibrarySection) {
    librarySection.set(section);
    librarySubpage.set(false);
    if (section === "worldinfo") {
      void loadWorldBooks();
    }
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
        label: item.label,
        testID: `library-tab-${item.value}`,
      }))}
      value={librarySection()}
      onChange={(section) => selectSection(section)}
    />
  );

  return (
    <View class="flex-1 flex-col bg-background">
      {compact() ? (
        librarySubpage() ? null : (
          <View
            class="border-b border-border bg-card"
            style={{ paddingTop: safeArea().top }}
          >
            <View class="h-11 flex-row items-center justify-between px-4">
              <Text class="text-base font-semibold text-card-foreground">
                库
              </Text>
              <ActionButton
                testID="open-search"
                label="🔍"
                tone="ghost"
                accessibilityLabel="搜索全部内容"
                onPress={() => searchOpen.set(true)}
              />
            </View>
            <View
              style={{
                paddingLeft: 16,
                paddingRight: 16,
                paddingBottom: 8,
              }}
            >
              {tabs}
            </View>
          </View>
        )
      ) : (
        <View class="border-b border-border bg-card">
          <View
            class="gap-2"
            style={{
              alignSelf: "center",
              width: "100%",
              paddingLeft: 28,
              paddingRight: 28,
              paddingTop: 14,
              paddingBottom: 10,
            }}
          >
            {tabs}
          </View>
        </View>
      )}
      <View class="flex-1">
        {librarySection() === "worldinfo" ? (
          <WorldInfoPage />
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
