import { computed, Text, View } from "nsh";
import {
  characterDetail,
  characters,
  librarySection,
  loadWorldBooks,
  showCharacterDetail,
  type LibrarySection,
} from "../store";
import {
  compact,
  PageHeader,
  SectionTabs,
} from "../components/ui";
import { CharactersPage } from "./CharactersPage";
import { PersonaPage } from "./PersonaPage";
import { WorldInfoPage } from "./WorldInfoPage";
import { PromptPage } from "./PromptPage";
import { QuickRepliesPage } from "./QuickRepliesPage";
import { RegexPage } from "./RegexPage";

const SECTIONS: {
  value: LibrarySection;
  label: string;
  detail: string;
}[] = [
  { value: "characters", label: "角色", detail: "角色卡与开场白" },
  { value: "persona", label: "人设", detail: "你在对话中的名字与身份" },
  { value: "worldinfo", label: "世界书", detail: "世界设定、启用与触发规则" },
  { value: "prompts", label: "提示词预设", detail: "导入、切换与编辑提示词模板" },
  { value: "quickreplies", label: "快捷回复", detail: "常用回复模板" },
  { value: "regex", label: "正则", detail: "消息查找替换规则" },
];

export function LibraryPage() {
  const activeSection = computed(
    () => SECTIONS.find((item) => item.value === librarySection()) ?? SECTIONS[0],
  );

  function selectSection(section: LibrarySection) {
    librarySection.set(section);
    if (section === "worldinfo") {
      void loadWorldBooks();
    }
    if (section === "characters" && !characterDetail() && characters()[0]) {
      void showCharacterDetail(characters()[0]);
    }
  }

  return (
    <View class="flex-1 flex-col bg-background">
      <View class="border-b border-border bg-card">
        <View
          class="gap-3"
          style={{
            alignSelf: "center",
            width: "100%",
            paddingLeft: compact() ? 16 : 32,
            paddingRight: compact() ? 16 : 32,
            paddingTop: compact() ? 12 : 24,
            paddingBottom: compact() ? 8 : 12,
          }}
        >
          {compact() ? null : (
            <PageHeader
              title="库"
              description="管理角色、用户人设、世界书、提示词预设、快捷回复与正则规则。"
            />
          )}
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
          <Text
            class="text-xs text-muted-foreground"
            style={compact() ? { numberOfLines: 1 } : undefined}
          >
            {activeSection().detail}
          </Text>
        </View>
      </View>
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
