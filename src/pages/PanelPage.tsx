import { computed, Scroll, signal, Text, token, View } from "nsh";
import { Button } from "nsh/base";
import { panelSection, selectPanelSection, type PanelSection } from "../store";
import { isCompact } from "../adaptation";

import { ActionButton, IconTile } from "../components/ui";
import { AppIcon } from "../icons";
import { SectionFrame } from "../components/SectionFrame";
import { PANEL_ENTRIES, type PanelEntry } from "../panelEntries";
import { t } from "../i18n";
import { chrome, control, layout, surface, tileColor, type, type TileTone } from "../styles";
import { CharactersPage } from "./CharactersPage";
import { PersonaPage } from "./PersonaPage";
import { WorldInfoPage } from "./WorldInfoPage";
import { PromptPage } from "./PromptPage";
import { QuickRepliesPage } from "./QuickRepliesPage";
import { RegexPage } from "./RegexPage";
import { ModelSettingsPage } from "./SettingsPage";
import { AppearanceSettingsPage, ExtensionsSettingsPage, MediaSettingsPage } from "./EcosystemPages";
import { BackupPage } from "./BackupPage";

const ALL_ENTRIES = PANEL_ENTRIES;

function entryTone(entry: PanelEntry): TileTone {
  switch (entry.icon) {
    case "settings":
      return "gray";
    case "cloud":
      return "blue";
    case "prompt":
      return "purple";
    case "book":
      return "orange";
    case "palette":
      return "green";
    case "puzzle":
      return "red";
    default:
      return "blue";
  }
}

/**
 * A section stays mounted once visited; each condition only reads its own
 * latched boolean so switching sections never remounts the previous one.
 */
function visitedSection(
  section: PanelSection,
  active: () => PanelSection | null,
) {
  return computed<boolean>(
    (previous) => previous === true || active() === section,
  );
}

function PanelEntryButton(props: {
  entry: PanelEntry;
  selected: boolean;
  hideDetail?: boolean;
}) {
  const entry = props.entry;
  return (
    <Button
      testID={`panel-entry-${entry.section}`}
      accessibilityLabel={t(entry.labelKey)}
      accessibilityState={{ selected: props.selected }}
      onPress={() => selectPanelSection(entry.section)}
      class={`${chrome.sidebarRow} ${
        props.selected ? chrome.sidebarRowSelected : ""
      }`}
    >
      <IconTile icon={entry.icon} tone={props.selected ? "blue" : entryTone(entry)} />
      <View class="flex-1 gap-0.5">
        <Text
          class={`text-left ${type.subhead} font-medium ${
            props.selected ? "text-primary" : "text-sidebar-foreground"
          }`}
        >
          {t(entry.labelKey)}
        </Text>
        {!props.hideDetail ? (
          <Text
            class={`text-left ${type.caption1} text-secondary-label`}
            style={{ numberOfLines: 1 }}
          >
            {t(entry.detailKey)}
          </Text>
        ) : null}
      </View>
    </Button>
  );
}

function PanelEntries(props: {
  selected?: PanelSection;
  hideDetail?: boolean;
}) {
  return (
    <View class="gap-1">
      <Each of={PANEL_ENTRIES} key={(entry) => entry.section}>
        {(entry) => (
          <PanelEntryButton
            entry={entry()}
            selected={props.selected === entry().section}
            hideDetail={props.hideDetail}
          />
        )}
      </Each>
    </View>
  );
}

function PanelSidebar() {
  return (
    <View
      testID="panel-sidebar"
      class={`${layout.page} ${surface.sidebar}`}
      style={{ width: 244 }}
    >
      <View class="gap-1 px-4 pb-2 pt-4">
        <Text class={type.title2}>面板</Text>
        <Text class={type.footnote}>角色、提示词与生成设置</Text>
      </View>
      <Scroll class="flex-1">
        <View class="gap-1 px-2.5 pb-4">
          <PanelEntries selected={panelSection()} />
        </View>
      </Scroll>
    </View>
  );
}

interface SectionTab {
  key: string;
  label: string;
  render: () => any;
}

