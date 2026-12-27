import { expect, test } from "nsh/test";
import { openTestApp, pickDeviceFile } from "./testUtils";

test("character detail groups advanced fields and guards delete", async () => {
  const app = await openTestApp({ width: 1200, height: 800 });
  app.onDialog(() => "取消");
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await app.press("id:open-manage");
  await app.press("id:library-tab-characters");
  await app.waitFor("id:character-detail", { timeout: 15000 });

  await app.press("id:toggle-character-advanced");
  await app.waitFor("text:系统提示词", { timeout: 15000 });
  expect(app.texts().some((text) => text.includes("历史后指令"))).toBe(true);

  await app.press("id:edit-character");
  await app.waitFor("id:character-edit-form", { timeout: 15000 });
  await app.press("id:cancel-edit-character");
  await app.waitFor("id:character-detail", { timeout: 15000 });

  await app.press("id:delete-character");
  await app.waitUntil(() => app.dialogs().length === 1, { timeout: 15000 });
  expect(app.dialogs()[0].title).toBe("删除角色");
  expect(app.shows("id:character-detail")).toBe(true);
});

const PNG_AVATAR_BYTES = (() => {
  const raw = atob(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=",
  );
  const bytes = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) {
    bytes[index] = raw.charCodeAt(index);
  }
  return bytes;
})();

test("character edit page uploads and saves a new avatar", async () => {
  const app = await openTestApp({ width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await app.press("id:open-manage");
  await app.press("id:library-tab-characters");
  await app.waitFor("id:character-detail", { timeout: 15000 });
  await app.press("id:edit-character");
  await app.waitFor("id:character-edit-form", { timeout: 15000 });
  await app.waitFor("id:character-avatar-editor", { timeout: 15000 });

  app.onPick(() => [
    { name: "avatar.png", type: "image/png", data: PNG_AVATAR_BYTES },
  ]);
  await app.press("id:character-avatar-pick");
  await pickDeviceFile(app);
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("已选择：avatar.png")),
    { timeout: 15000 },
  );
  await app.press("id:save-character");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("已保存角色：Seraphina")),
    { timeout: 15000 },
  );
  await app.press("id:edit-character");
  await app.waitFor("id:character-avatar-editor", { timeout: 15000 });
  expect(app.shows("id:character-avatar-pick")).toBe(true);
});
