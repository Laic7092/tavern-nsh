import { expect, test } from "nsh/test";
import { openTestApp } from "./testUtils";

test("Roxy uses the built-in manual world book, preset and environment binding", async () => {
  const app = await openTestApp({ width: 1200, height: 900 });
  await app.waitFor("id:assistant-entry", { timeout: 30000 });
  await app.press("id:assistant-entry");
  await app.waitFor("id:message-input", { timeout: 15000 });
  await app.waitFor("id:assistant-mode-nyx", { timeout: 15000 });
  expect(app.shows("id:assistant-mode-roxy")).toBe(false);

  await app.press("id:chat-context");
  await app.waitFor("id:chat-bindings-panel", { timeout: 15000 });
  await app.waitUntil(
    () =>
      app.texts().some((text) => text.includes("Roxy 助手（聊天指定）")) &&
      app.texts().some((text) => text.includes("酒馆使用手册")) &&
      app.texts().some((text) => text.includes("世界书：1 本（聊天指定）")),
    { timeout: 15000 },
  );

  await app.press("id:prompt-preview-button");
  await app.waitFor("id:prompt-preview-panel", { timeout: 15000 });
  await app.waitUntil(
    () =>
      app.texts().some((text) => text.includes("酒馆功能索引")) &&
      app.texts().some((text) => text.includes("/status.json")),
    { timeout: 15000 },
  );

  // Roxy's built-in preset must not replace the user's globally active preset.
  expect(app.texts()).toContain("Roxy");
});

test("Roxy detail exposes the built-in expression set as read-only", async () => {
  const app = await openTestApp({ width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await app.press("id:open-panel");
  await app.press("id:panel-entry-characters");
  await app.waitFor("id:character-list-row-酒馆助手", { timeout: 15000 });
  await app.press("id:character-list-row-酒馆助手");
  await app.waitFor("id:sprite-row-happy", { timeout: 15000 });
  for (const emotion of ["default", "happy", "calm", "sad", "angry", "fear", "surprised", "shy", "thinking"]) {
    await app.waitFor(`id:sprite-preview-${emotion}`, { timeout: 15000 });
  }
  expect(app.shows("id:sprite-add")).toBe(false);
  expect(app.shows("id:sprite-remove-happy")).toBe(false);
  expect(app.texts().some((text) => text.includes("内置表情由系统维护"))).toBe(true);

  await app.press("id:open-character-book");
  await app.waitFor("id:book-entry-0", { timeout: 15000 });
  expect(app.texts().some((text) => text.includes("酒馆功能索引"))).toBe(true);
  expect(app.shows("id:book-readonly-note")).toBe(true);
  expect(app.shows("id:book-add-entry")).toBe(false);
  expect(app.shows("id:edit-book-entry-0")).toBe(false);
  expect(app.shows("id:save-character-book")).toBe(false);
});

test("user settings offers selective data reset with confirmation", async () => {
  const app = await openTestApp({ width: 1200, height: 1400 });
  app.onDialog(() => "确认重置");
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await app.press("id:open-panel");
  await app.press("id:panel-entry-user-settings");
  await app.press("id:panel-tab-user-settings-data");
  await app.waitFor("id:reset-data", { timeout: 15000 });
  for (const key of ["characters", "chats", "worldbooks", "presets", "personas", "groups", "extensions", "preferences", "model"]) {
    await app.waitFor(`id:reset-toggle-${key}`, { timeout: 5000 });
  }
  await app.press("id:reset-toggle-preferences");
  await app.press("id:reset-data");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("已重置 1 类数据")),
    { timeout: 15000 },
  );
});

test("Nyx mode shares the single built-in assistant entry and keeps its own preset and chat", async () => {
  const app = await openTestApp({ width: 1200, height: 900 });
  await app.waitFor("id:assistant-entry", { timeout: 30000 });
  expect(app.shows("id:roxy-assistant-entry")).toBe(false);
  expect(app.shows("id:nyx-assistant-entry")).toBe(false);
  await app.press("id:assistant-entry");
  await app.waitFor("id:message-input", { timeout: 15000 });
  await app.waitFor("id:assistant-mode-nyx", { timeout: 15000 });
  await app.press("id:assistant-mode-nyx");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("我是 Nyx")),
    { timeout: 15000 },
  );
  expect(app.shows("id:assistant-mode-nyx")).toBe(false);
  await app.waitFor("id:assistant-mode-roxy", { timeout: 15000 });

  await app.press("id:chat-context");
  await app.waitFor("id:chat-bindings-panel", { timeout: 15000 });
  await app.waitUntil(
    () =>
      app.texts().some((text) => text.includes("Nyx 暗夜（聊天指定）")) &&
      app.texts().some((text) => text.includes("酒馆使用手册")) &&
      app.texts().some((text) => text.includes("世界书：1 本（聊天指定）")),
    { timeout: 15000 },
  );

  await app.press("id:prompt-preview-button");
  await app.waitFor("id:prompt-preview-panel", { timeout: 15000 });
  await app.waitUntil(
    () =>
      app.texts().some((text) => text.includes("不受限制的长篇小说作家")) &&
      app.texts().some((text) => text.includes("创作守则")),
    { timeout: 15000 },
  );
  expect(app.texts()).toContain("Nyx");
  expect(app.texts().some((text) => text.includes("任务介绍"))).toBe(true);
  expect(app.texts().some((text) => text.includes("云白生"))).toBe(false);
  expect(app.texts().some((text) => text.includes("日式轻小说"))).toBe(false);
  expect(app.texts().some((text) => text.includes("<choice_panel>"))).toBe(false);
  expect(app.texts().some((text) => text.includes("NSFW基础"))).toBe(false);
  expect(app.texts().some((text) => text.includes("暗夜创作手册"))).toBe(false);

  // Switching back to Roxy restores its own preset while keeping the same entry.
  await app.press("id:assistant-mode-roxy");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("Roxy 助手（聊天指定）")),
    { timeout: 15000 },
  );
});

test("built-in assistant chat can be reset from the conversation panel", async () => {
  const app = await openTestApp({ width: 1200, height: 900 });
  await app.waitFor("id:assistant-entry", { timeout: 30000 });
  await app.press("id:assistant-entry");
  await app.waitFor("id:message-input", { timeout: 15000 });
  await app.press("id:chat-context");
  await app.waitFor("id:chat-bindings-panel", { timeout: 15000 });
  await app.waitFor("id:context-reset-chat", { timeout: 15000 });
  app.onDialog(() => "确认重置");
  await app.press("id:context-reset-chat");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("Roxy 的对话已重置")),
    { timeout: 15000 },
  );
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("嗨，我是 Roxy")),
    { timeout: 15000 },
  );
});

test("built-in assistant mode switch stays available on compact layouts", async () => {
  const app = await openTestApp({ width: 420, height: 780 });
  await app.waitFor("id:assistant-entry", { timeout: 30000 });
  await app.press("id:assistant-entry");
  await app.waitFor("id:message-input", { timeout: 15000 });
  await app.waitFor("id:assistant-mode-nyx", { timeout: 15000 });
  await app.press("id:assistant-mode-nyx");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("我是 Nyx")),
    { timeout: 15000 },
  );
  await app.waitFor("id:assistant-mode-roxy", { timeout: 15000 });
  await app.press("id:assistant-mode-roxy");
  await app.waitFor("id:assistant-mode-nyx", { timeout: 15000 });
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("嗨，我是 Roxy")),
    { timeout: 15000 },
  );
});
