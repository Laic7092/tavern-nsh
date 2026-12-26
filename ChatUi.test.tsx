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
  await app.waitFor("id:chat-manager-panel", { timeout: 15000 });
  const panel = app.layout("id:chat-manager-panel");
  expect(panel).not.toBeNull();
  expect(panel!.x).toBeGreaterThan(100);
  expect(Math.abs(panel!.x + panel!.width / 2 - 600)).toBeLessThan(80);
  expect(panel!.y).toBeGreaterThan(0);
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

const CONTEXT_CHAT = JSON.stringify({
  user_name: "User",
  chat_metadata: {},
  messages: [
    { name: "User", is_user: true, is_system: false, mes: "右键问题" },
    { name: "Seraphina", is_user: false, is_system: false, mes: "右键回复" },
  ],
});

test("chat list rows open a right-click context menu", async () => {
  const app = await openTestApp({ width: 1200, height: 800, platform: "linux" });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  app.onPick(() => [
    {
      name: "右键盘.json",
      type: "application/json",
      data: new TextEncoder().encode(CONTEXT_CHAT),
    },
  ]);
  await app.press("id:import-chat");
  await app.waitFor("id:chat-row-右键盘.jsonl", { timeout: 15000 });

  await app.rightClick("id:chat-row-右键盘.jsonl");
  await app.waitFor("id:chat-menu-rename-右键盘.jsonl", { timeout: 5000 });
  await app.press("id:chat-menu-rename-右键盘.jsonl");
  await app.waitFor("id:chat-manager-dialog", { timeout: 15000 });
  await app.waitFor("id:rename-chat-input", { timeout: 15000 });
  expect(app.value("id:rename-chat-input")).toBe("右键盘");
  await app.press("id:cancel-rename-chat");
  await app.press("id:close-chat-manager");
  await app.waitUntil(() => !app.shows("id:chat-manager-dialog"), {
    timeout: 15000,
  });

  await app.rightClick("id:chat-row-右键盘.jsonl");
  await app.waitFor("id:chat-menu-delete-右键盘.jsonl", { timeout: 5000 });
  await app.press("id:chat-menu-delete-右键盘.jsonl");
  await app.waitFor("id:confirm-delete-chat", { timeout: 15000 });
  await app.press("id:cancel-delete-chat");
  await app.press("id:close-chat-manager");
});
