import { effect, signal } from "nsh";

export type ToastTone = "info" | "error";

export interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
  testID?: string;
}

export const toasts = signal<ToastItem[]>([]);

let nextToastId = 1;

export function dismissToast(id: number) {
  toasts.update((list) => list.filter((toast) => toast.id !== id));
}

export function dismissToastByTestID(testID: string) {
  toasts.update((list) => list.filter((toast) => toast.testID !== testID));
}

export function notify(
  message: string,
  options: { tone?: ToastTone; testID?: string; timeout?: number } = {},
) {
  const text = message.trim();
  if (!text) return;
  const id = nextToastId++;
  const toast: ToastItem = {
    id,
    message: text,
    tone: options.tone ?? "info",
    testID: options.testID,
  };
  toasts.update((list) => [...list.slice(-2), toast]);
  const timeout = options.timeout ?? (toast.tone === "error" ? 6000 : 4000);
  setTimeout(() => dismissToast(id), timeout);
}

/** Bridges an existing page notice/error signal into the global toast layer. */
export function toastSignal(
  read: () => string,
  clear: () => void,
  options: {
    tone?: ToastTone;
    testID?: string;
    timeout?: number;
    /** Only bridge while this returns true (e.g. the owning tab is visible). */
    when?: () => boolean;
  } = {},
) {
  const { when, ...toastOptions } = options;
  effect(() => {
    const message = read();
    if (!message) return;
    if (when && !when()) return;
    setTimeout(() => {
      if (read() !== message) return;
      if (when && !when()) return;
      notify(message, toastOptions);
      clear();
    }, 0);
  });
}
