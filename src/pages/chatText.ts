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

/** Hide auto-generated chat names behind a short date/time label. */
export function chatDisplayName(fileName: string): string {
  const stem = fileStem(fileName);
  const auto = /^default_.+? - (\d{4})-(\d{2})-(\d{2})@(\d{2})h(\d{2})m(\d{2})s$/.exec(stem);
  if (auto) return `${auto[2]}-${auto[3]} ${auto[4]}:${auto[5]}`;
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


/** Split inline reasoning blocks out of streaming/message text. */
export function parseReasoningBlocks(text: string): {
  reasoning: string;
  content: string;
} {
  const reasoning: string[] = [];
  const content: string[] = [];
  let rest = text;
  while (true) {
    const open = /<(think|thinking|reasoning|thought)>/i.exec(rest);
    if (!open) {
      content.push(rest);
      break;
    }
    content.push(rest.slice(0, open.index));
    const afterOpen = rest.slice(open.index + open[0].length);
    const close = /<\/(think|thinking|reasoning|thought)>/i.exec(afterOpen);
    if (close) {
      reasoning.push(afterOpen.slice(0, close.index).trim());
      rest = afterOpen.slice(close.index + close[0].length);
    } else {
      reasoning.push(afterOpen.trim());
      break;
    }
  }
  return {
    reasoning: reasoning.filter(Boolean).join("\n\n"),
    content: content.join("").trim(),
  };
}

/** Relative timestamp for HIG-style session metadata (milliseconds). */
export function relativeTime(millis?: number | null): string {
  if (!millis || millis <= 0) return "";
  const diff = Math.max(0, Date.now() - millis);
  if (diff < 60_000) return "刚刚";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
  if (diff < 7 * 86_400_000) return `${Math.floor(diff / 86_400_000)} 天前`;
  const date = new Date(millis);
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}
