import type { JSX } from "nsh";
import { View } from "nsh";
import { SectionFrame } from "../components/SectionFrame";
import { PANEL_ENTRIES } from "../panelEntries";
import { type HeaderAction } from "../headerActions";
import { t } from "../i18n";

const EXTRA_TITLES: Record<string, string> = {
  media: "settings.media.title",
  data: "settings.data.title",
};

export function settingsTitle(section: string): string {
  const entry = PANEL_ENTRIES.find((item) => item.section === section);
  if (entry) return t(entry.labelKey);
  const extra = EXTRA_TITLES[section];
  if (extra) return t(extra);
  return t("settings.model.title");
}

export function SettingsFrame(props: {
  route: string;
  embedded?: boolean;
  actions?: () => HeaderAction[];
  primaryAction?: () => HeaderAction | undefined;
  children?: JSX.Element;
}) {
  if (props.embedded) {
    return <View class="flex-1 flex-col bg-background">{props.children}</View>;
  }
  return (
    <SectionFrame
      testID={`settings-${props.route}`}
      navTestID={`settings-${props.route}-nav`}
      pageTestID={`settings-page-${props.route}`}
      headerTestID="settings-header"
      backTestID="panel-back"
      title={settingsTitle(props.route)}
      hidesBottomBarWhenPushed
      actions={props.actions}
      primaryAction={props.primaryAction}
    >
      {props.children}
    </SectionFrame>
  );
}
