import type { JSX } from "nsh";
import { createNavStack, NavStack } from "nsh/base";
import { PageFrame } from "../components/PageFrame";
import { isCompact } from "../adaptation";
import { panelBack } from "../store";
import { type HeaderAction } from "../headerActions";
import { t } from "../i18n";

export function settingsTitle(section: string): string {
  if (section === "ai-config") return t("panel.aiConfig");
  if (section === "api-connections") return t("panel.apiConnections");
  if (section === "ai-format") return t("panel.aiFormat");
  if (section === "user-settings") return t("panel.userSettings");
  if (section === "backgrounds") return t("panel.backgrounds");
  if (section === "extensions") return t("panel.extensions");
  if (section === "media") return t("settings.media.title");
  if (section === "data") return t("settings.data.title");
  return t("settings.model.title");
}

/** Page-owned frame for a settings section inside the unified panel. */
export function SettingsFrame(props: {
  route: string;
  primaryAction?: () => HeaderAction | undefined;
  children?: JSX.Element;
}) {
  const stack = createNavStack(["root"]);
  return (
    <NavStack testID={`settings-${props.route}-nav`} class="flex-1" state={stack}>
      {() => (
        <PageFrame
          testID={`settings-page-${props.route}`}
          title={settingsTitle(props.route)}
          headerTestID="settings-header"
          onBack={isCompact() ? panelBack : undefined}
          onBackPress={isCompact() ? panelBack : undefined}
          backTestID="panel-back"
          rootBack={isCompact()}
          hidesBottomBarWhenPushed={isCompact()}
          primaryAction={props.primaryAction}
        >
          {props.children}
        </PageFrame>
      )}
    </NavStack>
  );
}
