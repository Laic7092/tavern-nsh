import { signal, type Signal } from "nsh";
import type { ChatMessage } from "./types";

export interface MessageTextRowData {
  readonly kind: "message";
  readonly key: string;
  readonly index: number;
  readonly message: ChatMessage;
  readonly isLast: boolean;
  readonly live: boolean;
  readonly text: string;
  readonly streaming: boolean;
}

export interface MessageReasoningRowData {
  readonly kind: "reasoning";
  readonly key: string;
  readonly index: number;
  readonly message: ChatMessage;
  readonly live: boolean;
  readonly text: string;
  readonly streaming: boolean;
}

export interface MessageToolRowData {
  readonly kind: "tool";
  readonly key: string;
  readonly index: number;
  readonly call: ChatMessage;
  readonly result?: ChatMessage;
  readonly live: boolean;
}

export type MessageRowData =
  | MessageTextRowData
  | MessageReasoningRowData
  | MessageToolRowData;

export interface TextRowHandle extends MessageTextRowData {
  setMessage(message: ChatMessage): void;
  setIsLast(value: boolean): void;
  setLive(value: boolean): void;
  setStreaming(value: boolean): void;
  appendText(delta: string): void;
  setText(text: string): void;
}

export interface ReasoningRowHandle extends MessageReasoningRowData {
  setMessage(message: ChatMessage): void;
  setText(text: string): void;
  appendText(delta: string): void;
  setLive(value: boolean): void;
  setStreaming(value: boolean): void;
}

export interface ToolRowHandle extends MessageToolRowData {
  setCall(call: ChatMessage): void;
  setResult(result: ChatMessage | undefined): void;
  setLive(value: boolean): void;
}

const transcriptRows = signal<MessageRowData[]>([]);
const rowByKey = new Map<string, MessageRowData>();
let transcriptChatKey = "";

function blankEntry(
  entryType: "message" | "reasoning",
  name: string,
): ChatMessage {
  return {
    name,
    is_user: false,
    is_system: false,
    mes: "",
    send_date: "",
    extra: {},
    entry_type: entryType,
    visibility: "visible",
    prompt_visible: entryType === "message",
    display_visible: true,
    display_placement: 0,
    display_depth: 0,
  };
}

function makeTextRow(
  key: string,
  index: number,
  message: ChatMessage,
  options: {
    isLast?: boolean;
    live?: boolean;
    streaming?: boolean;
    text?: string;
  } = {},
): TextRowHandle {
  const messageSignal = signal(message);
  const textSignal = signal(options.text ?? message.mes);
  const lastSignal = signal(options.isLast === true);
  const liveSignal = signal(options.live === true);
  const streamingSignal = signal(options.streaming === true);
  return {
    kind: "message",
    key,
    index,
    get message() {
      return messageSignal();
    },
    get isLast() {
      return lastSignal();
    },
    get live() {
      return liveSignal();
    },
    get text() {
      return textSignal();
    },
    get streaming() {
      return streamingSignal();
    },
    setMessage(next) {
      messageSignal.set(next);
      textSignal.set(next.mes);
    },
    setIsLast(value) {
      lastSignal.set(value);
    },
    setLive(value) {
      liveSignal.set(value);
    },
    setStreaming(value) {
      streamingSignal.set(value);
    },
    appendText(delta) {
      textSignal.set(textSignal() + delta);
    },
    setText(text) {
      textSignal.set(text);
    },
  };
}

function makeReasoningRow(
  key: string,
  index: number,
  message: ChatMessage,
  options: { live?: boolean; streaming?: boolean; text?: string } = {},
): ReasoningRowHandle {
  const messageSignal = signal(message);
  const textSignal = signal(options.text ?? message.mes);
  const liveSignal = signal(options.live === true);
  const streamingSignal = signal(options.streaming === true);
  return {
    kind: "reasoning",
    key,
    index,
    get message() {
      return messageSignal();
    },
    get live() {
      return liveSignal();
    },
    get text() {
      return textSignal();
    },
    get streaming() {
      return streamingSignal();
    },
    setMessage(next) {
      messageSignal.set(next);
      textSignal.set(next.mes);
    },
    setText(text) {
      textSignal.set(text);
    },
    appendText(delta) {
      textSignal.set(textSignal() + delta);
    },
    setLive(value) {
      liveSignal.set(value);
    },
    setStreaming(value) {
      streamingSignal.set(value);
    },
  };
}

