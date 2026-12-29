import { effect, signal, untracked } from "nsh";
import type { ListRef, ScrollEvent, ScrollRef } from "nsh";
import {
  currentChat,
  generationAction,
  generationTargetIndex,
  sending,
  streamingText,
} from "../../store";
import { keyboardHeight } from "../../adaptation";

const AT_BOTTOM_EPSILON = 1;
const SCROLL_AWAY_THRESHOLD = 120;

export function createChatScroll() {
  let messageScroll: ScrollRef | ListRef | null = null;
  let lastScrollOffset = 0;
  let scrollFrame: number | null = null;
  let leftBottom = false;
  const followOutput = signal(true);
  const showScrollToBottom = signal(false);

  function setMessageScroll(node: ScrollRef | ListRef | null) {
    messageScroll = node;
  }

  function scheduleScrollToEnd() {
    untracked(() => {
      if (!followOutput() || scrollFrame !== null) return;
      scrollFrame = requestAnimationFrame(() => {
        scrollFrame = null;
        if (followOutput() && messageScroll) {
          leftBottom = false;
          showScrollToBottom.set(false);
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
    const scrolledUp =
      offset > 0 && offset < lastScrollOffset - 0.5;
    lastScrollOffset = offset;

    if (distance <= AT_BOTTOM_EPSILON) {
      if (!followOutput()) followOutput.set(true);
      if (leftBottom) {
        leftBottom = false;
        showScrollToBottom.set(false);
      }
      return;
    }

    // 一旦用户上滑就离开自动跟随，不再在“接近底部”时吸附回底。
    if (scrolledUp) {
      if (followOutput()) followOutput.set(false);
      if (distance > SCROLL_AWAY_THRESHOLD) {
        leftBottom = true;
        showScrollToBottom.set(true);
      }
    }
  }

  function scrollToBottom() {
    followOutput.set(true);
    leftBottom = false;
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
