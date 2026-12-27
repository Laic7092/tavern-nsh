import type { JSX } from "nsh";
import { PageFrame } from "../components/PageFrame";
import { isCompact } from "../adaptation";
import {
  closeOverlay,
  contextualSettings,
  settingsStack,
  type SettingsSection,
} from "../store";
import { type HeaderAction } from "../headerActions";
import { t } from "../i18n";

export function settingsTitle(section: SettingsSection): string {
  if (section === "home") return t("settings.home.title");
  if (section === "model") return t("settings.model.title");
  if (section === "appearance") return t("settings.appearance.title");
  if (section === "media") return t("settings.media.title");
  if (section === "extensions") return t("settings.extensions.title");
  return t("settings.data.title");
}

export function SettingsFrame(props: {
  route: SettingsSection;
  primaryAction?: () => HeaderAction | undefined;
  children?: JSX.Element;
}) {
  const title = settingsTitle(props.route);
  const isHome = props.route === "home";
  return (
    <PageFrame
      testID={isHome ? "settings-page" : `settings-page-${props.route}`}
      title={title}
      headerTestID="settings-header"
      onBack={
        isCompact()
          ? contextualSettings() !== null || isHome
            ? closeOverlay
            : () => settingsStack.pop()
          : undefined
      }
      backTestID={isHome ? "settings-close" : "settings-back"}
      rootBack={isCompact() && (isHome || contextualSettings() !== null)}
      hidesBottomBarWhenPushed={isCompact() && !isHome}
      primaryAction={props.primaryAction}
    >
      {props.children}
    </PageFrame>
  );
}
