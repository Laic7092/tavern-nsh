import type { JSX } from "nsh";
import { View } from "nsh";
import { createNavStack, NavStack } from "nsh/base";
import { isCompact } from "../adaptation";
import { type HeaderAction } from "../headerActions";
import { showLibraryHome } from "../store";
import { PageFrame } from "./PageFrame";

/**
 * Compact frame for library sections that render a plain page (not a
 * list/detail stack): owns the NavPage host, actions and back to the library home.
 */
export function LibrarySectionFrame(props: {
  testID: string;
  title: string;
  actions?: () => HeaderAction[];
  primaryAction?: () => HeaderAction | undefined;
  children?: JSX.Element;
}) {
  function compactLayout() {
    const stack = createNavStack(["root"]);
    return (
      <NavStack testID={`${props.testID}-nav`} class="flex-1" state={stack}>
        {() => (
          <PageFrame
            testID={`${props.testID}-page`}
            title={props.title}
            actions={props.actions}
            primaryAction={props.primaryAction}
            onBack={showLibraryHome}
            onBackPress={showLibraryHome}
            rootBack
            backTestID="library-back"
          >
            <View class="flex-1 flex-col bg-background">{props.children}</View>
          </PageFrame>
        )}
      </NavStack>
    );
  }

  return <>{isCompact() ? compactLayout() : <>{props.children}</>}</>;
}
