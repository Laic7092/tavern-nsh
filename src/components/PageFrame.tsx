import { Text, View } from "nsh";
import type { HeaderItem, JSX } from "nsh";
import { NavPage } from "nsh/base";
import { HeaderToolbar, headerItems, type HeaderAction } from "../headerActions";
import { usesNativeIOSHeader } from "../adaptation";
import { ActionButton } from "./ui";
import { surface, type } from "../styles";
import { t } from "../i18n";

function DesktopNavHeader(props: {
  title: string;
  onBack?: () => void;
  backTestID?: string;
  backLabel?: string;
  leading?: JSX.Element;
  actions?: () => HeaderAction[];
  testID?: string;
}) {
  return (
    <View
      testID={props.testID}
      class={`min-h-14 flex-row items-center gap-3 px-5 py-2.5 ${surface.chrome}`}
    >
      {props.onBack ? (
        <ActionButton
          testID={props.backTestID}
          label={props.backLabel ?? "返回"}
          icon="chevronLeft"
          tone="ghost"
          onPress={props.onBack}
        />
      ) : null}
      {props.leading ?? null}
      <Text
        class={`flex-1 ${type.title3} text-foreground`}
        style={{ numberOfLines: 1 }}
      >
        {props.title}
      </Text>
      {props.actions ? (
        <HeaderToolbar actions={props.actions} />
      ) : null}
    </View>
  );
}

/**
 * A page-owned navigation frame. Pages pass declarative actions; the frame
 * decides where compact (native iOS header / toolbar fallback) renders them.
 */
export function PageFrame(props: {
  testID?: string;
  title?: string;
  hidesBottomBarWhenPushed?: boolean;
  /** iOS large title: the page title collapses into the system header while scrolling. */
  headerLargeTitle?: boolean;
  /** iOS zoom transition matched to a `sharedElement` / `sharedBounds` key. */
  zoomTransition?: string;
  popOnBack?: boolean;
  onBackPress?: () => void;
  onDismiss?: () => void;
  header?: JSX.Element;
  /** Desktop/web in-page header back button. */
  onBack?: () => void;
  /** Root page pushed above a page it does not share a stack with: show a leading back control on native headers too. */
  rootBack?: boolean;
  backTestID?: string;
  headerTestID?: string;
  /** Toolbar actions on compact hosts (not the primary action). */
  actions?: () => HeaderAction[];
  /** Primary action shown in the native iOS header or desktop toolbar. */
  primaryAction?: () => HeaderAction | undefined;
  children?: JSX.Element;
}) {
  function allActions(): HeaderAction[] {
    const primary = props.primaryAction?.();
    return [...(props.actions?.() ?? []), ...(primary ? [primary] : [])];
  }
  function hasAvatarAction(): boolean {
    return allActions().some((action) => !!action.avatar);
  }
  function rightItems(): HeaderItem[] {
    return headerItems(allActions());
  }
  const header = props.header ?? (
    <DesktopNavHeader
      title={props.title ?? ""}
      onBack={props.onBack}
      backTestID={props.backTestID}
      testID={props.headerTestID}
      actions={allActions}
    />
  );
  return (
    <NavPage
      testID={props.testID}
      title={props.title}
      header={header}
      headerLeft={
        props.rootBack && props.onBack && !usesNativeIOSHeader() ? (
          <ActionButton
            testID={props.backTestID}
            label={t("shell.back")}
            icon="chevronLeft"
            accessibilityLabel={t("shell.back")}
            tone="ghost"
            onPress={props.onBack}
          />
        ) : undefined
      }
      headerBackVisible={!props.rootBack}
      headerRight={
        (usesNativeIOSHeader() && !hasAvatarAction()) ||
        allActions().length === 0
          ? undefined
          : <HeaderToolbar actions={allActions} />
      }
      hidesBottomBarWhenPushed={props.hidesBottomBarWhenPushed}
      headerLargeTitle={props.headerLargeTitle}
      headerShadowVisible={false}
      popOnBack={props.popOnBack}
      onBackPress={props.onBackPress}
      onDismiss={props.onDismiss}
      ios={(() => {
        if (!usesNativeIOSHeader()) return undefined;
        const entries: {
          headerRightItems?: HeaderItem[];
          headerLeftItems?: HeaderItem[];
          zoomTransition?: string;
        } = {};
        if (!hasAvatarAction()) entries.headerRightItems = rightItems();
        // The UIKit back button is always preferred when the native stack has
        // one. For root pages pushed above another stack we expose a real
        // UIKit leading bar item instead of drawing our own return button.
        if (props.rootBack && props.onBack) {
          entries.headerLeftItems = [
            {
              key: "root-back",
              symbol: "chevron.left",
              label: t("shell.back"),
              onPress: props.onBack,
            },
          ];
        }
        if (props.zoomTransition) entries.zoomTransition = props.zoomTransition;
        return Object.keys(entries).length > 0 ? entries : undefined;
      })()}
    >
      {props.children}
    </NavPage>
  );
}
