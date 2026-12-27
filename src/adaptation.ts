import { computed, host, keyboardFrame, platform, windowSize } from "nsh";
import type { NavStackState } from "nsh/base";

/**
 * 框架适配规则的唯一入口。
 *
 * 页面只消费这里的语义结果（isCompact / usesSplitView / appSidebar / dialog size 等），
 * 不再自己组合窗口宽度、平台 os、idiom 或测试宿主参数。
 */

const COMPACT_MAX = 760;
const SIDEBAR_WIDE_MIN = 1040;

export const isCompact = computed(() => windowSize().width < COMPACT_MAX);
const isWideSidebar = computed(() => windowSize().width >= SIDEBAR_WIDE_MIN);

function hostParams(): Record<string, unknown> {
  return (host.params as Record<string, unknown> | null) ?? {};
}

/** Test host: keep framework fallbacks instead of real native surfaces. */
function isTestHost(): boolean {
  return hostParams().testHost === true;
}

export const isIOS = platform.os === "ios";
const isAndroid = platform.os === "android";
const isNativeMobile = isIOS || isAndroid;
export const isTerminalIdiom = platform.idiom === "terminal";

/** Native surfaces are only used on real devices, never in the test host. */
export const usesNativeSheet = computed(() => isIOS && !isTestHost());
export const usesNativeMenu = computed(() => isNativeMobile && !isTestHost());
export const usesNativeTabBar = computed(
  () => isCompact() && isNativeMobile && !isTestHost(),
);
/** Compact real iOS pages expose their primary action through the system navigation bar. */
export const usesNativeIOSHeader = computed(
  () => isCompact() && isIOS && !isTestHost(),
);
/** Larger layouts use two-column navigation; tests keep the inline fallback. */
export const usesSplitView = computed(() => !isCompact() && !isTestHost());
export const usesSystemHeader = computed(
  () => usesSplitView() && isNativeMobile,
);

/** Terminal has no native file picker; `pathPicker` overrides the picker in hosts. */
export const usesPathFilePicker = () =>
  isTerminalIdiom || hostParams().pathPicker === true;

/** Software keyboard state shared by the app shell and chat. */
export const keyboardHeight = computed(() => keyboardFrame().height);
export const keyboardOpen = computed(() => keyboardHeight() > 0);

/** Chat input key behavior follows the platform's keyboard model. */
export const chatInputKeyProps = platform.desktop
  ? { submitBehavior: "submit" as const, returnKeyType: "send" as const }
  : { submitBehavior: "newline" as const, returnKeyType: "default" as const };

/** App shell sidebar: hidden on compact, rail on medium, full on expanded. */
export const appSidebar = computed(() => {
  if (isCompact()) return { visible: false, expanded: false, width: 0 };
  if (isWideSidebar()) return { visible: true, expanded: true, width: 232 };
  return { visible: true, expanded: false, width: 80 };
});

/** Shared page frame spacing used by PageScaffold and page-level content. */
export const pageSpacing = computed(() =>
  isCompact()
    ? {
        gapClass: "gap-3",
        x: 16,
        top: 12,
        bottom: 80,
        bottomWithFooter: 24,
        footerX: 16,
        footerTop: 12,
        footerBottom: 12,
        sectionTop: 8,
        sectionBottom: 8,
      }
    : {
        gapClass: "gap-4",
        x: 28,
        top: 20,
        bottom: 80,
        bottomWithFooter: 24,
        footerX: 32,
        footerTop: 12,
        footerBottom: 16,
        sectionTop: 14,
        sectionBottom: 10,
      },
);

/** Dialog width tokens. Compact and native sheets ignore the token and fill. */
export type DialogSize = "sm" | "md" | "lg";

export const DIALOG_WIDTHS: Record<DialogSize, number> = {
  sm: 380,
  md: 540,
  lg: 680,
};

/** Shared list/detail sidebar sizing. */
const LIST_SIDEBAR = { min: 240, medium: 284, expanded: 304, max: 420 };

export function listSidebarLayout() {
  const ideal = isWideSidebar() ? LIST_SIDEBAR.expanded : LIST_SIDEBAR.medium;
  return {
    inlineWidth: isCompact() ? ("100%" as const) : ideal,
    splitWidth: {
      min: LIST_SIDEBAR.min,
      ideal,
      max: LIST_SIDEBAR.max,
    },
  };
}

/**
 * List/detail pages use one navigation rule:
 * - split view: detail stack has the current detail route only;
 * - compact: single stack starts at the list;
 * - inline desktop fallback: detail stack starts at the detail route.
 */
export function initialListDetailRoutes<R>(list: R, detail: R): R[] {
  return isCompact() ? [list] : [detail];
}

export function showListDetailRoute<R extends { kind: string }>(
  stack: NavStackState<R>,
  route: R,
  options?: { primaryKind?: R["kind"] },
): void {
  // The primary detail page replaces the detail stack on larger layouts;
  // deeper pages (edit/book and similar) keep their back relationship.
  if (!isCompact() && (!options?.primaryKind || route.kind === options.primaryKind)) {
    stack.setRoutes([route]);
    return;
  }
  const routes = stack.routes();
  const top = routes[routes.length - 1];
  if (top && top.kind === route.kind) stack.replace(route);
  else stack.push(route);
}
