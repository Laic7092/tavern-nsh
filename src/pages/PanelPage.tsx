import { computed, List, signal, Text, token, View } from "nsh";
import { Button, Tab, Tabs } from "nsh/base";
import { panelSection, selectPanelSection, type PanelSection } from "../store";
import { isCompact } from "../adaptation";
import { selectionHaptic } from "../haptics";

import { IconTile } from "../components/ui";
import { AppIcon } from "../icons";
import { SectionFrame } from "../components/SectionFrame";
import type { HeaderActionProvider } from "../headerActions";
import { PANEL_ENTRIES, type PanelEntry } from "../panelEntries";
import { t } from "../i18n";
import { chrome, control, layout, surface, tileColor, type, type TileTone, continuous } from "../styles";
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

function PanelEntryButton(props: {
  entry: PanelEntry;
  selected: boolean;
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
      <Text
        class={`flex-1 text-left ${type.subhead} font-medium ${
          props.selected ? "text-primary" : "text-sidebar-foreground"
        }`}
      >
        {t(entry.labelKey)}
      </Text>
    </Button>
  );
}

function PanelSidebar() {
  return (
    <View
      testID="panel-sidebar"
      class={`${surface.sidebar} h-full`}
      style={{ width: 192, flexGrow: 0, flexShrink: 0, alignSelf: "stretch" as const }}
    >
      <View class="px-4 pb-2 pt-4">
        <Text class={type.title2}>面板</Text>
      </View>
      <List
        testID="panel-sidebar-list"
        class="flex-1"
        each={PANEL_ENTRIES}
        keyExtractor={(entry) => entry.section}
        contentClass="gap-1 px-(--space-2) pb-4"
      >
        {(entry) => (
          <PanelEntryButton
            entry={entry()}
            selected={panelSection() === entry().section}
          />
        )}
      </List>
    </View>
  );
}

type RegisterHeader = (provider: HeaderActionProvider) => void;

interface SectionTab {
  key: string;
  label: string;
  render: (register: RegisterHeader) => any;
}

function TabbedSection(props: {
  section: string;
  title: string;
  tabs: SectionTab[];
}) {
  const active = signal(props.tabs[0]?.key ?? "");
  const providers = new Map<string, HeaderActionProvider>();
  const items = props.tabs.map((tab) => ({
    key: tab.key,
    label: tab.label,
    content: tab.render((provider) => {
      providers.set(tab.key, provider);
    }),
  }));
  const activeProvider = () => providers.get(active());
  return (
    <SectionFrame
      testID={`panel-tabs-${props.section}`}
      navTestID={`panel-tabs-${props.section}-nav`}
      pageTestID={`panel-tabs-${props.section}-page`}
      title={props.title}
      backTestID="panel-back"
      hidesBottomBarWhenPushed
      actions={() => activeProvider()?.actions?.() ?? []}
      primaryAction={() => activeProvider()?.primaryAction?.()}
    >
      <View class={layout.page}>
        <View testID={`panel-subtabs-${props.section}`} class={`${surface.chrome} px-4 py-(--space-2)`}>
          <Tabs
            orientation="horizontal"
            accessibilityLabel={props.title}
            class="flex-row flex-wrap items-center gap-(--space-1) rounded-control bg-fill-tertiary p-(--space-1)"
            indicatorClass="inset-y-1 rounded-segment bg-card shadow-card"
            style={continuous}
            indicatorStyle={continuous}
          >
            <Each of={items} key={(tab) => tab.key}>
              {(tab) => (
                <Tab
                  testID={`panel-tab-${props.section}-${tab().key}`}
                  selected={active() === tab().key}
                  onPress={() => {
                    selectionHaptic();
                    active.set(tab().key);
                  }}
                  class="min-h-8 flex-row items-center justify-center rounded-segment px-3 py-1.5 active:opacity-75"
                  hitSlop={6}
                  style={continuous}
                >
                  <Text
                    class={`${type.footnote} font-medium ${
                      active() === tab().key
                        ? "text-foreground"
                        : "text-secondary-label"
                    }`}
                  >
                    {tab().label}
                  </Text>
                </Tab>
              )}
            </Each>
          </Tabs>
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
          render: (register) => (
            <BackupPage embedded registerHeader={register} />
          ),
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
          render: (register) => (
            <ExtensionsSettingsPage embedded registerHeader={register} />
          ),
        },
        {
          key: "quickreplies",
          label: t("library.quickreplies"),
          render: (register) => (
            <QuickRepliesPage embedded registerHeader={register} />
          ),
        },
        {
          key: "regex",
          label: t("library.regex"),
          render: (register) => (
            <RegexPage embedded registerHeader={register} />
          ),
        },
        {
          key: "media",
          label: t("settings.media.title"),
          render: (register) => (
            <MediaSettingsPage embedded registerHeader={register} />
          ),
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
