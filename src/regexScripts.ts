import { signal } from "nsh";
import { Tavern } from "tavern-nsh-native";

export type RegexTarget = "user" | "ai" | "both";

export interface RegexScript {
  id: string;
  name: string;
  find: string;
  replace: string;
  flags: string;
  target: RegexTarget;
  enabled: boolean;
}

export const regexScripts = signal<RegexScript[]>([]);
export const regexScriptsLoading = signal(false);
export const regexError = signal("");
export const regexNotice = signal("");

function errorText(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return String(error).replace(/^Error:\s*/, "");
}

function applyList(raw: string) {
  const list = JSON.parse(raw) as RegexScript[];
  regexScripts.set(list);
  return list;
}

export async function nextRegexScriptId(
  scripts: RegexScript[],
): Promise<string> {
  return Tavern.nextRegexScriptId(JSON.stringify(scripts));
}

export async function loadRegexScripts() {
  try {
    regexError.set("");
    regexScriptsLoading.set(true);
    const raw = await Tavern.listRegexScripts();
    applyList(raw);
  } catch (error) {
    regexError.set(`读取正则脚本失败：${errorText(error)}`);
  } finally {
    regexScriptsLoading.set(false);
  }
}

export async function saveRegexScript(script: RegexScript): Promise<boolean> {
  try {
    regexError.set("");
    regexNotice.set("");
    const raw = await Tavern.saveRegexScript(JSON.stringify(script));
    applyList(raw);
    regexNotice.set(`已保存正则脚本：${script.name}`);
    return true;
  } catch (error) {
    regexError.set(`保存正则脚本失败：${errorText(error)}`);
    return false;
  }
}

export async function deleteRegexScript(id: string): Promise<boolean> {
  try {
    regexError.set("");
    regexNotice.set("");
    const raw = await Tavern.deleteRegexScript(id);
    applyList(raw);
    regexNotice.set("正则脚本已删除");
    return true;
  } catch (error) {
    regexError.set(`删除正则脚本失败：${errorText(error)}`);
    return false;
  }
}

export async function previewRegexScript(
  script: RegexScript,
  text: string,
): Promise<string> {
  return Tavern.previewRegexScript(JSON.stringify(script), text);
}
