import { Sound } from "nsh";
import { preferences } from "./preferences";

function wavTone(frequency: number, durationMs: number, volume = 0.18): Uint8Array {
  const sampleRate = 22050;
  const samples = Math.floor((sampleRate * durationMs) / 1000);
  const bytes = new Uint8Array(44 + samples * 2);
  const view = new DataView(bytes.buffer);
  const writeString = (offset: number, text: string) => {
    for (let index = 0; index < text.length; index += 1) {
      view.setUint8(offset + index, text.charCodeAt(index));
    }
  };
  writeString(0, "RIFF");
  view.setUint32(4, 36 + samples * 2, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, samples * 2, true);
  for (let index = 0; index < samples; index += 1) {
    const progress = index / samples;
    const envelope = Math.min(1, progress * 12) * Math.max(0, 1 - progress);
    const value =
      Math.sin((2 * Math.PI * frequency * index) / sampleRate) *
      volume *
      envelope;
    view.setInt16(44 + index * 2, Math.max(-1, Math.min(1, value)) * 32767, true);
  }
  return bytes;
}

let cached: { kind: string; sound: Sound }[] = [];

async function loadTone(kind: string, frequency: number, durationMs: number) {
  const existing = cached.find((entry) => entry.kind === kind);
  if (existing) return existing.sound;
  const sound = await Sound.load(wavTone(frequency, durationMs));
  cached.push({ kind, sound });
  return sound;
}

export async function playFeedbackSound(kind: "notice" | "done") {
  if (!preferences().sound_effects) return;
  try {
    const sound =
      kind === "done"
        ? await loadTone("done", 660, 140)
        : await loadTone("notice", 520, 90);
    sound.play();
  } catch {
    // Sound is best-effort and unavailable on some platforms.
  }
}

export function disposeSounds() {
  for (const entry of cached) entry.sound.dispose();
  cached = [];
}
