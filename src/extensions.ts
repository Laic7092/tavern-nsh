import { signal } from "nsh";
import { Tavern } from "tavern-nsh-native";
import type { ExtensionPackage } from "./types";
import { loadPromptPresets, loadWorldBooks } from "./store";
import { loadPreferences } from "./preferences";
import { loadQuickReplySets } from "./quickReplies";
import { loadRegexScripts } from "./regexScripts";

function errorText(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return String(error).replace(/^Error:\s*/, "");
}

export const extensionPackages = signal<ExtensionPackage[]>([]);
export const extensionsLoading = signal(false);
export const extensionsBusy = signal(false);
export const extensionsError = signal("");
export const extensionsNotice = signal("");

function parsePackages(raw: string): ExtensionPackage[] {
  const list = JSON.parse(raw) as ExtensionPackage[];
  extensionPackages.set(Array.isArray(list) ? list : []);
  return extensionPackages();
}

async function refreshAppliedStores() {
  await Promise.all([
    loadPreferences(),
    loadQuickReplySets().catch(() => undefined),
    loadRegexScripts(),
    loadPromptPresets().catch(() => undefined),
    loadWorldBooks().catch(() => undefined),
  ]);
}

export async function loadExtensionPackages(): Promise<ExtensionPackage[]> {
  try {
    extensionsError.set("");
    extensionsLoading.set(true);
    return parsePackages(await Tavern.listExtensionPackages());
  } catch (error) {
    extensionsError.set(`读取扩展包失败：${errorText(error)}`);
    return extensionPackages();
  } finally {
    extensionsLoading.set(false);
  }
}

export async function importExtensionManifest(text: string): Promise<boolean> {
  if (extensionsBusy()) return false;
  let manifestName = "";
  try {
    const parsed = JSON.parse(text) as { name?: unknown };
    if (typeof parsed?.name === "string") manifestName = parsed.name.trim();
  } catch {
    // Native validation reports the exact JSON error.
  }
  try {
    extensionsBusy.set(true);
    extensionsError.set("");
    extensionsNotice.set("");
    parsePackages(await Tavern.importExtensionPackage(text));
    await refreshAppliedStores();
    extensionsNotice.set(
      manifestName ? `已导入扩展包：${manifestName}` : "已导入扩展包",
    );
    return true;
  } catch (error) {
    extensionsError.set(`导入扩展包失败：${errorText(error)}`);
    return false;
  } finally {
    extensionsBusy.set(false);
  }
}

export async function setExtensionEnabled(
  id: string,
  enabled: boolean,
): Promise<boolean> {
  if (extensionsBusy()) return false;
  try {
    extensionsBusy.set(true);
    extensionsError.set("");
    extensionsNotice.set("");
    parsePackages(await Tavern.setExtensionPackageEnabled(id, enabled));
    await refreshAppliedStores();
    extensionsNotice.set(enabled ? "扩展包已启用" : "扩展包已停用");
    return true;
  } catch (error) {
    extensionsError.set(`切换扩展包失败：${errorText(error)}`);
    return false;
  } finally {
    extensionsBusy.set(false);
  }
}

export async function removeExtensionPackage(id: string): Promise<boolean> {
  if (extensionsBusy()) return false;
  try {
    extensionsBusy.set(true);
    extensionsError.set("");
    extensionsNotice.set("");
    parsePackages(await Tavern.removeExtensionPackage(id));
    await refreshAppliedStores();
    extensionsNotice.set("扩展包已移除");
    return true;
  } catch (error) {
    extensionsError.set(`移除扩展包失败：${errorText(error)}`);
    return false;
  } finally {
    extensionsBusy.set(false);
  }
}
