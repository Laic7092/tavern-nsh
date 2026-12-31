import type { JSX } from "nsh";
import { computed, effect, View } from "nsh";
import type { NavStackState } from "nsh/base";
import { createNavStack, NavPage, NavStack, SplitView } from "nsh/base";
import {
  isCompact,
  listSidebarLayout,
  nativeHeaderStyle,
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
  /** Let the detail surface reclaim the sidebar width on larger layouts. */
  sidebarHidden?: () => boolean;
  /** Native split-view sidebar visibility changes (e.g. system sidebar toggle). */
  onSidebarVisibilityChange?: (visible: boolean) => void;
}) {
  const sidebarStack = createNavStack(["list"]);
  const sidebarVisible = computed(() => !(props.sidebarHidden?.() ?? false));
  let previousCompact: boolean | null = null;
  effect(() => {
    const compact = isCompact();
    const routes = props.stack.routes();
    if (compact && props.compactRoot) {
      const hasList = routes.some(props.isListRoute);
      const changedLayout = previousCompact === false;
      if (!hasList || (changedLayout && routes[0] !== props.compactRoot)) {
        const detailRoutes = routes.filter((route) => !props.isListRoute(route));
        props.stack.setRoutes([props.compactRoot, ...detailRoutes]);
      }
    } else if (!compact && props.desktopRoot) {
      const detailRoutes = routes.filter((route) => !props.isListRoute(route));
      const next = detailRoutes.length > 0 ? detailRoutes : [props.desktopRoot];
      if (
        next.length !== routes.length ||
        next.some((route, index) => route !== routes[index])
      ) {
        props.stack.setRoutes(next);
      }
    }
    previousCompact = compact;
  });

  function frameList(mode: "compact" | "split" | "inline") {
    const listClass =
      mode === "compact"
        ? "flex-1 flex-col bg-background"
        : mode === "split"
          ? "flex-1 flex-col border-r-[0.5px] border-separator bg-sidebar"
          : "flex-col border-r-[0.5px] border-separator bg-sidebar";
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
          headerStyle={nativeHeaderStyle()}
        >
          {content}
        </NavPage>
      ));
    return (
      <SplitView
        testID={`${props.testID}-split`}
        class="flex-1"
        columnVisibility={sidebarVisible() ? "all" : "detailOnly"}
        onColumnVisibilityChange={(event) => {
          props.onSidebarVisibilityChange?.(
            event.columnVisibility !== "detailOnly",
          );
        }}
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
    return (
      <View class="flex-1 flex-row">
        <If when={sidebarVisible()}>
          {() =>
            props.inline ? (
              props.inline({ list: frameList("inline") })
            ) : (
              <>
                {frameList("inline")}
                <View class="flex-1 bg-background">
                  <NavStack
                    testID={`${props.testID}-detail-stack`}
                    class="flex-1"
                    state={props.stack}
                  >
                    {(route) => props.detailPage(route, props.detail(route))}
                  </NavStack>
                </View>
              </>
            )
          }
        </If>
        <If when={!sidebarVisible()}>
          {() => (
            <View class="flex-1 bg-background">
              <NavStack
                testID={`${props.testID}-detail-stack`}
                class="flex-1"
                state={props.stack}
              >
                {(route) => props.detailPage(route, props.detail(route))}
              </NavStack>
            </View>
          )}
        </If>
      </View>
    );
  }

  return (
    <>
      <If when={usesSplitView()}>{() => splitLayout()}</If>
      <If when={!usesSplitView() && isCompact()}>
        {() => compactLayout()}
      </If>
      <If when={!usesSplitView() && !isCompact()}>
        {() => inlineLayout()}
      </If>
    </>
  );
}
