import { host, Picker, platform, signal } from "nsh";
import { Tavern } from "tavern-nsh-native";

export interface FileFilterOption {
  name: string;
  extensions: string[];
}

export interface PickFileOptions {
  title: string;
  filters: FileFilterOption[];
}

export interface PickedLocalFile {
  name: string;
  bytes: Uint8Array;
}

export interface FilePathPrompt {
  title: string;
  extensions: string[];
}

export interface LocalDirectoryEntry {
  name: string;
  path: string;
  is_dir: boolean;
  size: number;
}

export const filePathPrompt = signal<FilePathPrompt | null>(null);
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

/** The terminal target has no native file picker, so browse or type a path instead. */
export function usesPathFilePicker(): boolean {
  if (platform.idiom === "terminal") return true;
  const params = host.params as Record<string, unknown>;
  return params?.pathPicker === true;
}

export async function pickFile(
  options: PickFileOptions,
): Promise<PickedLocalFile | null> {
  if (usesPathFilePicker()) {
    return promptFilePath(options);
  }
  const picked = await Picker.pickFiles({
    multiple: false,
    limit: 1,
    filters: options.filters,
  });
  if (picked.length === 0) return null;
  const item = picked[0];
  if (item.status !== "read" || !item.file) {
    throw new Error("文件太大，无法读取");
  }
  return { name: item.name, bytes: await item.file.bytes() };
}

/** Opens the in-app picker so the user can import from a network link. */
export async function pickRemoteFile(
  options: PickFileOptions,
): Promise<PickedLocalFile | null> {
  return promptFilePath(options);
}

function decodeBase64(raw: string): Uint8Array {
  const binary = atob(raw);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function promptFilePath(options: PickFileOptions): Promise<PickedLocalFile | null> {
  if (pendingPrompt) {
    const previous = pendingPrompt;
    pendingPrompt = null;
    previous(null);
  }
  const extensions = Array.from(
    new Set(
      options.filters.flatMap((filter) =>
        filter.extensions.map((extension) =>
          extension.replace(/^\./, "").toLowerCase(),
        ),
      ),
    ),
  );
  return new Promise((resolve) => {
    pendingPrompt = resolve;
    filePathValue.set("");
    filePathError.set("");
    filePathBusy.set(false);
    remoteUrlValue.set("");
    remoteUrlError.set("");
    remoteUrlBusy.set(false);
    fileBrowserPath.set("");
    fileBrowserParent.set("");
    fileBrowserEntries.set([]);
    fileBrowserLoading.set(false);
    fileBrowserTruncated.set(false);
    filePathPrompt.set({ title: options.title, extensions });
    void startBrowsing();
  });
}

async function startBrowsing() {
  if (lastDirectory) {
    const loaded = await loadLocalDirectory(lastDirectory);
    if (loaded || filePathPrompt() === null) return;
  }
  if (filePathPrompt() !== null) {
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

function finishFilePathPrompt(file: PickedLocalFile | null) {
  const resolve = pendingPrompt;
  pendingPrompt = null;
  browserRequest++;
  filePathPrompt.set(null);
  filePathValue.set("");
  filePathError.set("");
  filePathBusy.set(false);
  remoteUrlValue.set("");
  remoteUrlError.set("");
  remoteUrlBusy.set(false);
  fileBrowserPath.set("");
  fileBrowserParent.set("");
  fileBrowserEntries.set([]);
  fileBrowserLoading.set(false);
  fileBrowserTruncated.set(false);
  resolve?.(file);
}

export function cancelFilePathPrompt() {
  if (filePathBusy() || remoteUrlBusy()) return;
  finishFilePathPrompt(null);
}

export async function confirmRemoteUrl(urlInput?: string) {
  const prompt = filePathPrompt();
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
    finishFilePathPrompt({ name, bytes });
  } catch (error) {
    remoteUrlError.set(`下载失败：${errorMessage(error)}`);
  } finally {
    if (filePathPrompt() !== null) {
      remoteUrlBusy.set(false);
    }
  }
}

export function chooseLocalFile(path: string) {
  filePathValue.set(path);
  void confirmFilePathPrompt(path);
}

export async function confirmFilePathPrompt(pathInput?: string) {
  const prompt = filePathPrompt();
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
    finishFilePathPrompt({ name: fileNameOf(path), bytes });
  } catch (error) {
    filePathError.set(`读取文件失败：${errorMessage(error)}`);
  } finally {
    filePathBusy.set(false);
  }
}
