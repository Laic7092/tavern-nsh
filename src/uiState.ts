import { computed, signal } from "nsh";
import { librarySection, type LibrarySection } from "./store";

/** Global overlays that are utilities rather than top-level tabs. */
export const commandPaletteOpen = signal(false);
export const searchOpen = signal(false);
/** Mobile chat page pane: the chat list or one open conversation. */
export const chatMobilePane = signal<"list" | "chat">("list");

const EMPTY_LIBRARY_SUBPAGES: Record<LibrarySection, boolean> = {
  characters: false,
  groups: false,
  persona: false,
  worldinfo: false,
  prompts: false,
  quickreplies: false,
  regex: false,
};

/** Per-section route depth, so hidden keep-alive sections keep their own state. */
const librarySubpages = signal<Record<LibrarySection, boolean>>(
  EMPTY_LIBRARY_SUBPAGES,
);

/** Whether the active compact library section shows a pushed detail/editor. */
export const librarySubpage = computed(
  () => librarySubpages()[librarySection()] ?? false,
);

/** Keep a section's stored subpage state in sync with its navigation stack. */
export function setLibrarySubpage(section: LibrarySection, value: boolean) {
  if (librarySubpages()[section] === value) return;
  librarySubpages.update((current) => ({ ...current, [section]: value }));
}

/** Update a section from the top route kind reported by its NavStack. */
export function syncLibrarySubpage(
  section: LibrarySection,
  topKind?: string,
) {
  setLibrarySubpage(section, !!topKind && topKind !== "list");
}

/** Clear cached route depth when the library tree is unmounted (full reset). */
export function resetLibrarySubpages() {
  librarySubpages.set(EMPTY_LIBRARY_SUBPAGES);
}
