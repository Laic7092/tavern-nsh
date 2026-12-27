import { expect, test } from "nsh/test";
import { openTestApp } from "./testUtils";

test("mobile layout switches panes and keeps navigation usable", async () => {
  const app = await openTestApp( { width: 420, height: 780 });
  await app.waitFor("id:character-switcher", { timeout: 30000 });
  await app.press("id:character-switcher");
  await app.waitFor("role:option[Seraphina]", { timeout: 15000 });
  await app.press("role:option[Seraphina]");
  await app.press("id:new-chat");
  await app.waitFor("id:message-input", { timeout: 15000 });
  // Persistent chrome stays compact in a mobile conversation: no global
  // topbar, short header/input, no quick-action row, and no tab bar on the
  // pushed conversation page.
  expect(app.shows("id:open-search")).toBe(false);
  expect(app.shows("id:context-usage")).toBe(false);
  expect(app.shows("id:chat-quick-actions")).toBe(false);
  expect(app.shows("id:nav-chat")).toBe(false);
  const input = app.layout("id:message-input");
  const headerAction = app.layout("id:chat-context");
  expect(input?.height ?? 99).toBeLessThanOrEqual(40);
  expect(headerAction).not.toBeNull();
  // The action menu sits to the left of the input box.
  const actions = app.layout("id:chat-input-actions");
  expect(actions).not.toBeNull();
  expect(actions!.x).toBeLessThan(input!.x);
  await app.press("id:chat-input-actions");
  await app.waitFor("id:input-action-regenerate", { timeout: 5000 });
  await app.waitFor("id:input-action-context", { timeout: 5000 });
  await app.press("id:input-action-context");
  await app.waitFor("id:context-page", { timeout: 15000 });
  await app.back();
  await app.waitUntil(() => !app.shows("id:context-page"), {
    timeout: 15000,
  });
  await app.back();
  await app.waitFor("id:character-switcher", { timeout: 15000 });
  expect(app.shows("id:open-search")).toBe(true);
  expect(app.shows("id:nav-chat")).toBe(true);
  await app.press("id:nav-library");
  const libraryTabs = app.layout("id:library-tabs");
  expect(libraryTabs).not.toBeNull();
  expect(libraryTabs!.height).toBeLessThanOrEqual(40);
  await app.press("id:library-tab-characters");
  await app.waitFor("id:characters-search", { timeout: 15000 });
  await app.press("id:character-list-row-Seraphina");
  await app.waitFor("id:character-detail", { timeout: 15000 });
  await app.back();
  await app.waitFor("id:characters-search", { timeout: 15000 });
  await app.press("id:nav-library");
  await app.press("id:library-tab-worldinfo");
  await app.waitFor("id:world-import", { timeout: 15000 });
  await app.press("id:nav-settings");
  await app.waitFor("id:settings-panel", { timeout: 15000 });
  const panel = app.layout("id:settings-panel");
  expect(panel?.width ?? 0).toBeLessThanOrEqual(420);
  expect(app.shows("id:settings-profile-card")).toBe(true);
  expect(app.shows("id:settings-entry-sync")).toBe(true);
  await app.press("id:settings-entry-model");
  await app.waitFor("id:settings-base-url", { timeout: 15000 });
  await app.back();
  await app.waitFor("id:settings-panel", { timeout: 15000 });
});

const LONG_CHAT = JSON.stringify({
  user_name: "User",
  chat_metadata: {},
  messages: Array.from({ length: 30 }, (_, index) => ({
    name: index % 2 === 0 ? "User" : "Seraphina",
    is_user: index % 2 === 0,
    is_system: false,
    mes: `第 ${index + 1} 条消息：` + "这是一段用于测试滚动的较长内容。".repeat(4),
  })),
});

