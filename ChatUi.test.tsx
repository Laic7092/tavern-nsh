import { expect, test } from "nsh/test";
import { openTestApp } from "./testUtils";

test("chat character picker and chat manager dialogs", async () => {
  const app = await openTestApp({ width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });

  await app.press("id:character-switcher");
  await app.waitFor("id:character-picker-dialog", { timeout: 15000 });
  await app.type("id:character-search", "不存在的角色");
  await app.waitFor("text:没有匹配的角色", { timeout: 15000 });
  await app.clear("id:character-search");
  await app.waitFor("id:character-row-Seraphina", { timeout: 15000 });
  await app.press("id:close-character-picker");
  await app.waitUntil(() => !app.shows("id:character-picker-dialog"), {
    timeout: 15000,
  });

  await app.press("id:chat-more");
  await app.waitFor("id:chat-manager-dialog", { timeout: 15000 });
  await app.press("id:rename-chat");
  await app.waitFor("id:rename-chat-input", { timeout: 15000 });
  await app.press("id:cancel-rename-chat");
  await app.waitFor("id:delete-chat", { timeout: 15000 });
  await app.press("id:delete-chat");
  await app.waitFor("id:confirm-delete-chat", { timeout: 15000 });
  await app.press("id:cancel-delete-chat");
  await app.waitFor("id:delete-chat", { timeout: 15000 });
  await app.press("id:close-chat-manager");
  await app.waitUntil(() => !app.shows("id:chat-manager-dialog"), {
    timeout: 15000,
  });

  await app.press("id:message-more-0");
  await app.waitFor("id:message-actions-dialog", { timeout: 15000 });
  await app.press("id:copy-message-0");
  await app.waitUntil(() => !app.shows("id:message-actions-dialog"), {
    timeout: 15000,
  });
  const copied = app.clipboard() ?? "";
  expect(copied.includes("Seraphina")).toBe(true);
});
