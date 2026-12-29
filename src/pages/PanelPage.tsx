import { computed, effect, Scroll, signal, Text, token, View } from "nsh";
import { Button } from "nsh/base";
import { page, panelSection, panelStack, panelSubTab, selectPanelSection, type PanelSection } from "../store";
import { isCompact } from "../adaptation";

import { ActionButton, PageScaffold } from "../components/ui";
import { LibrarySectionFrame } from "../components/LibrarySectionFrame";
import { AppIcon } from "../icons";
import { PANEL_ENTRIES, type PanelEntry } from "../panelEntries";
import { t } from "../i18n";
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
      class={`w-full flex-row items-center gap-3 rounded-xl px-2.5 py-2.5 active:opacity-80 ${
        props.selected ? "bg-muted" : "bg-transparent"
      }`}
    >
      <View
        class={`h-8 w-8 items-center justify-center rounded-lg ${
          props.selected ? "bg-primary/15" : "bg-muted"
        }`}
      >
        <AppIcon
          name={entry.icon}
          size={16}
          color={token(props.selected ? "primary" : "muted-foreground")}
        />
      </View>
      <View class="flex-1 gap-0.5">
        <Text class="text-left text-sm font-medium text-card-foreground">
          {t(entry.labelKey)}
        </Text>
        {!props.hideDetail ? (
          <Text
            class="text-left text-[11px] text-muted-foreground"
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
      class="flex-col border-r border-border bg-card"
      style={{ width: 244 }}
    >
      <Scroll class="flex-1">
        <View class="p-2.5">
          <PanelEntries selected={panelSection()} hideDetail />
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

function TabbedSection(props: { section: string; tabs: SectionTab[] }) {
  const active = signal(props.tabs[0]?.key ?? "");
  const items = props.tabs.map((tab) => ({
    key: tab.key,
    label: tab.label,
    content: tab.render(),
  }));
  let wasActive = false;
  effect(() => {
    const now = page() === "panel" && panelSection() === props.section;
    if (now && (!wasActive || panelSubTab())) {
      active.set(panelSubTab() || props.tabs[0]?.key || "");
    }
    wasActive = now;
  });
  return (
    <View class="flex-1 flex-col">
      <View
        testID={`panel-subtabs-${props.section}`}
        class="flex-row flex-wrap items-center gap-1 border-b border-border bg-card px-2 py-1.5"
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
  );
}

function CharactersSection() {
  return <CharactersPage />;
}

function UserSettingsSection() {
  return (
    <TabbedSection
      section="user-settings"
      tabs={[
        {
          key: "preferences",
          label: t("panel.tab.preferences"),
          render: () => <AppearanceSettingsPage view="user" />,
        },
        {
          key: "data",
          label: t("settings.data.title"),
          render: () => <BackupPage />,
        },
      ]}
    />
  );
}

function ExtensionsSection() {
  return (
    <TabbedSection
      section="extensions"
      tabs={[
        {
          key: "packages",
          label: t("panel.tab.packages"),
          render: () => <ExtensionsSettingsPage />,
        },
        {
          key: "quickreplies",
          label: t("library.quickreplies"),
          render: () => <QuickRepliesPage />,
        },
        {
          key: "regex",
          label: t("library.regex"),
          render: () => <RegexPage />,
        },
        {
          key: "media",
          label: t("settings.media.title"),
          render: () => <MediaSettingsPage />,
        },
      ]}
    />
  );
}

function PanelHome() {
  return (
    <LibrarySectionFrame testID="panel-home" title={t("shell.panel")}>
      <PageScaffold testID="panel-home-list" maxWidth={860}>
        <PanelEntries />
      </PageScaffold>
    </LibrarySectionFrame>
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
  const panelHomeActive = computed(
    () =>
      isCompact() &&
      (panelStack.routes()[panelStack.routes().length - 1] ?? "home") ===
        "home",
  );
  const visibleSection = computed<PanelSection | null>(() =>
    panelHomeActive() ? null : panelSection(),
  );
  const seen = {} as Record<PanelSection, () => boolean>;
  for (const entry of ALL_ENTRIES) {
    seen[entry.section] = visitedSection(entry.section, visibleSection);
  }

  return (
    <View testID="panel-desktop" class="flex-1 flex-row bg-background">
      {isCompact() ? null : <PanelSidebar />}
      {isCompact() ? (
        <View
          testID="panel-home-host"
          class="flex-1 flex-col"
          style={{ display: panelHomeActive() ? "flex" : "none" }}
        >
          <PanelHome />
        </View>
      ) : null}
      <View
        class="flex-1 flex-col"
        style={{ display: panelHomeActive() ? "none" : "flex" }}
      >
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
