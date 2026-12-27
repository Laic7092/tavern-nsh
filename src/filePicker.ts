import { Picker, signal } from "nsh";
import { Tavern } from "tavern-nsh-native";
import { usesPathFilePicker } from "./adaptation";
import { normalizeFileExtensions, type FileFilterOption } from "./fileFormats";

export type { FileFilterOption } from "./fileFormats";

export type ImportSourceKind = "device" | "path" | "url";

export interface ImportRequest {
  title: string;
  filters: FileFilterOption[];
  /** Restrict the available sources; defaults to the platform's full set. */
  sources?: ImportSourceKind[];
}

export interface PickedLocalFile {
  name: string;
  bytes: Uint8Array;
}

export interface ImportPrompt {
  title: string;
  filters: FileFilterOption[];
  extensions: string[];
  sources: ImportSourceKind[];
}

export interface LocalDirectoryEntry {
  name: string;
  path: string;
  is_dir: boolean;
  size: number;
}

export const importPrompt = signal<ImportPrompt | null>(null);
export const importSource = signal<ImportSourceKind>("path");
export const importDeviceError = signal("");
export const importDeviceBusy = signal(false);

export const filePathValue = signal("");
export const filePathError = signal("");
export const filePathBusy = signal(false);

export const remoteUrlValue = signal("");
export const remoteUrlError = signal("");
export const remoteUrlBusy = signal(false);

export const fileBrowserPath = signal("");
export const fileBrowserParent = signal("");
export const fileBrowserHome = signal("");
export const fileBrowserEntries = signal<LocalDirectoryEntry[]>([]);
export const fileBrowserLoading = signal(false);
export const fileBrowserTruncated = signal(false);

let pendingPrompt: ((file: PickedLocalFile | null) => void) | null = null;
let browserRequest = 0;
let lastDirectory = "";

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return String(error).replace(/^Error:\s*/, "");
}

function normalizePath(raw: string): string {
  let value = raw.trim();
  if (
    value.length >= 2 &&
    ((value.startsWith('"') && value.trim().endsWith('"')) ||
      (value.startsWith("'") && value.trim().endsWith("'")))
  ) {
    value = value.slice(1, -1).trim();
  }
  return value;
}

function fileNameOf(path: string): string {
  const trimmed = path.replace(/[\\/]+$/, "");
  const index = Math.max(trimmed.lastIndexOf("/"), trimmed.lastIndexOf("\\"));
  return index >= 0 ? trimmed.slice(index + 1) : trimmed;
}

function platformImportSources(): ImportSourceKind[] {
  return usesPathFilePicker() ? ["path", "url"] : ["device", "url"];
}

function resolveImportSources(requested?: ImportSourceKind[]): ImportSourceKind[] {
  const available = platformImportSources();
  if (!requested) return available;
  return available.filter((source) => requested.includes(source));
}

async function pickFromDevice(
  filters: FileFilterOption[],
): Promise<PickedLocalFile | null> {
  const picked = await Picker.pickFiles({
    multiple: false,
    limit: 1,
    filters,
  });
  if (picked.length === 0) return null;
  const item = picked[0];
  if (item.status !== "read" || !item.file) {
    throw new Error("文件太大，无法读取");
  }
  return { name: item.name, bytes: await item.file.bytes() };
}

function resetPromptState() {
  importDeviceError.set("");
  importDeviceBusy.set(false);
  filePathValue.set("");
  filePathError.set("");
  filePathBusy.set(false);
  remoteUrlValue.set("");
  remoteUrlError.set("");
  remoteUrlBusy.set(false);
  fileBrowserPath.set("");
  fileBrowserParent.set("");
  fileBrowserHome.set("");
  fileBrowserEntries.set([]);
  fileBrowserLoading.set(false);
  fileBrowserTruncated.set(false);
}

function openImportPrompt(
  request: ImportRequest,
  sources: ImportSourceKind[],
  initialSource: ImportSourceKind,
): Promise<PickedLocalFile | null> {
  if (pendingPrompt) {
    const previous = pendingPrompt;
    pendingPrompt = null;
    previous(null);
  }
  const extensions = normalizeFileExtensions(
    request.filters.flatMap((filter) => filter.extensions),
  );
  return new Promise((resolve) => {
    pendingPrompt = resolve;
    resetPromptState();
    importPrompt.set({
      title: request.title,
      filters: request.filters,
      extensions,
      sources,
    });
    selectImportSource(initialSource);
  });
}

/**
 * Unified import entry: uses the native picker when available, otherwise (or
 * after canceling it) opens the import dialog with the remaining sources.
 */
export async function pickImport(
  request: ImportRequest,
): Promise<PickedLocalFile | null> {
  const sources = resolveImportSources(request.sources);
  if (sources.length === 0) return null;
  if (sources[0] === "device") {
    const picked = await pickFromDevice(request.filters);
    if (picked) return picked;
    const fallback = sources.find((source) => source !== "device");
    if (!fallback) return null;
    return openImportPrompt(request, sources, fallback);
  }
  return openImportPrompt(request, sources, sources[0]);
}

