import { expect, open, test } from "nsh/test";
import { openTestApp, pickDeviceFile } from "./testUtils";

test("mobile layout switches panes and keeps navigation usable", async () => {
  const app = await openTestApp({ width: 420, height: 780 });
  await app.waitFor("id:character-row-Seraphina", { timeout: 30000 });
  const defaultRow = "chat-row-default_Seraphina - 2026-12-26@03h59m32s.jsonl";
  await app.waitFor("id:" + defaultRow, { timeout: 15000 });
  await app.press("id:" + defaultRow);
  await app.waitFor("id:message-input", { timeout: 15000 });
  expect(app.shows("id:context-usage")).toBe(false);
  expect(app.shows("id:chat-quick-actions")).toBe(false);
  expect(app.shows("id:app-sidebar")).toBe(false);
  const input = app.layout("id:message-input");
  const contextAction = app.layout("id:chat-context");
  expect(input?.height ?? 99).toBeLessThanOrEqual(40);
  expect(contextAction).not.toBeNull();
  // The conversation header carries only the context entry; no global or chat-management actions.
  expect(app.shows("id:open-search")).toBe(false);
  expect(app.shows("id:open-panel")).toBe(false);
  expect(app.shows("id:chat-more")).toBe(false);
  const actions = app.layout("id:chat-input-actions");
  expect(actions).not.toBeNull();
  expect(actions!.x).toBeLessThan(input!.x);
  expect(app.shows("id:attach-button")).toBe(false);
  expect(app.shows("id:composer-quick-toggle")).toBe(false);
  await app.press("id:chat-input-actions");
  await app.waitFor("id:input-action-attach", { timeout: 5000 });
  await app.waitFor("id:input-action-quickreplies", { timeout: 5000 });
  await app.waitFor("id:input-action-regenerate", { timeout: 5000 });
  expect(app.shows("id:input-action-context")).toBe(false);
  await app.keyboard.press("Escape");
  await app.waitUntil(() => !app.shows("id:input-action-regenerate"), {
    timeout: 5000,
  });
  await app.press("id:chat-context");
  await app.waitFor("id:context-page", { timeout: 15000 });
  await app.back();
  await app.waitUntil(() => !app.shows("id:context-page"), {
    timeout: 15000,
  });
  await app.back();
  await app.waitFor("id:character-row-Seraphina", { timeout: 15000 });
  expect(app.shows("id:open-search")).toBe(true);
  expect(app.shows("id:open-panel")).toBe(true);

  await app.press("id:open-panel");
  await app.waitFor("id:panel-home", { timeout: 15000 });
  expect(app.layout("id:panel-home-page")?.height ?? 0).toBeGreaterThan(650);
  expect(app.shows("id:characters-search")).toBe(false);
  await app.press("id:panel-entry-characters");
  await app.waitFor("id:characters-search", { timeout: 15000 });
  expect(app.shows("id:panel-home")).toBe(false);
  await app.press("id:character-list-row-Seraphina");
  await app.waitFor("id:character-detail", { timeout: 15000 });
  await app.back();
  await app.waitFor("id:characters-search", { timeout: 15000 });
  await app.press("id:library-back");
  await app.waitFor("id:panel-home", { timeout: 15000 });
  expect(app.shows("id:panel-close")).toBe(true);
  await app.press("id:panel-close");
  await app.waitFor("id:character-row-Seraphina", { timeout: 15000 });
  await app.press("id:open-panel");
  await app.waitFor("id:panel-home", { timeout: 15000 });
  await app.press("id:panel-entry-worldinfo");
  await app.waitFor("id:world-import", { timeout: 15000 });
  await app.press("id:library-back");
  await app.waitFor("id:panel-home", { timeout: 15000 });
  await app.press("id:panel-close");
  await app.waitFor("id:character-row-Seraphina", { timeout: 15000 });

  await app.press("id:open-panel");
  await app.waitFor("id:panel-home", { timeout: 15000 });
  expect(app.shows("id:panel-entry-sync")).toBe(false);
  await app.press("id:panel-entry-api-connections");
  await app.waitFor("id:settings-base-url", { timeout: 15000 });
  await app.press("id:panel-back");
  await app.waitFor("id:panel-home", { timeout: 15000 });
  await app.press("id:panel-close");
  await app.waitFor("id:character-row-Seraphina", { timeout: 15000 });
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
  await app.waitFor("id:character-row-Seraphina", { timeout: 30000 });
  app.onPick(() => [
    {
      name: "长聊天.json",
      type: "application/json",
      data: new TextEncoder().encode(LONG_CHAT),
    },
  ]);
  await app.press("id:import-chat");
  await pickDeviceFile(app);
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
  await app.waitFor("id:character-row-Seraphina", { timeout: 30000 });
  expect(app.shows("id:compact-tabbar")).toBe(false);
  expect(app.shows("id:app-sidebar")).toBe(false);

  await app.waitFor("id:" + "chat-row-default_Seraphina - 2026-12-26@03h59m32s.jsonl", { timeout: 15000 });
  await app.press("id:" + "chat-row-default_Seraphina - 2026-12-26@03h59m32s.jsonl");
  await app.waitFor("id:message-input", { timeout: 15000 });
  const contextAction = app.layout("id:chat-context");
  const input = app.layout("id:message-input");
  expect(contextAction).not.toBeNull();
  expect(input).not.toBeNull();
  // Native navigation header clears the status bar / notch; the input clears the home indicator.
  expect(contextAction!.y).toBeGreaterThanOrEqual(47);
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

  // The software keyboard lifts the input above it.
  await app.setKeyboardHeight(300);
  await app.waitUntil(() => {
    const current = app.layout("id:message-input");
    return !!current && current.y + current.height <= 780 - 300;
  }, { timeout: 5000 });
  expect(app.layout("id:chat-context")?.y ?? 0).toBeGreaterThanOrEqual(47);
  await app.setKeyboardHeight(0);
  await app.waitUntil(() => {
    const current = app.layout("id:message-input");
    return !!current && current.y + current.height <= 780 - 34;
  }, { timeout: 5000 });

  // Management also uses a page header and system safe area.
  await app.back();
  await app.waitFor("id:character-row-Seraphina", { timeout: 15000 });
  await app.press("id:open-panel");
  await app.waitFor("id:panel-home", { timeout: 15000 });
  expect(app.layout("id:panel-home")?.y ?? 0).toBeGreaterThanOrEqual(47);
  expect(app.layout("id:panel-close")?.y ?? 0).toBeGreaterThanOrEqual(47);
});

