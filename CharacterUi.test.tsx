import { expect, test } from "nsh/test";
import { openTestApp } from "./testUtils";

test("character detail groups advanced fields and guards delete", async () => {
  const app = await openTestApp({ width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await app.press("id:nav-library");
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
  await app.waitFor("id:cancel-delete-character", { timeout: 15000 });
  await app.press("id:cancel-delete-character");
  await app.waitFor("id:delete-character", { timeout: 15000 });
});
