import { AudioPlayer, effect, signal } from "nsh";
import {
  addMessageAttachment,
  chatError,
  currentChat,
  draft,
  messageOf,
  notice,
  selected,
} from "../../store";
import { generateImage, synthesizeSpeech, transcribeAudio } from "../../media";
import { pickImport } from "../../filePicker";
import { fileFilter } from "../../fileFormats";
import { toastSignal } from "../../toast";
import { t } from "../../i18n";
import type { ChatMessage } from "../../types";

export function createChatMedia() {
  const imageDialogOpen = signal(false);
  const imagePrompt = signal("");
  const imageTargetIndex = signal(-1);
  const imageBusy = signal(false);
  const imageError = signal("");
  const ttsBusy = signal(false);
  const transcribing = signal(false);
  let audioPlayer: AudioPlayer | null = null;

  toastSignal(() => imageError(), () => imageError.set(""), {
    tone: "error",
    testID: "image-gen-error",
  });

  effect(() => {
    return () => {
      audioPlayer?.dispose();
      audioPlayer = null;
    };
  });

  function openImageDialog(message: ChatMessage, index: number) {
    imageTargetIndex.set(index);
    imagePrompt.set(message.mes.trim().slice(0, 600));
    imageError.set("");
    imageDialogOpen.set(true);
  }

  async function confirmGenerateImage() {
    if (imageBusy()) return;
    const character = selected();
    const chat = currentChat();
    const target = imageTargetIndex();
    if (!character || !chat || target < 0) return;
    const prompt = imagePrompt().trim();
    if (!prompt) {
      imageError.set("请输入生图提示词");
      return;
    }
    try {
      imageBusy.set(true);
      imageError.set("");
      const result = await generateImage(prompt);
      await addMessageAttachment(
        character,
        chat.file_name,
        target,
        result.attachment,
      );
      imageDialogOpen.set(false);
      notice.set("已生成图片并附加到消息");
    } catch (error) {
      imageError.set(`生成图片失败：${messageOf(error)}`);
    } finally {
      imageBusy.set(false);
    }
  }

  async function speakMessage(message: ChatMessage) {
    if (ttsBusy()) return;
    const text = message.mes.trim();
    if (!text) return;
    try {
      ttsBusy.set(true);
      chatError.set("");
      const audio = await synthesizeSpeech(text);
      audioPlayer?.dispose();
      audioPlayer = null;
      const source = audio.path ? `file://${audio.path}` : audio.data_url;
      const player = new AudioPlayer(source);
      audioPlayer = player;
      player.on("end", () => {
        player.dispose();
        if (audioPlayer === player) audioPlayer = null;
      });
      player.on("error", (error) => {
        chatError.set(`语音播放失败：${error.code}`);
        player.dispose();
        if (audioPlayer === player) audioPlayer = null;
      });
      await player.play();
      notice.set("开始播放语音");
    } catch (error) {
      chatError.set(`语音合成失败：${messageOf(error)}`);
    } finally {
      ttsBusy.set(false);
    }
  }

  async function transcribeAudioFile() {
    if (transcribing()) return;
    try {
      transcribing.set(true);
      chatError.set("");
      const picked = await pickImport({
        title: t("chat.transcribe"),
        filters: [fileFilter("audio")],
      });
      if (!picked) return;
      const text = await transcribeAudio(picked.name, picked.bytes);
      if (!text) throw new Error("未识别到语音内容");
      draft.set(draft().trim() ? `${draft().trim()} ${text}` : text);
      notice.set("语音已转写");
    } catch (error) {
      chatError.set(`语音转写失败：${messageOf(error)}`);
    } finally {
      transcribing.set(false);
    }
  }

  return {
    imageDialogOpen,
    imagePrompt,
    imageTargetIndex,
    imageBusy,
    imageError,
    ttsBusy,
    transcribing,
    openImageDialog,
    confirmGenerateImage,
    speakMessage,
    transcribeAudioFile,
  };
}