test("native iOS navigation stack goes back from a chat to the list", async () => {
  const app = await openTestApp({ width: 420, height: 780 });
  await app.waitFor("id:character-row-Seraphina", { timeout: 30000 });
  await app.waitFor("id:" + "chat-row-default_Seraphina - 2026-12-26@03h59m32s.jsonl", { timeout: 15000 });
  await app.press("id:" + "chat-row-default_Seraphina - 2026-12-26@03h59m32s.jsonl");
  await app.waitFor("id:chat-page", { timeout: 15000 });
  await app.waitFor("id:message-input", { timeout: 15000 });
  // Navigation is owned by NavStack; no hand-drawn edge strip remains.
  expect(app.shows("id:chat-back-edge")).toBe(false);
  await app.back();
  await app.waitFor("id:chat-list-page", { timeout: 15000 });
  await app.waitFor("id:character-row-Seraphina", { timeout: 15000 });
  expect(app.shows("id:message-input")).toBe(false);
  expect(app.shows("id:open-panel")).toBe(true);
});

test("mobile secondary pages use framework stacks and native back", async () => {
  const app = await openTestApp({ width: 420, height: 780 });
  await app.waitFor("id:character-row-Seraphina", { timeout: 30000 });
  await app.press("id:open-panel");
  await app.waitFor("id:panel-home", { timeout: 15000 });
  await app.press("id:panel-entry-characters");
  await app.waitFor("id:characters-search", { timeout: 15000 });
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

  await app.press("id:library-back");
  await app.waitFor("id:panel-home", { timeout: 15000 });
  await app.press("id:panel-entry-extensions");
  await app.press("id:panel-tab-extensions-regex");
  await app.waitFor("id:regex-new", { timeout: 15000 });
  await app.press("id:regex-new");
  await app.waitFor("id:regex-name", { timeout: 15000 });
  await app.back();
  await app.waitFor("id:regex-list", { timeout: 15000 });

  await app.press("id:library-back");
  await app.waitFor("id:panel-home", { timeout: 15000 });
  await app.press("id:panel-entry-extensions");
  await app.press("id:panel-tab-extensions-quickreplies");
  await app.waitFor("id:quick-reply-new", { timeout: 15000 });
  await app.press("id:quick-reply-new");
  await app.waitFor("id:quick-reply-editor", { timeout: 15000 });
  await app.back();
  await app.waitFor("id:quick-reply-list", { timeout: 15000 });
});

