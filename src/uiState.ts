import { signal } from "nsh";
import { isCompact } from "./adaptation";

/** Global overlays that are utilities rather than top-level tabs. */
export const commandPaletteOpen = signal(false);
export const searchOpen = signal(false);
/** Mobile chat page pane: the chat list or one open conversation. */
export const chatMobilePane = signal<"list" | "chat">("list");
/** Whether the compact library is showing a pushed detail/editor instead of the section list. */
export const librarySubpage = signal(false);

/** Keep the library root tab bar visible only on the section list. */
export function syncLibrarySubpage(topKind?: string) {
  librarySubpage.set(isCompact() && !!topKind && topKind !== "list");
}
