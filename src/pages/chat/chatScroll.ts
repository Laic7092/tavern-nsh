import { effect, signal, untracked } from "nsh";
import type { ScrollEvent, ScrollRef } from "nsh";
import {
  currentChat,
  generationAction,
  generationTargetIndex,
  sending,
  streamingText,
} from "../../store";
import { keyboardHeight } from "../../adaptation";

export function createChatScroll() {
  let messageScroll: ScrollRef | null = null;
  let lastScrollOffset = 0;
  let scrollFrame: number | null = null;
  const followOutput = signal(true);
  const showScrollToBottom = signal(false);

  function setMessageScroll(node: ScrollRef | null) {
    messageScroll = node;
  }

  function scheduleScrollToEnd() {
    untracked(() => {
      if (!followOutput() || scrollFrame !== null) return;
      scrollFrame = requestAnimationFrame(() => {
        scrollFrame = null;
        if (followOutput() && messageScroll) {
          messageScroll.scrollToEnd({ animated: false });
        }
      });
    });
  }

  effect(() => {
    currentChat()?.file_name;
    currentChat()?.messages.length;
    streamingText();
    sending();
    generationAction();
    generationTargetIndex();
    scheduleScrollToEnd();
  });

  effect(() => {
    if (keyboardHeight() > 0) scheduleScrollToEnd();
  });

  function handleMessageScroll(event: ScrollEvent) {
    const contentHeight = event.contentSize.height;
    const offset = event.offset.y;
    const distance = contentHeight - offset - event.size.height;
    const scrolledUp = offset < lastScrollOffset - 0.5;
    lastScrollOffset = offset;
    if (scrolledUp) {
      if (followOutput()) followOutput.set(false);
    } else if (distance < 96) {
      if (!followOutput()) followOutput.set(true);
    }
    showScrollToBottom.set(distance > event.size.height * 3);
  }

  function scrollToBottom() {
    followOutput.set(true);
    showScrollToBottom.set(false);
    messageScroll?.scrollToEnd({ animated: true });
  }

  return {
    followOutput,
    showScrollToBottom,
    setMessageScroll,
    handleMessageScroll,
    scrollToBottom,
  };
}
