import { signal } from "nsh";

/** Global overlays that are utilities rather than top-level tabs. */
export const commandPaletteOpen = signal(false);
export const searchOpen = signal(false);
/** Mobile chat page pane: the chat list or one open conversation. */
export const chatMobilePane = signal<"list" | "chat">("list");
/** Whether the compact library is showing a pushed detail/editor instead of the section list. */
export const librarySubpage = signal(false);
