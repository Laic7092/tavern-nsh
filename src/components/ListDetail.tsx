import type { JSX } from "nsh";
import { View } from "nsh";
import type { HeaderStyle, NavStackState } from "nsh/base";
import { NavPage, NavStack, SplitView } from "nsh/base";
import {
  isCompact,
  listSidebarLayout,
  usesSplitView,
  usesSystemHeader,
} from "../adaptation";

/**
 * Full list/detail layout: split view on larger hosts, a navigation stack on
 * compact hosts, and an inline two-column fallback for the test host.
 */
export function ListDetailLayout<R, C = R>(props: {
  testID: string;
  sidebarTitle: string;
  sidebarStack: NavStackState<any>;
  stack: NavStackState<R>;
  compactStack?: NavStackState<C>;
  headerStyle?: HeaderStyle;
  /** List pane content without its outer frame. */
  list: JSX.Element;
  isListRoute: (route: R) => boolean;
  /** Detail content used by the split/inline columns and compact stack. */
  detail: (route: R | C) => JSX.Element;
  detailPage: (route: R, content: JSX.Element) => JSX.Element;
  compactPage: (route: C, content: JSX.Element, isList: boolean) => JSX.Element;
  compactIsList?: (route: C) => boolean;
  onCompactChange?: (routes: readonly C[]) => void;
  /** Custom split sidebar page; defaults to a plain titled page. */
  sidebarPage?: (content: JSX.Element) => JSX.Element;
  /** Custom inline layout; receives the framed list pane. */
  inline?: (parts: { list: JSX.Element }) => JSX.Element;
}) {
  const sidebar = listSidebarLayout();

  function frameList(mode: "compact" | "split" | "inline") {
    const listClass =
      mode === "compact"
        ? "flex-1 flex-col bg-card"
        : mode === "split"
          ? "flex-1 flex-col border-r border-border bg-card"
          : "flex-col border-r border-border bg-card";
    return (
      <View
        class={listClass}
        style={mode === "inline" ? { width: sidebar.inlineWidth } : undefined}
      >
        {props.list}
      </View>
    );
  }

  if (usesSplitView()) {
    const sidebarPage =
      props.sidebarPage ??
      ((content: JSX.Element) => (
        <NavPage
          testID={`${props.testID}-sidebar-page`}
          title={props.sidebarTitle}
          headerVisible={usesSystemHeader()}
          headerStyle={props.headerStyle}
        >
          {content}
        </NavPage>
      ));
    return (
      <SplitView
        testID={`${props.testID}-split`}
        class="flex-1"
        sidebarWidth={sidebar.splitWidth}
        sidebar={
          <NavStack
            testID={`${props.testID}-sidebar-stack`}
            class="flex-1"
            state={props.sidebarStack}
          >
            {() => sidebarPage(frameList("split"))}
          </NavStack>
        }
        detail={
          <NavStack
            testID={`${props.testID}-detail-stack`}
            class="flex-1"
            state={props.stack}
          >
            {(route) => props.detailPage(route, props.detail(route))}
          </NavStack>
        }
      />
    );
  }

  if (isCompact()) {
    const compactStack =
      props.compactStack ?? (props.stack as unknown as NavStackState<C>);
    return (
      <NavStack
        testID={`${props.testID}-nav`}
        class="flex-1"
        state={compactStack}
        onChange={(event) => props.onCompactChange?.(event.routes)}
      >
        {(route) => {
          const isList = props.compactIsList
            ? props.compactIsList(route)
            : props.isListRoute(route as unknown as R);
          const content = isList
            ? frameList("compact")
            : props.detail(route);
          return props.compactPage(route, content, isList);
        }}
      </NavStack>
    );
  }

  const framedList = frameList("inline");
  if (props.inline) return props.inline({ list: framedList });

  return (
    <View class="flex-1 flex-row">
      {framedList}
      <View class="flex-1 bg-background">
        <NavStack
          testID={`${props.testID}-detail-stack`}
          class="flex-1"
          state={props.stack}
        >
          {(route) => props.detailPage(route, props.detail(route))}
        </NavStack>
      </View>
    </View>
  );
}
