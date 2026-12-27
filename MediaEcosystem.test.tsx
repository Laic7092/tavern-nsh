import { expect, test } from "nsh/test";
import { openTestApp, pickDeviceFile } from "./testUtils";

const TRANSLATED_CHAT = JSON.stringify({
  user_name: "User",
  chat_metadata: {},
  messages: [
    {
      name: "Seraphina",
      is_user: false,
      is_system: false,
      send_date: "2026-01-01 10:00",
      mes: "原始文本",
      extra: {
        translation: {
          text: "Translated text",
          target_language: "English",
          model: "demo-model",
        },
      },
    },
  ],
});

test("message translation renders, persists, clears and fails gracefully", async () => {
  const app = await openTestApp({ width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  app.onPick(() => [
    {
      name: "translated.json",
      type: "application/json",
      data: new TextEncoder().encode(TRANSLATED_CHAT),
    },
  ]);
  await app.press("id:import-chat");
  await pickDeviceFile(app);
  await app.waitFor("id:message-translation-0", { timeout: 15000 });
  await app.waitFor("text:Translated text", { timeout: 15000 });
  await app.waitFor("text:原始文本", { timeout: 15000 });

  await app.press("id:message-more-0");
  await app.press("id:clear-translation-message-0");
  await app.waitUntil(() => !app.shows("id:message-translation-0"), {
    timeout: 15000,
  });
  expect(app.texts()).toContain("原始文本");
  expect(app.texts().some((text) => text.includes("已移除译文"))).toBe(true);

  await app.press("id:message-more-0");
  await app.press("id:translate-message-0");
  await app.waitFor("id:chat-error", { timeout: 15000 });
  expect(app.texts().some((text) => text.includes("翻译失败"))).toBe(true);
  expect(app.texts()).toContain("原始文本");
});

test("media settings persist and image/TTS/STT actions fail gracefully without network", async () => {
  const app = await openTestApp({ width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await app.press("id:nav-settings");
  await app.waitFor("id:settings-panel", { timeout: 15000 });
  await app.press("id:settings-entry-media");
  await app.waitFor("id:media-panel", { timeout: 15000 });

  await app.clear("id:media-translation-language");
  await app.type("id:media-translation-language", "English");
  await app.type("id:image-base-url", "http://[::1");
  await app.type("id:image-model", "gpt-image-1");
  await app.clear("id:image-size");
  await app.type("id:image-size", "512x512");
  await app.type("id:image-api-key", "sk-img");
  await app.type("id:tts-base-url", "http://[::1");
  await app.type("id:tts-model", "tts-1");
  await app.clear("id:tts-voice");
  await app.type("id:tts-voice", "nova");
  await app.type("id:tts-api-key", "sk-tts");
  await app.type("id:stt-base-url", "http://[::1");
  await app.type("id:stt-model", "whisper-1");
  await app.clear("id:stt-language");
  await app.type("id:stt-language", "en");
  await app.type("id:stt-api-key", "sk-stt");
  await app.press("id:save-media-settings");
  await app.waitFor("id:media-notice", { timeout: 15000 });
  expect(app.texts().some((text) => text.includes("翻译与媒体设置已保存"))).toBe(
    true,
  );

  await app.press("id:nav-settings");
  await app.waitFor("id:settings-panel", { timeout: 15000 });
  await app.press("id:settings-entry-media");
  await app.waitFor("id:media-panel", { timeout: 15000 });
  expect(app.value("id:media-translation-language")).toBe("English");
  expect(app.value("id:image-base-url")).toBe("http://[::1");
  expect(app.value("id:image-model")).toBe("gpt-image-1");
  expect(app.value("id:image-size")).toBe("512x512");
  expect(app.value("id:tts-model")).toBe("tts-1");
  expect(app.value("id:tts-voice")).toBe("nova");
  expect(app.value("id:stt-model")).toBe("whisper-1");
  expect(app.value("id:stt-language")).toBe("en");
  expect(app.value("id:image-api-key")).toBe("");
  expect(app.texts().some((text) => text.includes("已保存"))).toBe(true);

  await app.press("id:nav-chat");
  await app.waitFor("id:message-more-0", { timeout: 15000 });

  await app.press("id:message-more-0");
  await app.press("id:generate-image-message-0");
  await app.waitFor("id:image-gen-dialog", { timeout: 15000 });
  await app.press("id:image-generate-confirm");
  await app.waitFor("id:image-gen-error", { timeout: 15000 });
  expect(
    app.texts().some((text) => text.includes("生成图片失败")),
  ).toBe(true);
  await app.press("id:image-generate-cancel");
  await app.waitUntil(() => !app.shows("id:image-gen-dialog"), {
    timeout: 15000,
  });

  await app.press("id:message-more-0");
  await app.press("id:speak-message-0");
  await app.waitFor("id:chat-error", { timeout: 15000 });
  expect(app.texts().some((text) => text.includes("语音合成失败"))).toBe(true);
  expect(app.audio().length).toBe(0);

  app.onPick(() => [
    {
      name: "voice.wav",
      type: "audio/wav",
      data: new Uint8Array([82, 73, 70, 70, 1, 2, 3, 4]),
    },
  ]);
  await app.press("id:chat-input-actions");
  await app.press("id:input-action-transcribe");
  await pickDeviceFile(app);
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("语音转写失败")),
    { timeout: 15000 },
  );
});