function makeToolRow(
  key: string,
  index: number,
  call: ChatMessage,
  result: ChatMessage | undefined,
  live: boolean,
): ToolRowHandle {
  const callSignal = signal(call);
  const resultSignal = signal<ChatMessage | undefined>(result);
  const liveSignal = signal(live);
  return {
    kind: "tool",
    key,
    index,
    get call() {
      return callSignal();
    },
    get result() {
      return resultSignal();
    },
    get live() {
      return liveSignal();
    },
    setCall(next) {
      callSignal.set(next);
    },
    setResult(next) {
      resultSignal.set(next);
    },
    setLive(value) {
      liveSignal.set(value);
    },
  };
}

export function createLiveMessageRow(index: number, name: string): TextRowHandle {
  return makeTextRow(
    `m:${index}`,
    index,
    blankEntry("message", name),
    { live: true, streaming: true, text: "" },
  );
}

export function createLiveReasoningRow(
  index: number,
  name: string,
): ReasoningRowHandle {
  return makeReasoningRow(
    `r:${index}`,
    index,
    blankEntry("reasoning", name),
    { live: true, streaming: true, text: "" },
  );
}

export function createLiveToolRow(
  index: number,
  call: ChatMessage,
): ToolRowHandle {
  const callId = call.tool_call_id ?? `call-${index}`;
  return makeToolRow(`t:${callId}`, index, call, undefined, true);
}

export function createPlaceholderMessageRow(
  index: number,
  name: string,
): TextRowHandle {
  return makeTextRow(
    `m:${index}`,
    index,
    blankEntry("message", name),
    { isLast: true, live: false, streaming: false, text: "" },
  );
}

export function transcriptSignal(): MessageRowData[] {
  return transcriptRows();
}

export function appendLiveTranscriptRow(
  chatKey: string,
  row: MessageRowData,
) {
  if (!chatKey || transcriptChatKey !== chatKey) return;
  if (rowByKey.has(row.key)) return;
  rowByKey.set(row.key, row);
  transcriptRows.set([...transcriptRows(), row]);
}

function sameRowMessage(left: ChatMessage, right: ChatMessage): boolean {
  if (left === right) return true;
  return (
    left.name === right.name &&
    left.is_user === right.is_user &&
    left.is_system === right.is_system &&
    left.mes === right.mes &&
    left.send_date === right.send_date &&
    left.entry_type === right.entry_type &&
    left.tool_call_id === right.tool_call_id &&
    left.tool_name === right.tool_name &&
    left.arguments === right.arguments &&
    left.content === right.content &&
    left.ok === right.ok &&
    left.visibility === right.visibility &&
    left.display_placement === right.display_placement &&
    left.display_depth === right.display_depth &&
    JSON.stringify(left.extra ?? null) === JSON.stringify(right.extra ?? null)
  );
}

interface Descriptor {
  kind: "message" | "reasoning" | "tool";
  key: string;
  index: number;
  live: boolean;
  message?: ChatMessage;
  call?: ChatMessage;
  result?: ChatMessage;
  handle?: MessageRowData;
}

function persistedDescriptors(messages: ChatMessage[]): Descriptor[] {
  const usedResults = new Set<number>();
  const descriptors: Descriptor[] = [];
  for (let offset = 0; offset < messages.length; offset += 1) {
    const entry = messages[offset];
    if (entry.entry_type === "tool_result") continue;
    if (entry.entry_type === "reasoning") {
      descriptors.push({
        kind: "reasoning",
        key: `r:${offset}`,
        index: offset,
        live: false,
        message: entry,
      });
      continue;
    }
    if (entry.entry_type === "tool_call") {
      const callId = entry.tool_call_id ?? `call-${offset}`;
      let result: ChatMessage | undefined;
      for (let next = offset + 1; next < messages.length; next += 1) {
        const candidate = messages[next];
        if (
          !usedResults.has(next) &&
          candidate.entry_type === "tool_result" &&
          candidate.tool_call_id === entry.tool_call_id
        ) {
          result = candidate;
          usedResults.add(next);
          break;
        }
      }
      descriptors.push({
        kind: "tool",
        key: `t:${callId}`,
        index: offset,
        live: false,
        call: entry,
        result,
      });
      continue;
    }
    descriptors.push({
      kind: "message",
      key: `m:${offset}`,
      index: offset,
      live: false,
      message: entry,
    });
  }
  return descriptors;
}

