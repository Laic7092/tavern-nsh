import { Tavern } from "tavern-nsh-native";

export interface FileFilterOption {
  name: string;
  extensions: string[];
}

export type FileFormatKind =
  | "chat"
  | "character"
  | "character_avatar"
  | "world_book"
  | "group"
  | "prompt_preset"
  | "backup"
  | "attachment"
  | "character_sprite"
  | "audio"
  | "extension_package";

export function fileFilter(kind: FileFormatKind): FileFilterOption {
  return JSON.parse(Tavern.fileFilter(kind)) as FileFilterOption;
}

export function fileStem(name: string): string {
  return Tavern.fileStem(name);
}

export function fileMatchesExtensions(
  name: string,
  extensions: string[],
): boolean {
  return JSON.parse(
    Tavern.fileMatchesExtensions(name, JSON.stringify(extensions)),
  ) as boolean;
}

export function normalizeFileExtensions(extensions: string[]): string[] {
  return JSON.parse(
    Tavern.normalizeFileExtensions(JSON.stringify(extensions)),
  ) as string[];
}

export function fileIsPng(bytes: Uint8Array): boolean {
  return JSON.parse(Tavern.isPngBytes(bytes)) as boolean;
}