test("mobile library keeps section state when returning home and switching sections", async () => {
  const app = await openTestApp({ width: 420, height: 780 });
  await app.waitFor("id:character-row-Seraphina", { timeout: 30000 });
  await app.press("id:open-panel");
  await app.waitFor("id:panel-home", { timeout: 15000 });
  await app.press("id:panel-entry-characters");
  await app.waitFor("id:characters-search", { timeout: 15000 });
  await app.type("id:characters-search", "Seraphina");
  await app.waitUntil(
    () => app.value("id:characters-search") === "Seraphina",
    { timeout: 5000 },
  );
  await app.press("id:library-back");
  await app.waitFor("id:panel-home", { timeout: 15000 });
  await app.press("id:panel-entry-worldinfo");
  await app.waitFor("id:world-import", { timeout: 15000 });
  expect(app.shows("id:characters-search")).toBe(false);
  await app.press("id:library-back");
  await app.waitFor("id:panel-home", { timeout: 15000 });
  await app.press("id:panel-entry-characters");
  await app.waitFor("id:characters-search", { timeout: 15000 });
  expect(app.value("id:characters-search")).toBe("Seraphina");
});

test("sidebar merges character navigation with sessions", async () => {
  const app = await openTestApp({ width: 1200, height: 800 });
  await app.waitFor("id:character-row-Seraphina", { timeout: 30000 });
  await app.waitFor("id:character-sessions-Seraphina", { timeout: 15000 });
  await app.waitFor("id:chat-row-default_Seraphina - 2026-12-26@03h59m32s.jsonl", {
    timeout: 15000,
  });
  expect(app.shows("id:character-switcher")).toBe(false);
  expect(app.shows("id:new-chat")).toBe(true);
  await app.press("id:open-search");
  await app.waitFor("id:search-page", { timeout: 15000 });
  await app.press("id:overlay-close");
  await app.waitFor("id:chat-sidebar", { timeout: 15000 });
});

test("context inspector only carries conversation bindings and one character entry", async () => {
  const app = await openTestApp({ width: 1200, height: 800 });
  await app.waitFor("id:character-row-Seraphina", { timeout: 30000 });
  await app.press("id:chat-context");
  await app.waitFor("id:context-character-panel", { timeout: 15000 });
  expect(app.shows("id:context-open-worldinfo")).toBe(false);
  expect(app.shows("id:context-open-settings")).toBe(false);
  await app.press("id:context-edit-character");
  await app.waitFor("id:character-detail", { timeout: 15000 });
  await app.waitFor("id:character-detail-name", { timeout: 15000 });
  expect(app.texts()).toContain("Seraphina");
  expect(app.shows("id:panel-sidebar")).toBe(true);
  await app.press("id:overlay-close");
  await app.waitFor("id:context-character-panel", { timeout: 15000 });
  expect(app.shows("id:chat-sidebar")).toBe(true);
});

test("model shortcut from chat opens the unified panel with its directory", async () => {
  const app = await openTestApp({ width: 1200, height: 800 });
  await app.waitFor("id:character-row-Seraphina", { timeout: 30000 });
  await app.press("id:configure-model");
  await app.waitFor("id:settings-model-panel", { timeout: 15000 });
  expect(app.shows("id:panel-sidebar")).toBe(true);
  expect(app.texts()).not.toContain("返回本次对话");
  await app.press("id:overlay-close");
  await app.waitFor("id:chat-sidebar", { timeout: 15000 });
  expect(app.shows("id:chat-sidebar")).toBe(true);
});