export function selectImportSource(source: ImportSourceKind) {
  const prompt = importPrompt();
  if (!prompt || !prompt.sources.includes(source)) return;
  importSource.set(source);
  if (source === "path") void startBrowsing();
}

export async function chooseDeviceFile() {
  const prompt = importPrompt();
  if (
    !prompt ||
    importDeviceBusy() ||
    filePathBusy() ||
    remoteUrlBusy()
  ) {
    return;
  }
  importDeviceBusy.set(true);
  importDeviceError.set("");
  try {
    const picked = await pickFromDevice(prompt.filters);
    if (picked) finishImportPrompt(picked);
  } catch (error) {
    importDeviceError.set(`选择文件失败：${errorMessage(error)}`);
  } finally {
    if (importPrompt() !== null) importDeviceBusy.set(false);
  }
}

async function startBrowsing() {
  if (lastDirectory) {
    const loaded = await loadLocalDirectory(lastDirectory);
    if (loaded || importPrompt() === null) return;
  }
  if (importPrompt() !== null) {
    await loadLocalDirectory("");
  }
}

export async function loadLocalDirectory(path: string): Promise<boolean> {
  const request = ++browserRequest;
  fileBrowserLoading.set(true);
  filePathError.set("");
  try {
    const raw = JSON.parse(await Tavern.listLocalDirectory(path)) as {
      path: string;
      parent: string;
      home: string;
      entries: LocalDirectoryEntry[];
      truncated: boolean;
    };
    if (request !== browserRequest) return false;
    const directory = raw.path ?? "";
    fileBrowserPath.set(directory);
    fileBrowserParent.set(raw.parent ?? "");
    fileBrowserHome.set(raw.home ?? "");
    fileBrowserEntries.set(raw.entries ?? []);
    fileBrowserTruncated.set(raw.truncated === true);
    lastDirectory = directory;
    return true;
  } catch (error) {
    if (request !== browserRequest) return false;
    filePathError.set(`无法打开目录：${errorMessage(error)}`);
    return false;
  } finally {
    if (request === browserRequest) fileBrowserLoading.set(false);
  }
}

function finishImportPrompt(file: PickedLocalFile | null) {
  const resolve = pendingPrompt;
  pendingPrompt = null;
  browserRequest++;
  importPrompt.set(null);
  resetPromptState();
  resolve?.(file);
}

export function cancelImportPrompt() {
  if (filePathBusy() || remoteUrlBusy() || importDeviceBusy()) return;
  finishImportPrompt(null);
}

export async function confirmRemoteUrl(urlInput?: string) {
  const prompt = importPrompt();
  if (!prompt || remoteUrlBusy() || filePathBusy()) return;
  const url = normalizePath(urlInput ?? remoteUrlValue());
  if (!url) {
    remoteUrlError.set("请输入网络链接");
    return;
  }
  if (!/^https?:\/\//i.test(url)) {
    remoteUrlError.set("链接必须以 http:// 或 https:// 开头");
    return;
  }
  remoteUrlBusy.set(true);
  remoteUrlError.set("");
  try {
    const raw = JSON.parse(await Tavern.fetchRemoteFile(url)) as {
      name?: string;
      base64?: string;
    };
    if (!raw.base64) {
      throw new Error("链接返回了空文件");
    }
    const bytes = decodeBase64(raw.base64);
    const name = (raw.name ?? "").trim() || fileNameOf(url);
    finishImportPrompt({ name, bytes });
  } catch (error) {
    remoteUrlError.set(`下载失败：${errorMessage(error)}`);
  } finally {
    if (importPrompt() !== null) {
      remoteUrlBusy.set(false);
    }
  }
}

function decodeBase64(raw: string): Uint8Array {
  const binary = atob(raw);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

export function chooseLocalFile(path: string) {
  filePathValue.set(path);
  void confirmFilePathPrompt(path);
}

export async function confirmFilePathPrompt(pathInput?: string) {
  const prompt = importPrompt();
  if (!prompt || filePathBusy()) return;
  const path = normalizePath(pathInput ?? filePathValue());
  if (!path) {
    filePathError.set("请输入文件路径");
    return;
  }
  filePathBusy.set(true);
  filePathError.set("");
  try {
    const info = JSON.parse(await Tavern.localPathInfo(path)) as {
      path: string;
      is_dir: boolean;
    };
    if (info.is_dir) {
      filePathValue.set("");
      await loadLocalDirectory(info.path || path);
      return;
    }
    const bytes = await Tavern.readLocalFile(path);
    finishImportPrompt({ name: fileNameOf(path), bytes });
  } catch (error) {
    filePathError.set(`读取文件失败：${errorMessage(error)}`);
  } finally {
    filePathBusy.set(false);
  }
}
