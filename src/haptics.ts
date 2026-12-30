import { platform } from "nsh";
import { Haptics } from "nsh/mobile";

/** Native haptics on mobile only; desktop and web builds stay silent. */
export function selectionHaptic(): void {
  if (platform.desktop) return;
  try {
    Haptics.selection();
  } catch {
    // Best-effort feedback: unsupported hosts ignore it.
  }
}

export function notifyHaptic(kind: "success" | "warning" | "error"): void {
  if (platform.desktop) return;
  try {
    Haptics.notification(kind);
  } catch {
    // Best-effort feedback: unsupported hosts ignore it.
  }
}
