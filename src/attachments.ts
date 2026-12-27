import { Tavern } from "tavern-nsh-native";
import type { MessageAttachment } from "./types";

export function createAttachmentFromBytes(
  name: string,
  bytes: Uint8Array,
  mime?: string,
): MessageAttachment {
  return JSON.parse(
    Tavern.createAttachmentFromBytes(name, bytes, mime ?? ""),
  ) as MessageAttachment;
}

export function isImageAttachment(attachment: MessageAttachment): boolean {
  try {
    return Tavern.isImageAttachment(JSON.stringify(attachment));
  } catch {
    return false;
  }
}

export function formatAttachmentSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
