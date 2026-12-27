import type { GroupSpeakerMode } from "./types";

const SPEAKER_MODE_LABELS: Record<GroupSpeakerMode, string> = {
  natural: "自然触发",
  manual: "手动指定",
  round_robin: "轮流发言",
  random: "自动选择",
};

export function speakerModeLabel(mode: GroupSpeakerMode): string {
  return SPEAKER_MODE_LABELS[mode];
}
