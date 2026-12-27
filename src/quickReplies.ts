import { signal } from "nsh";
import { Tavern } from "tavern-nsh-native";
import { messageOf, openChatPane, showPage } from "./store";
import { executeQuickReply } from "./slashCommands";

export interface QuickReplyItem {
  id: string;
  label: string;
  message: string;
  enabled: boolean;
}

export interface QuickReplySet {
  name: string;
  file_name: string;
  items: QuickReplyItem[];
}

export const quickReplySets = signal<QuickReplySet[]>([]);
export const selectedQuickReplySet = signal("");
export const quickRepliesLoading = signal(false);
export const quickRepliesSaving = signal(false);
export const quickRepliesError = signal("");
export const quickRepliesNotice = signal("");

function applyList(raw: string, preferred?: string) {
  const list = JSON.parse(raw) as QuickReplySet[];
  quickReplySets.set(list);
  const wanted = preferred ?? selectedQuickReplySet();
  const target =
    list.find((set) => set.name === wanted) ?? list[0] ?? null;
  selectedQuickReplySet.set(target ? target.name : "");
  return list;
}

export async function loadQuickReplySets(selectName?: string) {
  try {
    quickRepliesError.set("");
    quickRepliesLoading.set(true);
    const raw = await Tavern.listQuickReplySets();
    applyList(raw, selectName);
  } catch (error) {
    quickRepliesError.set(`读取快捷回复失败：${messageOf(error)}`);
  } finally {
    quickRepliesLoading.set(false);
  }
}

export async function saveQuickReplySet(
  name: string,
  items: QuickReplyItem[],
): Promise<boolean> {
  const setName = name.trim();
  if (!setName) {
    quickRepliesError.set("快捷回复集名称不能为空");
    return false;
  }
  if (quickRepliesSaving()) return false;
  try {
    quickRepliesSaving.set(true);
    quickRepliesError.set("");
    quickRepliesNotice.set("");
    const payload = {
      name: setName,
      items: items.map((item) => ({
        label: item.label,
        message: item.message,
        enabled: item.enabled,
      })),
    };
    const raw = await Tavern.saveQuickReplySet(JSON.stringify(payload));
    applyList(raw, setName);
    quickRepliesNotice.set(`快捷回复集已保存：${setName}`);
    return true;
  } catch (error) {
    quickRepliesError.set(`保存快捷回复失败：${messageOf(error)}`);
    return false;
  } finally {
    quickRepliesSaving.set(false);
  }
}

export async function deleteQuickReplySet(name: string) {
  try {
    quickRepliesError.set("");
    quickRepliesNotice.set("");
    const raw = await Tavern.deleteQuickReplySet(name);
    applyList(raw);
    quickRepliesNotice.set(`已删除快捷回复集：${name}`);
  } catch (error) {
    quickRepliesError.set(`删除快捷回复失败：${messageOf(error)}`);
  }
}

export function useQuickReply(message: string) {
  openChatPane();
  showPage("chat");
  void executeQuickReply(message);
}

export async function nextQuickReplyItemId(
  items: QuickReplyItem[],
): Promise<string> {
  return Tavern.nextQuickReplyItemId(JSON.stringify(items));
}