test("desktop settings shows the category sidebar and content side by side", async () => {
  const app = await openTestApp({ width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await app.press("id:open-panel");
  await app.waitFor("id:panel-sidebar", { timeout: 15000 });
  await app.press("id:panel-entry-api-connections");
  await app.waitFor("id:settings-model-panel", { timeout: 15000 });
  expect(app.shows("id:panel-sidebar")).toBe(true);
  expect(app.shows("id:panel-back")).toBe(false);
  const sidebar = app.layout("id:panel-sidebar");
  const content = app.layout("id:settings-model-panel");
  expect(sidebar).not.toBeNull();
  expect(content).not.toBeNull();
  expect(sidebar!.x).toBeLessThan(content!.x);
  await app.press("id:panel-entry-backgrounds");
  await app.waitFor("id:background-panel", { timeout: 15000 });
  expect(app.shows("id:panel-sidebar")).toBe(true);
});

test("desktop keeps chat as the root and opens management and settings above it", async () => {
  const app = await openTestApp({ width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  expect(app.shows("id:app-sidebar")).toBe(false);
  expect(app.shows("id:open-search")).toBe(true);
  expect(app.shows("id:open-panel")).toBe(true);
  expect(app.shows("id:open-panel")).toBe(true);

  await app.type("id:chat-search", "缓存");
  await app.press("id:open-panel");
  await app.waitFor("id:panel-sidebar", { timeout: 15000 });
  expect(app.shows("id:characters-search")).toBe(true);
  await app.press("id:panel-entry-worldinfo");
  await app.waitFor("id:world-import", { timeout: 15000 });
  await app.press("id:overlay-close");
  await app.press("id:open-panel");
  await app.waitFor("id:panel-sidebar", { timeout: 15000 });
  await app.press("id:panel-entry-api-connections");
  await app.waitFor("id:settings-model-panel", { timeout: 15000 });
  await app.press("id:overlay-close");
  await app.waitFor("id:chat-search", { timeout: 15000 });
  expect(app.value("id:chat-search")).toBe("缓存");
  expect(app.shows("id:panel-sidebar")).toBe(false);
});

test("narrow search chat result opens the conversation", async () => {
  const app = await openTestApp({ width: 420, height: 780 });
  await app.waitFor("id:chat-list", { timeout: 30000 });
  await app.press("id:open-search");
  await app.waitFor("id:search-page", { timeout: 10000 });
  expect(app.shows("id:search-palette")).toBe(false);
  await app.waitFor("id:search-input", { timeout: 10000 });
  await app.type("id:search-input", "forest");
  await app.press("id:search-button");
  await app.waitFor("id:search-count", { timeout: 15000 });
  await app.press("id:search-filter-chat");
  await app.waitFor("id:search-result-0", { timeout: 5000 });
  await app.press("id:search-open-0");
  await app.waitFor("id:message-input", { timeout: 15000 });
  expect(app.shows("id:chat-page")).toBe(true);
  expect(app.shows("id:search-page")).toBe(false);
});

test("viewport resizing keeps compact and wide navigation coherent", async () => {
  const row = "chat-row-default_Seraphina - 2026-12-26@03h59m32s.jsonl";
  const app = await openTestApp({ width: 1200, height: 800 });
  await app.waitFor("id:chat-list", { timeout: 30000 });

  // Wide chat -> narrow keeps the open conversation and a working back stack.
  await app.press("id:" + row);
  await app.waitFor("id:message-input", { timeout: 15000 });
  await app.setViewport(420, 780);
  await app.waitFor("id:chat-page", { timeout: 15000 });
  expect(app.shows("id:chat-list")).toBe(false);
  await app.back();
  await app.waitFor("id:chat-list", { timeout: 15000 });
  expect(app.shows("id:open-panel")).toBe(true);

  // Wide management detail -> narrow stays on detail with valid back.
  await app.setViewport(1200, 800);
  await app.press("id:open-panel");
  await app.waitFor("id:character-detail", { timeout: 15000 });
  await app.setViewport(420, 780);
  await app.waitUntil(() => app.shows("id:character-detail"), {
    timeout: 5000,
  });
  await app.back();
  await app.waitFor("id:characters-search", { timeout: 15000 });
  await app.press("id:library-back");
  await app.waitFor("id:panel-home", { timeout: 15000 });
  expect(app.shows("id:panel-home")).toBe(true);

  // Compact library home -> wide shows the selected detail again.
  await app.setViewport(1200, 800);
  await app.waitFor("id:character-detail", { timeout: 15000 });

  // Wide settings -> narrow keeps the page; back returns to the panel home.
  await app.press("id:overlay-close");
  await app.press("id:open-panel");
  await app.waitFor("id:panel-sidebar", { timeout: 15000 });
  await app.press("id:panel-entry-api-connections");
  await app.waitFor("id:settings-model-panel", { timeout: 15000 });
  await app.setViewport(420, 780);
  await app.waitUntil(() => app.shows("id:settings-model-panel"), {
    timeout: 5000,
  });
  await app.press("id:panel-back");
  await app.waitFor("id:panel-home", { timeout: 15000 });
  expect(app.shows("id:panel-entry-api-connections")).toBe(true);
});

test("desktop chat sidebar collapses and restores", async () => {
  const app = await openTestApp({ width: 1200, height: 800 });
  await app.waitFor("id:chat-sidebar", { timeout: 30000 });
  expect(app.shows("id:toggle-sidebar")).toBe(true);
  await app.press("id:toggle-sidebar");
  await app.waitUntil(() => !app.shows("id:chat-sidebar"), {
    timeout: 5000,
  });
  expect(app.shows("id:message-input")).toBe(true);
  await app.press("id:toggle-sidebar");
  await app.waitFor("id:chat-sidebar", { timeout: 5000 });
});

test("search overlay combines content search with quick jumps", async () => {
  const app = await openTestApp({ width: 1200, height: 800 });
  await app.waitFor("id:character-row-Seraphina", { timeout: 30000 });
  await app.press("id:open-search");
  await app.waitFor("id:search-commands", { timeout: 15000 });
  await app.press("id:search-command-page-library-worldinfo");
  await app.waitFor("id:world-import", { timeout: 15000 });
  expect(app.shows("id:search-page")).toBe(false);
});

test("compact direct panel entries return to the context that opened them", async () => {
  const app = await openTestApp({ width: 420, height: 780 });
  await app.waitFor("id:character-row-Seraphina", { timeout: 30000 });
  await app.waitFor("id:" + "chat-row-default_Seraphina - 2026-12-26@03h59m32s.jsonl", { timeout: 15000 });
  await app.press("id:" + "chat-row-default_Seraphina - 2026-12-26@03h59m32s.jsonl");
  await app.waitFor("id:message-input", { timeout: 15000 });
  await app.press("id:chat-context");
  await app.waitFor("id:context-character-panel", { timeout: 15000 });
  await app.press("id:context-edit-character");
  await app.waitFor("id:character-detail", { timeout: 15000 });
  await app.back();
  await app.waitFor("id:context-character-panel", { timeout: 15000 });
  expect(app.shows("id:characters-search")).toBe(false);
  expect(app.shows("id:panel-home")).toBe(false);
  await app.back();
  await app.waitFor("id:message-input", { timeout: 15000 });
  await app.back();
  await app.waitFor("id:character-row-Seraphina", { timeout: 15000 });

  await app.press("id:open-search");
  await app.waitFor("id:search-commands", { timeout: 15000 });
  await app.press("id:search-command-page-library-worldinfo");
  await app.waitFor("id:world-import", { timeout: 15000 });
  expect(app.shows("id:panel-home")).toBe(false);
  await app.press("id:library-back");
  await app.waitFor("id:search-page", { timeout: 15000 });
  await app.press("id:overlay-close");
  await app.waitFor("id:character-row-Seraphina", { timeout: 15000 });
});

test("native split-view host mounts chat sidebar and detail content", async () => {
  const app = await open("./App.tsx", {
    width: 1200,
    height: 800,
    host: { params: { isolatedTestData: true } },
  });
  await app.waitFor("id:chat-split", { timeout: 30000 });
  await app.waitFor("id:chat-sidebar-header", { timeout: 15000 });
  await app.waitFor("id:chat-sidebar", { timeout: 15000 });
  expect(app.shows("id:chat-sidebar")).toBe(true);
  expect(app.shows("id:chat-sidebar-header")).toBe(true);
  expect(app.texts()).toContain("继续上次对话");
  expect(app.texts()).toContain("Seraphina");
});