test("mobile scroll-to-bottom floats over the message area without shifting input", async () => {
  const app = await openTestApp({ width: 420, height: 780 });
  await app.waitFor("id:character-switcher", { timeout: 30000 });
  app.onPick(() => [
    {
      name: "长聊天.json",
      type: "application/json",
      data: new TextEncoder().encode(LONG_CHAT),
    },
  ]);
  await app.press("id:import-chat");
  await app.waitFor("id:chat-row-长聊天.jsonl", { timeout: 15000 });
  await app.press("id:chat-row-长聊天.jsonl");
  await app.waitFor("id:message-input", { timeout: 15000 });
  await app.waitFor("id:chat-messages", { timeout: 15000 });
  const before = app.layout("id:message-input");
  expect(app.shows("id:scroll-to-bottom")).toBe(false);
  await app.scroll("id:chat-messages", -900);
  await app.waitFor("id:scroll-to-bottom", { timeout: 5000 });
  const after = app.layout("id:message-input");
  const fab = app.layout("id:scroll-to-bottom");
  expect(after?.y).toBe(before?.y);
  expect(fab).not.toBeNull();
  expect(fab!.y).toBeLessThan(after!.y);
});

test("iOS safe area, keyboard and sheet dialogs stay clear of system chrome", async () => {
  const app = await openTestApp({
    width: 420,
    height: 780,
    safeArea: { top: 47, right: 0, bottom: 34, left: 0 },
  });
  await app.waitFor("id:character-switcher", { timeout: 30000 });
  const navBefore = app.layout("id:nav-chat");
  expect(navBefore).not.toBeNull();
  // Bottom navigation stays above the home indicator.
  expect(navBefore!.y + navBefore!.height).toBeLessThanOrEqual(780 - 34);

  await app.press("id:character-switcher");
  await app.waitFor("role:option[Seraphina]", { timeout: 15000 });
  await app.press("role:option[Seraphina]");
  await app.press("id:new-chat");
  await app.waitFor("id:message-input", { timeout: 15000 });
  const headerAction = app.layout("id:chat-context");
  const input = app.layout("id:message-input");
  expect(headerAction).not.toBeNull();
  expect(input).not.toBeNull();
  // Native navigation header clears the status bar / notch; the input clears the home indicator.
  expect(headerAction!.y).toBeGreaterThanOrEqual(47);
  expect(input!.y + input!.height).toBeLessThanOrEqual(780 - 34);

  // On iOS the return key inserts a newline; sending uses the button.
  await app.type("id:message-input", "第一行");
  await app.keyboard.press("Enter");
  await app.type("id:message-input", "第二行");
  expect(app.value("id:message-input")).toBe("第一行\n第二行");
  await app.clear("id:message-input");

  // The conversation context is a pushed page with its own safe area.
  await app.press("id:chat-context");
  await app.waitFor("id:context-page", { timeout: 15000 });
  const contextPage = app.layout("id:context-panel");
  expect(contextPage).not.toBeNull();
  expect(contextPage!.y).toBeGreaterThanOrEqual(47);
  await app.back();
  await app.waitUntil(() => !app.shows("id:context-page"), {
    timeout: 15000,
  });

  // The conversation is a pushed page, so the bottom tabs are already gone;
  // the software keyboard still lifts the input above it.
  await app.setKeyboardHeight(300);
  await app.waitUntil(() => {
    const current = app.layout("id:message-input");
    return !!current && current.y + current.height <= 780 - 300;
  }, { timeout: 5000 });
  expect(app.shows("id:nav-chat")).toBe(false);
  expect(app.layout("id:chat-context")?.y ?? 0).toBeGreaterThanOrEqual(47);
  await app.setKeyboardHeight(0);
  await app.waitUntil(() => {
    const current = app.layout("id:message-input");
    return !!current && current.y + current.height <= 780 - 34;
  }, { timeout: 5000 });
  expect(app.shows("id:nav-chat")).toBe(false);

  // Library also uses a native NavPage header and system safe area.
  await app.back();
  await app.waitFor("id:character-switcher", { timeout: 15000 });
  await app.press("id:nav-library");
  await app.waitFor("id:library-tabs", { timeout: 15000 });
  expect(app.layout("id:library-tabs")?.y ?? 0).toBeGreaterThanOrEqual(47);
  expect(app.layout("id:open-search")?.y ?? 0).toBeGreaterThanOrEqual(47);
});

