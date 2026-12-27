import type { MessageAttachment } from "./types";

let attachmentSeq = 0;

const MIME_BY_EXTENSION: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  bmp: "image/bmp",
  txt: "text/plain",
  md: "text/markdown",
  json: "application/json",
  pdf: "application/pdf",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  ogg: "audio/ogg",
  webm: "audio/webm",
};

export function mimeForName(name: string): string {
  const index = name.lastIndexOf(".");
  if (index < 0) return "application/octet-stream";
  const ext = name.slice(index + 1).trim().toLowerCase();
  return MIME_BY_EXTENSION[ext] ?? "application/octet-stream";
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    const slice = bytes.subarray(index, index + chunk);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function bytesToDataUrl(bytes: Uint8Array, mime: string): string {
  return `data:${mime};base64,${bytesToBase64(bytes)}`;
}

export function createAttachmentFromBytes(
  name: string,
  bytes: Uint8Array,
  mime?: string,
): MessageAttachment {
  const resolvedMime = (mime ?? mimeForName(name)).trim() || "application/octet-stream";
  attachmentSeq += 1;
  return {
    id: `att-${Date.now()}-${attachmentSeq}`,
    name: name.trim() || `附件 ${attachmentSeq}`,
    mime: resolvedMime,
    size: bytes.length,
    data_url: bytesToDataUrl(bytes, resolvedMime),
    source: "local",
  };
}

export function isImageAttachment(attachment: MessageAttachment): boolean {
  return (
    attachment.mime.startsWith("image/") ||
    (attachment.data_url ?? "").startsWith("data:image/")
  );
}

export function formatAttachmentSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
