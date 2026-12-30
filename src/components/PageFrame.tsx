import { Text, View } from "nsh";
import type { HeaderItem, JSX } from "nsh";
import { NavPage } from "nsh/base";
import { HeaderToolbar, headerItems, type HeaderAction } from "../headerActions";
import { usesNativeIOSHeader } from "../adaptation";
import { ActionButton } from "./ui";
import { surface, type } from "../styles";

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
        props.rootBack && props.onBack ? (
          <ActionButton
            testID={props.backTestID}
            label="返回"
            icon="chevronLeft"
            accessibilityLabel="返回"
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
      popOnBack={props.popOnBack}
      onBackPress={props.onBackPress}
      onDismiss={props.onDismiss}
      ios={
        usesNativeIOSHeader() && !hasAvatarAction()
          ? { headerRightItems: rightItems() }
          : undefined
      }
    >
      {props.children}
    </NavPage>
  );
}