function TabbedSection(props: {
  section: string;
  title: string;
  tabs: SectionTab[];
}) {
  const active = signal(props.tabs[0]?.key ?? "");
  const items = props.tabs.map((tab) => ({
    key: tab.key,
    label: tab.label,
    content: tab.render(),
  }));
  return (
    <SectionFrame
      testID={`panel-tabs-${props.section}`}
      navTestID={`panel-tabs-${props.section}-nav`}
      pageTestID={`panel-tabs-${props.section}-page`}
      title={props.title}
      backTestID="panel-back"
      hidesBottomBarWhenPushed
    >
      <View class={layout.page}>
        <View class={`${surface.chrome} px-4 py-2.5`}>
          <View
            testID={`panel-subtabs-${props.section}`}
            class="flex-row flex-wrap items-center gap-1.5"
          >
            <Each of={items} key={(tab) => tab.key}>
              {(tab) => (
                <ActionButton
                  testID={`panel-tab-${props.section}-${tab().key}`}
                  label={tab().label}
                  tone={active() === tab().key ? "primary" : "ghost"}
                  size="sm"
                  selected={active() === tab().key}
                  onPress={() => active.set(tab().key)}
                />
              )}
            </Each>
          </View>
        </View>
        <View class="flex-1 flex-col">
          <Each of={items} key={(tab) => tab.key}>
            {(tab) => (
              <View
                class="flex-1 flex-col"
                style={{ display: active() === tab().key ? "flex" : "none" }}
              >
                {tab().content}
              </View>
            )}
          </Each>
        </View>
      </View>
    </SectionFrame>
  );
}

function CharactersSection() {
  return <CharactersPage />;
}

function UserSettingsSection() {
  return (
    <TabbedSection
      section="user-settings"
      title={t("panel.userSettings")}
      tabs={[
        {
          key: "preferences",
          label: t("panel.tab.preferences"),
          render: () => <AppearanceSettingsPage view="user" embedded />,
        },
        {
          key: "data",
          label: t("settings.data.title"),
          render: () => <BackupPage embedded />,
        },
      ]}
    />
  );
}

function ExtensionsSection() {
  return (
    <TabbedSection
      section="extensions"
      title={t("panel.extensions")}
      tabs={[
        {
          key: "packages",
          label: t("panel.tab.packages"),
          render: () => <ExtensionsSettingsPage embedded />,
        },
        {
          key: "quickreplies",
          label: t("library.quickreplies"),
          render: () => <QuickRepliesPage embedded />,
        },
        {
          key: "regex",
          label: t("library.regex"),
          render: () => <RegexPage embedded />,
        },
        {
          key: "media",
          label: t("settings.media.title"),
          render: () => <MediaSettingsPage embedded />,
        },
      ]}
    />
  );
}

function sectionContent(section: PanelSection) {
  switch (section) {
    case "ai-config":
      return <ModelSettingsPage view="config" />;
    case "api-connections":
      return <ModelSettingsPage view="api" />;
    case "ai-format":
      return <PromptPage embedded />;
    case "worldinfo":
      return <WorldInfoPage />;
    case "user-settings":
      return <UserSettingsSection />;
    case "backgrounds":
      return <AppearanceSettingsPage view="background" />;
    case "extensions":
      return <ExtensionsSection />;
    case "persona":
      return <PersonaPage />;
    case "characters":
      return <CharactersSection />;
  }
}

export function PanelPage() {
  const seen = {} as Record<PanelSection, () => boolean>;
  for (const entry of ALL_ENTRIES) {
    seen[entry.section] = visitedSection(entry.section, panelSection);
  }

  return (
    <View testID="panel-desktop" class="flex-1 flex-row bg-background">
      {isCompact() ? null : <PanelSidebar />}
      <View class="flex-1 flex-col">
        <Each of={ALL_ENTRIES} key={(entry) => entry.section}>
          {(entry) => {
            const active = () => panelSection() === entry().section;
            return (
              <View
                testID={`panel-section-${entry().section}`}
                class="flex-1 flex-col"
                style={{
                  flex: 1,
                  flexDirection: "column",
                  display: active() ? "flex" : "none",
                }}
              >
                {seen[entry().section]()
                  ? sectionContent(entry().section)
                  : null}
              </View>
            );
          }}
        </Each>
      </View>
    </View>
  );
}
