import type { JSX } from "nsh";
import { SectionFrame } from "./SectionFrame";
import { type HeaderAction } from "../headerActions";

export function LibrarySectionFrame(props: {
  testID: string;
  title: string;
  actions?: () => HeaderAction[];
  primaryAction?: () => HeaderAction | undefined;
  children?: JSX.Element;
}) {
  return (
    <SectionFrame
      testID={props.testID}
      title={props.title}
      actions={props.actions}
      primaryAction={props.primaryAction}
      backTestID="library-back"
    >
      {props.children}
    </SectionFrame>
  );
}
