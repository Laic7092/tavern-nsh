import { expect, test } from "nsh/test";
import { openTestApp, pickDeviceFile } from "./testUtils";

const DEPTH_CHAT = JSON.stringify({
  user_name: "User",
  chat_metadata: {},
  messages: [
    { name: "User", is_user: true, is_system: false, mes: "第一问" },
    {
      name: "Seraphina",
      is_user: false,
      is_system: false,
      mes: "雾港秘闻藏在钟楼",
    },
    { name: "User", is_user: true, is_system: false, mes: "第二问" },
    { name: "Seraphina", is_user: false, is_system: false, mes: "终点回声" },
  ],
});

test("chat sidebar searches message content and shows snippets", async () => {
  const app = await openTestApp( { width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  app.onPick(() => [
    {
      name: "星河会话.json",
      type: "application/json",
      data: new TextEncoder().encode(DEPTH_CHAT),
    },
  ]);
  await app.press("id:import-chat");
  await pickDeviceFile(app);
  await app.waitFor("id:chat-row-星河会话.jsonl", { timeout: 15000 });
  await app.waitFor("text:雾港秘闻藏在钟楼", { timeout: 15000 });
  await app.type("id:chat-search", "钟楼");
  await app.waitFor("id:chat-snippet-星河会话.jsonl", { timeout: 15000 });
  expect(app.texts()).toContain("雾港秘闻藏在钟楼");
  await app.clear("id:chat-search");
  await app.type("id:chat-search", "不存在的关键词");
  await app.waitFor("text:没有匹配的聊天", { timeout: 15000 });
  await app.clear("id:chat-search");
  await app.waitFor("id:chat-row-星河会话.jsonl", { timeout: 15000 });
});

test("chat message branch and delete undo", async () => {
  const app = await openTestApp( { width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  app.onPick(() => [
    {
      name: "分支源会话.json",
      type: "application/json",
      data: new TextEncoder().encode(DEPTH_CHAT),
    },
  ]);
  await app.press("id:import-chat");
  await pickDeviceFile(app);
  await app.waitFor("id:message-more-3", { timeout: 15000 });
  await app.press("id:message-more-1");
  await app.press("id:branch-message-1");
  await app.waitFor("id:chat-row-分支源会话 分支.jsonl", { timeout: 15000 });
  await app.waitUntil(
    () =>
      app.texts().some((text) => text.includes("已创建分支：分支源会话 分支.jsonl")),
    { timeout: 15000 },
  );
  await app.waitUntil(() => !app.shows("id:message-more-2"), { timeout: 15000 });
  await app.waitFor("id:message-more-1", { timeout: 15000 });
  expect(app.shows("id:message-more-0")).toBe(true);

  await app.press("id:message-more-1");
  await app.press("id:delete-message-1");
  await app.waitUntil(() => !app.shows("id:message-more-1"), { timeout: 15000 });
  await app.waitFor("id:undo-delete-message", { timeout: 15000 });
  await app.press("id:undo-delete-message");
  await app.waitFor("id:message-more-1", { timeout: 15000 });
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("已恢复消息")),
    { timeout: 15000 },
  );
  await app.press("id:message-more-1");
  await app.press("id:delete-message-1");
  await app.waitFor("id:dismiss-delete-undo", { timeout: 15000 });
  await app.press("id:dismiss-delete-undo");
  await app.waitUntil(() => !app.shows("id:undo-delete-bar"), {
    timeout: 15000,
  });
});

test("chat context token usage and budget warning", async () => {
  const app = await openTestApp( { width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await app.press("id:chat-context");
  await app.waitFor("id:context-usage", { timeout: 15000 });
  await app.waitUntil(
    () =>
      app
        .texts()
        .some(
          (text) =>
            text.includes("上下文 ≈") &&
            text.includes("tokens") &&
            text.includes("条消息"),
        ),
    { timeout: 15000 },
  );
  const huge = "字".repeat(8500);
  const document = JSON.stringify({
    user_name: "User",
    chat_metadata: {},
    messages: [
      { name: "Seraphina", is_user: false, is_system: false, mes: huge },
      { name: "User", is_user: true, is_system: false, mes: "继续" },
    ],
  });
  app.onPick(() => [
    {
      name: "长篇会话.json",
      type: "application/json",
      data: new TextEncoder().encode(document),
    },
  ]);
  await app.press("id:import-chat");
  await pickDeviceFile(app);
  await app.waitFor("id:chat-row-长篇会话.jsonl", { timeout: 15000 });
  await app.press("id:chat-context");
  await app.waitFor("id:context-warning", { timeout: 15000 });
  expect(
    app
      .texts()
      .some(
        (text) => text.includes("超出预算") && text.includes("1 条较早历史"),
      ),
  ).toBe(true);
});
