import type { JSX } from "nsh";
import { View } from "nsh";
import { createNavStack, NavStack } from "nsh/base";
import { isCompact } from "../adaptation";
import { type HeaderAction } from "../headerActions";
import { closeOverlay } from "../store";
import { PageFrame } from "./PageFrame";
import { layout } from "../styles";

/** Shared compact frame for plain settings and library sections. */
export function SectionFrame(props: {
  testID: string;
  title: string;
  navTestID?: string;
  pageTestID?: string;
  headerTestID?: string;
  backTestID?: string;
  hidesBottomBarWhenPushed?: boolean;
  actions?: () => HeaderAction[];
  primaryAction?: () => HeaderAction | undefined;
  children?: JSX.Element;
}) {
  const stack = createNavStack(["root"]);
  return (
    <NavStack
      testID={props.navTestID ?? `${props.testID}-nav`}
      class="flex-1"
      state={stack}
    >
      {() => (
        <PageFrame
          testID={props.pageTestID ?? `${props.testID}-page`}
          title={props.title}
          headerTestID={props.headerTestID}
          actions={props.actions}
          primaryAction={props.primaryAction}
          onBack={isCompact() ? closeOverlay : undefined}
          onBackPress={isCompact() ? closeOverlay : undefined}
          rootBack={isCompact()}
          backTestID={isCompact() ? (props.backTestID ?? "library-back") : undefined}
          hidesBottomBarWhenPushed={props.hidesBottomBarWhenPushed}
        >
          <View class={layout.page}>{props.children}</View>
        </PageFrame>
      )}
    </NavStack>
  );
}
