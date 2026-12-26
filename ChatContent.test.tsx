import { expect, test } from "nsh/test";
import { openTestApp } from "./testUtils";

const TREE_CHAT = JSON.stringify({
  user_name: "User",
  chat_metadata: {},
  messages: [
    { name: "User", is_user: true, is_system: false, mes: "根消息一" },
    { name: "Seraphina", is_user: false, is_system: false, mes: "根回复二" },
  ],
});

const VISIBILITY_CHAT = JSON.stringify({
  user_name: "User",
  chat_metadata: {},
  messages: [
    { name: "User", is_user: true, is_system: false, mes: "可见问题" },
    { name: "Seraphina", is_user: false, is_system: false, mes: "将被隐藏" },
    { name: "Seraphina", is_user: false, is_system: false, mes: "仅提示词内容" },
  ],
});

async function importChat(app: Awaited<ReturnType<typeof openTestApp>>, name: string, content: string) {
  app.onPick(() => [
    {
      name,
      type: "application/json",
      data: new TextEncoder().encode(content),
    },
  ]);
  await app.press("id:import-chat");
}

async function configureLocalModel(app: Awaited<ReturnType<typeof openTestApp>>) {
  await app.press("id:nav-settings");
  await app.waitFor("id:settings-panel", { timeout: 15000 });
  await app.press("id:settings-entry-model");
  await app.waitFor("id:settings-model-panel", { timeout: 15000 });
  await app.clear("id:settings-base-url");
  await app.type("id:settings-base-url", "http://127.0.0.1:9/v1");
  await app.clear("id:settings-model");
  await app.type("id:settings-model", "demo-model");
  await app.press("id:save-settings");
  await app.waitFor("text:设置已保存", { timeout: 15000 });
  await app.press("id:nav-chat");
  await app.waitFor("id:message-input", { timeout: 15000 });
}

test("chat branch tree shows nesting, breadcrumb, search path and delete modes", async () => {
  const app = await openTestApp({ width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await importChat(app, "树源.json", TREE_CHAT);
  await app.waitFor("id:chat-row-树源.jsonl", { timeout: 15000 });
  await app.waitFor("id:message-more-0", { timeout: 15000 });

  await app.press("id:message-more-0");
  await app.press("id:branch-message-0");
  await app.waitFor("id:chat-row-树源 分支.jsonl", { timeout: 15000 });
  await app.waitFor("id:chat-breadcrumb", { timeout: 15000 });
  await app.waitFor("id:chat-breadcrumb-0", { timeout: 15000 });
  await app.waitFor("id:chat-breadcrumb-1", { timeout: 15000 });

  await app.type("id:chat-search", "根消息一");
  await app.waitFor("id:chat-path-树源 分支.jsonl", { timeout: 15000 });
  await app.clear("id:chat-search");

  await app.waitFor("id:chat-toggle-树源.jsonl", { timeout: 15000 });
  await app.press("id:chat-toggle-树源.jsonl");
  await app.waitUntil(() => !app.shows("id:chat-row-树源 分支.jsonl"), {
    timeout: 15000,
  });
  await app.press("id:chat-toggle-树源.jsonl");
  await app.waitFor("id:chat-row-树源 分支.jsonl", { timeout: 15000 });

  await app.press("id:chat-breadcrumb-0");
  await app.waitFor("id:message-more-1", { timeout: 15000 });
  await app.press("id:message-more-0");
  await app.press("id:branch-message-0");
  await app.waitFor("id:chat-row-树源 分支 (2).jsonl", {
    timeout: 15000,
  });
  await app.press("id:chat-breadcrumb-0");
  await app.waitFor("id:chat-child-count-树源.jsonl", { timeout: 15000 });
  expect(
    app.texts().some((text) => text.includes("子分支 2")),
  ).toBe(true);

  await app.press("id:chat-more");
  await app.press("id:delete-chat");
  await app.waitFor("id:confirm-delete-chat", { timeout: 15000 });
  await app.waitFor("id:confirm-delete-chat-tree", { timeout: 15000 });
  await app.press("id:confirm-delete-chat");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("已删除分支，子分支已上移")),
    { timeout: 15000 },
  );
  await app.waitUntil(() => !app.shows("id:chat-row-树源.jsonl"), {
    timeout: 15000,
  });
  await app.waitFor("id:chat-row-树源 分支.jsonl", { timeout: 15000 });
  await app.waitFor("id:chat-row-树源 分支 (2).jsonl", {
    timeout: 15000,
  });

  await app.press("id:chat-row-树源 分支.jsonl");
  await app.waitFor("id:message-more-0", { timeout: 15000 });
  await app.press("id:message-more-0");
  await app.press("id:branch-message-0");
  await app.waitFor("id:chat-row-树源 分支 分支.jsonl", {
    timeout: 15000,
  });
  await app.press("id:chat-breadcrumb-0");
  await app.waitFor("id:chat-child-count-树源 分支.jsonl", {
    timeout: 15000,
  });
  await app.press("id:chat-more");
  await app.press("id:delete-chat");
  await app.waitFor("id:confirm-delete-chat-tree", { timeout: 15000 });
  await app.press("id:confirm-delete-chat-tree");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("已删除分支树")),
    { timeout: 15000 },
  );
  await app.waitUntil(
    () =>
      !app.shows("id:chat-row-树源 分支.jsonl") &&
      !app.shows("id:chat-row-树源 分支 分支.jsonl"),
    { timeout: 15000 },
  );
});

