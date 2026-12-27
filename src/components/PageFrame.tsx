import type { HeaderItem, JSX } from "nsh";
import { token } from "nsh";
import type { HeaderStyle } from "nsh/base";
import { NavPage } from "nsh/base";
import { HeaderToolbar, headerItems, type HeaderAction } from "../headerActions";
import { usesNativeIOSHeader } from "../adaptation";
import { ActionButton, DesktopNavHeader } from "./ui";

/** Shared native/desktop page header palette. */
export function pageHeaderStyle(): HeaderStyle {
  return {
    backgroundColor: token("card"),
    color: token("card-foreground"),
    tintColor: token("primary"),
  };
}

/**
 * A page-owned navigation frame. Pages pass declarative actions; the frame
 * decides where compact (native iOS header / toolbar fallback) renders them.
 */
export function PageFrame(props: {
  testID?: string;
  title?: string;
  headerStyle?: HeaderStyle;
  hidesBottomBarWhenPushed?: boolean;
  popOnBack?: boolean;
  onBackPress?: () => void;
  onDismiss?: () => void;
  header?: JSX.Element;
  /** Desktop/web in-page header back button. */
  onBack?: () => void;
  backTestID?: string;
  headerTestID?: string;
  /** Toolbar actions on compact hosts (not the primary action). */
  actions?: () => HeaderAction[];
  /** Primary action shown in the native iOS header when available. */
  primaryAction?: () => HeaderAction | undefined;
  children?: JSX.Element;
}) {
  function rightItems(): HeaderItem[] {
    const primary = props.primaryAction?.();
    return headerItems([
      ...(props.actions?.() ?? []),
      ...(primary ? [primary] : []),
    ]);
  }
  const header = props.header ?? (
    <DesktopNavHeader
      title={props.title ?? ""}
      onBack={props.onBack}
      backTestID={props.backTestID}
      testID={props.headerTestID}
      actions={
        props.actions ? (
          <HeaderToolbar actions={() => props.actions?.() ?? []} />
        ) : undefined
      }
    />
  );
  return (
    <NavPage
      testID={props.testID}
      title={props.title}
      header={header}
      headerRight={
        usesNativeIOSHeader() || !props.actions
          ? undefined
          : <HeaderToolbar actions={() => props.actions?.() ?? []} />
      }
      headerStyle={props.headerStyle}
      hidesBottomBarWhenPushed={props.hidesBottomBarWhenPushed}
      popOnBack={props.popOnBack}
      onBackPress={props.onBackPress}
      onDismiss={props.onDismiss}
      ios={
        usesNativeIOSHeader()
          ? { headerRightItems: rightItems() }
          : undefined
      }
    >
      {props.children}
    </NavPage>
  );
}

/** Renders a page action locally, unless it moved to the native iOS header. */
export function PageActionButton(props: {
  action: () => HeaderAction;
  tone?: "primary" | "secondary" | "muted" | "destructive" | "outline" | "ghost";
  size?: "sm" | "md" | "lg";
  hideOnNativeHeader?: boolean;
  class?: string;
}) {
  return props.hideOnNativeHeader && usesNativeIOSHeader() ? null : (
    <ActionButton
      testID={props.action().testID}
      label={props.action().label}
      accessibilityLabel={props.action().label}
      tone={props.tone ?? "primary"}
      size={props.size}
      disabled={props.action().disabled}
      onPress={props.action().onPress}
      class={props.class}
    />
  );
}