export function syncTranscript(
  chatKey: string,
  messages: ChatMessage[],
  liveRows: MessageRowData[],
) {
  const changedChat = transcriptChatKey !== chatKey;
  if (changedChat) {
    transcriptChatKey = chatKey;
    rowByKey.clear();
  }
  const descriptors = persistedDescriptors(messages);
  for (const live of liveRows) {
    descriptors.push({
      kind: live.kind,
      key: live.key,
      index: live.index,
      live: true,
      handle: live,
    });
  }
  const nextRows: MessageRowData[] = [];
  const nextKeys = new Set<string>();
  const lastIndex = messages.length - 1;
  for (const descriptor of descriptors) {
    nextKeys.add(descriptor.key);
    if (descriptor.live && descriptor.handle) {
      let row = rowByKey.get(descriptor.key);
      if (!row || row.kind !== descriptor.kind) {
        row = descriptor.handle;
        rowByKey.set(descriptor.key, row);
      } else if (row !== descriptor.handle) {
        // Keep the live handle owned by the active run so future deltas update
        // the row that is actually displayed.
        row = descriptor.handle;
        rowByKey.set(descriptor.key, row);
      }
      nextRows.push(row);
      continue;
    }
    const isLast =
      descriptor.kind === "message" &&
      !liveRows.length &&
      descriptor.index === lastIndex;
    let row = rowByKey.get(descriptor.key);
    if (!row || row.kind !== descriptor.kind) {
      if (descriptor.kind === "tool") {
        row = makeToolRow(
          descriptor.key,
          descriptor.index,
          descriptor.call!,
          descriptor.result,
          false,
        );
      } else if (descriptor.kind === "reasoning") {
        row = makeReasoningRow(
          descriptor.key,
          descriptor.index,
          descriptor.message!,
          { live: false, streaming: false },
        );
      } else {
        row = makeTextRow(
          descriptor.key,
          descriptor.index,
          descriptor.message!,
          { isLast, live: false, streaming: false },
        );
      }
      rowByKey.set(descriptor.key, row);
    } else if (descriptor.kind === "tool") {
      const handle = row as ToolRowHandle;
      if (handle.call !== descriptor.call && !sameRowMessage(handle.call, descriptor.call!)) {
        handle.setCall(descriptor.call!);
      }
      if (
        handle.result !== descriptor.result &&
        (!handle.result ||
          !descriptor.result ||
          !sameRowMessage(handle.result, descriptor.result))
      ) {
        handle.setResult(descriptor.result);
      }
      if (handle.live) handle.setLive(false);
    } else {
      const handle = row as TextRowHandle | ReasoningRowHandle;
      if (
        handle.message !== descriptor.message &&
        !sameRowMessage(handle.message, descriptor.message!)
      ) {
        handle.setMessage(descriptor.message!);
      }
      if (handle.live) handle.setLive(false);
      if (handle.streaming) handle.setStreaming(false);
      if (descriptor.kind === "message") {
        const textRow = handle as TextRowHandle;
        if (textRow.isLast !== isLast) textRow.setIsLast(isLast);
      }
    }
    nextRows.push(row);
  }
  for (const key of [...rowByKey.keys()]) {
    if (!nextKeys.has(key)) rowByKey.delete(key);
  }
  const currentRows = transcriptRows();
  const sameOrder =
    currentRows.length === nextRows.length &&
    currentRows.every((row, index) => row === nextRows[index]);
  if (!sameOrder) transcriptRows.set(nextRows);
}
