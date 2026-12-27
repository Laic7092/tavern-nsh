import type { JSX } from "nsh";
import { View } from "nsh";
import { createNavStack, NavStack } from "nsh/base";
import { isCompact } from "../adaptation";
import { searchAction, type HeaderAction } from "../headerActions";
import { librarySubpage } from "../uiState";
import { LibraryTabs } from "./LibraryTabs";
import { PageFrame, pageHeaderStyle } from "./PageFrame";

/**
 * Compact frame for library sections that render a plain page (not a
 * list/detail stack): owns the section NavPage, its actions and tabs.
 */
export function LibrarySectionFrame(props: {
  testID: string;
  title: string;
  actions?: () => HeaderAction[];
  primaryAction?: () => HeaderAction | undefined;
  children?: JSX.Element;
}) {
  if (!isCompact()) return <>{props.children}</>;
  const stack = createNavStack(["root"]);
  return (
    <NavStack testID={`${props.testID}-nav`} class="flex-1" state={stack}>
      {() => (
        <PageFrame
          testID={`${props.testID}-page`}
          title={props.title}
          headerStyle={pageHeaderStyle()}
          actions={() => [...(props.actions?.() ?? []), searchAction()]}
          primaryAction={props.primaryAction}
        >
          <View class="flex-1 flex-col bg-background">
            {librarySubpage() ? null : <LibraryTabs />}
            {props.children}
          </View>
        </PageFrame>
      )}
    </NavStack>
  );
}