test("message visibility marks, hides, reveals and exports TXT", async () => {
  const app = await openTestApp({ width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await importChat(app, "可见性.json", VISIBILITY_CHAT);
  await app.waitFor("id:chat-row-可见性.jsonl", { timeout: 15000 });
  await app.waitFor("text:将被隐藏", { timeout: 15000 });

  await app.press("id:message-more-1");
  await app.press("id:visibility-hidden-1");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("消息已隐藏")),
    { timeout: 15000 },
  );
  await app.waitFor("id:chat-input-actions", { timeout: 15000 });
  await app.waitUntil(() => !app.shows("text:将被隐藏"), { timeout: 15000 });

  await app.press("id:chat-input-actions");
  await app.waitFor("id:input-action-hidden", { timeout: 15000 });
  await app.press("id:input-action-hidden");
  await app.waitFor("text:将被隐藏", { timeout: 15000 });
  await app.waitFor("id:message-visibility-1", { timeout: 15000 });

  await app.press("id:message-more-2");
  await app.press("id:visibility-prompt-only-2");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("消息已设为仅提示词")),
    { timeout: 15000 },
  );
  await app.waitFor("id:message-visibility-2", { timeout: 15000 });
  expect(
    app.texts().some((text) => text.includes("仅提示词")),
  ).toBe(true);

  await app.press("id:chat-more");
  await app.press("id:export-chat-txt");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("聊天 TXT 已导出到剪贴板")),
    { timeout: 15000 },
  );
  const exported = app.clipboard() ?? "";
  expect(exported.includes("可见问题")).toBe(true);
  expect(exported.includes("[隐藏] Seraphina: 将被隐藏")).toBe(true);
  expect(exported.includes("[仅提示词] Seraphina: 仅提示词内容")).toBe(true);

  await app.press("id:message-more-1");
  await app.press("id:visibility-visible-1");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("消息已恢复显示")),
    { timeout: 15000 },
  );
  await app.waitUntil(() => !app.shows("id:message-visibility-1"), {
    timeout: 15000,
  });

  await app.press("id:chat-input-actions");
  await app.waitFor("id:input-action-hidden", { timeout: 15000 });
  await app.press("id:input-action-hidden");
  await app.waitUntil(() => !app.shows("text:仅提示词内容"), {
    timeout: 15000,
  });
});

test("chat quick actions are wired and require model configuration", async () => {
  const app = await openTestApp({ width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await app.waitFor("id:chat-input-actions", { timeout: 15000 });
  await app.press("id:chat-input-actions");
  await app.waitFor("id:input-action-continue", { timeout: 15000 });
  await app.press("id:input-action-continue");
  await app.waitFor("id:settings-model-panel", { timeout: 15000 });
  await app.press("id:nav-chat");
  await app.waitFor("id:message-input", { timeout: 15000 });

  await app.press("id:chat-input-actions");
  await app.waitFor("id:input-action-impersonate", { timeout: 15000 });
  await app.press("id:input-action-impersonate");
  await app.waitFor("id:settings-model-panel", { timeout: 15000 });
  await app.press("id:nav-chat");
  await app.waitFor("id:message-input", { timeout: 15000 });

  await app.press("id:chat-input-actions");
  await app.waitFor("id:input-action-nudge", { timeout: 15000 });
  await app.press("id:input-action-nudge");
  await app.waitFor("id:settings-model-panel", { timeout: 15000 });
});
