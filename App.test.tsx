import { expect, test } from "nsh/test";
import { openTestApp } from "./testUtils";

test("opens the kernel and shows the default character chat", async () => {
  const app = await openTestApp( { width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await app.waitFor("id:message-input", { timeout: 30000 });
  await app.waitFor("id:send-button");
  expect(app.texts()).toContain("Seraphina");
});

test("shows character detail and can start a chat", async () => {
  const app = await openTestApp( { width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await app.press("id:open-manage");
  await app.press("id:library-tab-characters");
  await app.waitFor("id:character-detail", { timeout: 15000 });
  await app.waitFor("id:character-detail-name");
  expect(app.texts()).toContain("简介");
  await app.press("id:start-chat");
  await app.waitFor("id:message-input", { timeout: 15000 });
});

test("opens the world info page", async () => {
  const app = await openTestApp( { width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await app.press("id:open-manage");
  await app.press("id:library-tab-worldinfo");
  await app.waitFor("id:world-import", { timeout: 15000 });
  expect(app.texts().some((text) => text.includes("世界书"))).toBe(true);
});

test("saves model settings", async () => {
  const app = await openTestApp( { width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await app.press("id:open-settings");
  await app.waitFor("id:settings-panel");
  await app.press("id:settings-entry-model");
  await app.waitFor("id:settings-model-panel", { timeout: 15000 });
  await app.clear("id:settings-base-url");
  await app.type("id:settings-base-url", "http://127.0.0.1:9/v1");
  await app.clear("id:settings-model");
  await app.type("id:settings-model", "demo-model");
  await app.type("id:settings-key", "sk-test");
  await app.press("id:save-settings");
  await app.waitFor("text:设置已保存", { timeout: 15000 });
  expect(app.texts()).toContain("设置已保存");
});

test("overlays keep local state when closing and reopening", async () => {
  const app = await openTestApp({ width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await app.type("id:chat-search", "缓存");
  expect(app.value("id:chat-search")).toBe("缓存");

  await app.press("id:open-manage");
  await app.waitFor("id:characters-search", { timeout: 15000 });
  await app.type("id:characters-search", "Ser");
  expect(app.value("id:characters-search")).toBe("Ser");

  await app.press("id:overlay-close");
  await app.press("id:open-settings");
  await app.waitFor("id:settings-panel", { timeout: 15000 });
  await app.press("id:overlay-close");
  await app.waitFor("id:chat-search", { timeout: 15000 });
  expect(app.value("id:chat-search")).toBe("缓存");

  await app.press("id:open-manage");
  await app.waitFor("id:characters-search", { timeout: 15000 });
  expect(app.value("id:characters-search")).toBe("Ser");
});
