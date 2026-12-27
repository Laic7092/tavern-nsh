import type { JSX } from "nsh";
import { effect, View } from "nsh";
import type { NavStackState } from "nsh/base";
import { createNavStack, NavPage, NavStack, SplitView } from "nsh/base";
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
export function ListDetailLayout<R>(props: {
  testID: string;
  sidebarTitle: string;
  stack: NavStackState<R>;
  /** Root list route used when a desktop stack becomes a compact stack. */
  compactRoot?: R;
  /** Primary detail route shown when a compact list becomes a desktop stack. */
  desktopRoot?: R;
  /** List pane content without its outer frame. */
  list: JSX.Element;
  isListRoute: (route: R) => boolean;
  /** Detail content used by the split/inline columns and compact stack. */
  detail: (route: R) => JSX.Element;
  detailPage: (route: R, content: JSX.Element) => JSX.Element;
  compactPage: (route: R, content: JSX.Element, isList: boolean) => JSX.Element;
  /** Custom split sidebar page; defaults to a plain titled page. */
  sidebarPage?: (content: JSX.Element) => JSX.Element;
  /** Custom inline layout; receives the framed list pane. */
  inline?: (parts: { list: JSX.Element }) => JSX.Element;
}) {
  const sidebarStack = createNavStack(["list"]);
  let previousCompact = isCompact();
  effect(() => {
    const compact = isCompact();
    if (compact && !previousCompact && props.compactRoot) {
      const routes = props.stack.routes();
      if (!routes.some(props.isListRoute)) {
        props.stack.setRoutes([props.compactRoot, ...routes]);
      }
    } else if (!compact && previousCompact && props.desktopRoot) {
      const routes = props.stack.routes();
      const detailRoutes = routes.filter((route) => !props.isListRoute(route));
      props.stack.setRoutes(
        detailRoutes.length > 0 ? detailRoutes : [props.desktopRoot],
      );
    }
    previousCompact = compact;
  });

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
        style={
          mode === "inline"
            ? { width: listSidebarLayout().inlineWidth }
            : undefined
        }
      >
        {props.list}
      </View>
    );
  }

  function splitLayout() {
    const sidebar = listSidebarLayout();
    const sidebarPage =
      props.sidebarPage ??
      ((content: JSX.Element) => (
        <NavPage
          testID={`${props.testID}-sidebar-page`}
          title={props.sidebarTitle}
          headerVisible={usesSystemHeader()}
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
            state={sidebarStack}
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

  function compactLayout() {
    return (
      <NavStack
        testID={`${props.testID}-nav`}
        class="flex-1"
        state={props.stack}
      >
        {(route) => {
          const isList = props.isListRoute(route);
          const content = isList ? frameList("compact") : props.detail(route);
          return props.compactPage(route, content, isList);
        }}
      </NavStack>
    );
  }

  function inlineLayout() {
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

  return (
    <>
      {usesSplitView()
        ? splitLayout()
        : isCompact()
          ? compactLayout()
          : inlineLayout()}
    </>
  );
}
