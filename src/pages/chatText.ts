import { fileStem } from "../fileFormats";
import type { PromptPreviewDetail } from "../types";

const ROLE_LABELS: Record<string, string> = {
  system: "系统",
  user: "用户",
  assistant: "角色",
  tool: "工具",
};

export function roleLabel(role: string): string {
  return ROLE_LABELS[role] ?? role;
}

/** Hide auto-generated chat names behind a short date/time label; legacy millis names still parse. */
export function chatDisplayName(fileName: string): string {
  const stem = fileStem(fileName);
  const auto = /^default_.+? - (\d{4})-(\d{2})-(\d{2})@(\d{2})h(\d{2})m(\d{2})s$/.exec(stem);
  if (auto) return `${auto[2]}-${auto[3]} ${auto[4]}:${auto[5]}`;
  const millis = /^(?:default_.+?|.+?) - (\d{13})(?: \((\d+)\))?$/.exec(stem);
  if (millis) {
    const date = new Date(Number(millis[1]));
    const pad = (value: number) => String(value).padStart(2, "0");
    const label = `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
    return millis[2] ? `${label} (${millis[2]})` : label;
  }
  const plain = /^default_.+?((?: \(\d+\))?)$/.exec(stem);
  if (plain) return plain[1] ? `默认会话${plain[1]}` : "默认会话";
  return stem;
}

export function promptPreviewText(detail: PromptPreviewDetail | null): string {
  if (!detail) return "";
  const preset = detail.preset_name ? `预设 ${detail.preset_name}` : "默认分层";
  const hash = detail.prefix_hash ? detail.prefix_hash.slice(0, 12) : "无";
  return `${preset} · 稳定前缀 ${detail.prefix_len} 条 · hash ${hash}`;
}