test("native iOS navigation stack goes back from a chat to the list", async () => {
  const app = await openTestApp({ width: 420, height: 780 });
  await app.waitFor("id:character-switcher", { timeout: 30000 });
  await app.press("id:character-switcher");
  await app.waitFor("role:option[Seraphina]", { timeout: 15000 });
  await app.press("role:option[Seraphina]");
  await app.press("id:new-chat");
  await app.waitFor("id:chat-page", { timeout: 15000 });
  await app.waitFor("id:message-input", { timeout: 15000 });
  // Navigation is owned by NavStack; no hand-drawn edge strip remains.
  expect(app.shows("id:chat-back-edge")).toBe(false);
  await app.back();
  await app.waitFor("id:chat-list-page", { timeout: 15000 });
  await app.waitFor("id:character-switcher", { timeout: 15000 });
  expect(app.shows("id:message-input")).toBe(false);
  expect(app.shows("id:nav-chat")).toBe(true);
});

test("mobile secondary pages use framework stacks and native back", async () => {
  const app = await openTestApp({ width: 420, height: 780 });
  await app.waitFor("id:character-switcher", { timeout: 30000 });
  await app.press("id:nav-library");
  await app.waitFor("id:library-tabs", { timeout: 15000 });
  await app.press("id:library-tab-characters");
  await app.waitFor("id:characters-search", { timeout: 15000 });
  await app.press("id:characters-more");
  await app.press("id:characters-new");
  await app.waitFor("id:character-edit-form", { timeout: 15000 });
  await app.back();
  await app.waitFor("id:characters-search", { timeout: 15000 });

  await app.press("id:character-list-row-Seraphina");
  await app.waitFor("id:character-detail", { timeout: 15000 });
  await app.press("id:edit-character");
  await app.waitFor("id:character-edit-form", { timeout: 15000 });
  await app.back();
  await app.waitFor("id:character-detail", { timeout: 15000 });
  await app.press("id:open-character-book");
  await app.waitFor("id:character-book-editor", { timeout: 15000 });
  await app.back();
  await app.waitFor("id:character-detail", { timeout: 15000 });
  await app.back();
  await app.waitFor("id:characters-search", { timeout: 15000 });

  await app.press("id:library-tab-regex");
  await app.waitFor("id:regex-new", { timeout: 15000 });
  await app.press("id:regex-new");
  await app.waitFor("id:regex-name", { timeout: 15000 });
  await app.back();
  await app.waitFor("id:regex-list", { timeout: 15000 });

  await app.press("id:library-tab-quickreplies");
  await app.waitFor("id:quick-reply-new", { timeout: 15000 });
  await app.press("id:quick-reply-new");
  await app.waitFor("id:quick-reply-editor", { timeout: 15000 });
  await app.back();
  await app.waitFor("id:quick-reply-list", { timeout: 15000 });
});

test("mobile library keeps each section mounted when switching tabs", async () => {
  const app = await openTestApp({ width: 420, height: 780 });
  await app.waitFor("id:nav-library", { timeout: 30000 });
  await app.press("id:nav-library");
  await app.waitFor("id:library-tabs", { timeout: 15000 });
  await app.waitFor("id:characters-search", { timeout: 15000 });
  await app.type("id:characters-search", "Seraphina");
  await app.waitUntil(
    () => app.value("id:characters-search") === "Seraphina",
    { timeout: 5000 },
  );
  await app.press("id:library-tab-worldinfo");
  await app.waitFor("id:world-import", { timeout: 15000 });
  expect(app.shows("id:characters-search")).toBe(false);
  await app.press("id:library-tab-characters");
  await app.waitFor("id:characters-search", { timeout: 15000 });
  expect(app.value("id:characters-search")).toBe("Seraphina");
});
