import { expect, test } from "nsh/test";
import { openTestApp, pickDeviceFile } from "./testUtils";

function base64Bytes(encoded: string): Uint8Array {
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

const PNG_BYTES = base64Bytes(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=",
);

const SPRITE_CHAT = JSON.stringify({
  user_name: "User",
  chat_metadata: {},
  messages: [
    { name: "User", is_user: true, is_system: false, mes: "打个招呼" },
    { name: "Seraphina", is_user: false, is_system: false, mes: "[happy] 开心地回应" },
    { name: "User", is_user: true, is_system: false, mes: "再说一句" },
    { name: "Seraphina", is_user: false, is_system: false, mes: "普通回复" },
  ],
});

test("character expression sprite maps, persists, renders in chat and falls back to avatar", async () => {
  const app = await openTestApp({ width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await app.press("id:open-manage");
  await app.press("id:library-tab-characters");
  await app.waitFor("id:character-detail", { timeout: 15000 });
  await app.waitFor("id:sprite-empty", { timeout: 15000 });

  await app.type("id:sprite-emotion-input", "happy");
  app.onPick(() => [
    { name: "smile.png", type: "image/png", data: PNG_BYTES },
  ]);
  await app.press("id:sprite-add");
  await pickDeviceFile(app);
  await app.waitFor("id:sprite-row-happy", { timeout: 15000 });
  await app.waitFor("id:sprite-preview-happy", { timeout: 15000 });
  expect(app.texts().some((text) => text.includes("已保存表情立绘"))).toBe(
    true,
  );
  expect(app.texts().some((text) => text.includes("smile.png"))).toBe(true);

  // Mapping metadata persists when the detail view is remounted.
  await app.press("id:overlay-close");
  await app.waitFor("id:message-input", { timeout: 15000 });
  await app.press("id:open-manage");
  await app.press("id:library-tab-characters");
  await app.waitFor("id:character-detail", { timeout: 15000 });
  await app.waitFor("id:sprite-row-happy", { timeout: 15000 });

  await app.press("id:overlay-close");
  await app.waitFor("id:message-input", { timeout: 15000 });
  app.onPick(() => [
    {
      name: "表达测试.json",
      type: "application/json",
      data: new TextEncoder().encode(SPRITE_CHAT),
    },
  ]);
  await app.press("id:import-chat");
  await pickDeviceFile(app);
  await app.waitFor("id:message-sprite-1", { timeout: 15000 });
  await app.waitFor("id:message-avatar-3", { timeout: 15000 });
  expect(app.shows("id:message-sprite-3")).toBe(false);
  expect(app.texts().some((text) => text.includes("开心地回应"))).toBe(true);
  expect(app.texts()).toContain("普通回复");

  await app.press("id:open-manage");
  await app.press("id:library-tab-characters");
  await app.waitFor("id:character-detail", { timeout: 15000 });
  await app.waitFor("id:sprite-row-happy", { timeout: 15000 });
  await app.press("id:sprite-remove-happy");
  await app.waitUntil(() => !app.shows("id:sprite-row-happy"), {
    timeout: 15000,
  });
  expect(app.texts().some((text) => text.includes("已移除表情立绘"))).toBe(
    true,
  );
});
