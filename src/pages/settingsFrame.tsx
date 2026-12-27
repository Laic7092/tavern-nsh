import type { JSX } from "nsh";
import { DesktopNavHeader } from "../components/ui";
import { PageFrame, pageHeaderStyle } from "../components/PageFrame";
import { isCompact } from "../adaptation";
import { settingsSection, settingsStack, type SettingsSection } from "../store";
import { searchAction, type HeaderAction } from "../headerActions";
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
      header={
        isCompact() ? undefined : (
          <DesktopNavHeader
            title={title}
            onBack={
              isHome
                ? undefined
                : () => {
                    settingsSection.set("home");
                    settingsStack.pop();
                  }
            }
            backTestID="settings-back"
            testID="settings-header"
          />
        )
      }
      headerStyle={pageHeaderStyle()}
      hidesBottomBarWhenPushed={isCompact() && !isHome}
      actions={() => [searchAction()]}
      primaryAction={props.primaryAction}
    >
      {props.children}
    </PageFrame>
  );
}
