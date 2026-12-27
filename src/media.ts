import { signal } from "nsh";
import { Tavern } from "tavern-nsh-native";
import type {
  GeneratedImageResult,
  GeneratedSpeech,
  MediaSettings,
  MediaSettingsPatch,
} from "./types";

function errorText(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return String(error).replace(/^Error:\s*/, "");
}

export const mediaSettings = signal<MediaSettings>({
  image: { base_url: "", model: "", size: "1024x1024", has_key: false },
  tts: {
    base_url: "",
    model: "",
    voice: "alloy",
    format: "mp3",
    has_key: false,
  },
  stt: { base_url: "", model: "", language: "zh", has_key: false },
});
export const mediaLoading = signal(false);
export const mediaError = signal("");
export const mediaNotice = signal("");

export async function loadMediaSettings(): Promise<MediaSettings> {
  try {
    mediaError.set("");
    mediaLoading.set(true);
    const raw = JSON.parse(await Tavern.getMediaSettings()) as MediaSettings;
    mediaSettings.set(raw);
    return raw;
  } catch (error) {
    mediaError.set(`读取媒体设置失败：${errorText(error)}`);
    return mediaSettings();
  } finally {
    mediaLoading.set(false);
  }
}

export async function saveMediaSettings(
  patch: MediaSettingsPatch,
  successMessage = "媒体设置已保存",
): Promise<MediaSettings | null> {
  try {
    mediaError.set("");
    mediaNotice.set("");
    const raw = JSON.parse(
      await Tavern.saveMediaSettings(JSON.stringify(patch)),
    ) as MediaSettings;
    mediaSettings.set(raw);
    if (successMessage) mediaNotice.set(successMessage);
    return raw;
  } catch (error) {
    mediaError.set(`保存媒体设置失败：${errorText(error)}`);
    return null;
  }
}

export async function generateImage(
  prompt: string,
  size = "",
): Promise<GeneratedImageResult> {
  const raw = await Tavern.generateImage(prompt, size);
  return JSON.parse(raw) as GeneratedImageResult;
}

export async function synthesizeSpeech(
  text: string,
  voice = "",
  format = "",
): Promise<GeneratedSpeech> {
  const raw = await Tavern.synthesizeSpeech(text, voice, format);
  return JSON.parse(raw) as GeneratedSpeech;
}

export async function transcribeAudio(
  name: string,
  bytes: Uint8Array,
  language = "",
): Promise<string> {
  const raw = await Tavern.transcribeAudio(name, bytes, language);
  const parsed = JSON.parse(raw) as { text?: string };
  return (parsed.text ?? "").trim();
}

export { errorText as mediaErrorText };
