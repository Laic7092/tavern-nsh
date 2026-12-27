import { expect, test } from "nsh/test";
import { openTestApp, pickDeviceFile } from "./testUtils";

const SWIPE_CHAT = [
  JSON.stringify({
    character_name: "default_Seraphina",
    user_name: "User",
    create_date: "2026-12-26@04h00m00s",
    chat_metadata: { chat_id_hash: 12345 },
  }),
  JSON.stringify({
    name: "default_Seraphina",
    is_user: false,
    is_system: false,
    send_date: "December 26, 2026 4:00am",
    mes: "候选一",
    extra: {
      swipe_id: 0,
      swipes: ["候选一", "候选二"],
      swipe_info: [{}, {}],
    },
  }),
].join("\n");

test("chat swipes import, switch, edit, delete and duplicate", async () => {
  const app = await openTestApp( { width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await app.waitFor("id:import-chat", { timeout: 15000 });
  app.onPick(() => [
    {
      name: "swipes.jsonl",
      type: "application/json",
      data: new TextEncoder().encode(SWIPE_CHAT),
    },
  ]);
  await app.press("id:import-chat");
  await pickDeviceFile(app);
  await app.waitFor("id:chat-row-swipes.jsonl", { timeout: 15000 });
  await app.waitFor("text:候选一", { timeout: 15000 });
  await app.waitFor("id:swipe-indicator-0", { timeout: 15000 });
  expect(app.texts()).toContain("1/2");

  await app.press("id:swipe-next-0");
  await app.waitFor("text:候选二", { timeout: 15000 });
  await app.waitFor("text:2/2", { timeout: 15000 });

  await app.press("id:message-more-0");
  await app.press("id:edit-message-0");
  await app.waitFor("id:message-edit-input");
  await app.clear("id:message-edit-input");
  await app.type("id:message-edit-input", "修改后的候选二");
  await app.press("id:save-message-edit");
  await app.waitFor("text:修改后的候选二", { timeout: 15000 });
  await app.press("id:swipe-prev-0");
  await app.waitFor("text:候选一", { timeout: 15000 });
  await app.press("id:swipe-next-0");
  await app.waitFor("text:修改后的候选二", { timeout: 15000 });

  await app.press("id:message-more-0");
  await app.press("id:delete-swipe-0");
  await app.waitUntil(() => !app.shows("id:swipe-indicator-0"), { timeout: 15000 });
  await app.waitFor("text:候选一", { timeout: 15000 });
  expect(app.texts()).toContain("候选回复已删除");

  await app.press("id:chat-more");
  await app.press("id:duplicate-chat");
  await app.waitFor("id:chat-row-swipes 副本.jsonl", { timeout: 15000 });
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("已复制聊天：swipes 副本.jsonl")),
    { timeout: 15000 },
  );
  expect(app.texts()).toContain("候选一");

  await app.press("id:chat-more");
  await app.press("id:export-chat");
  await app.waitFor("text:聊天已导出到剪贴板", { timeout: 15000 });
});

test("chat export and import JSON object format", async () => {
  const app = await openTestApp( { width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  const document = JSON.stringify({
    user_name: "旅人",
    chat_metadata: {},
    messages: [
      { name: "User", is_user: true, is_system: false, mes: "你好" },
      { name: "Seraphina", is_user: false, is_system: false, mes: "欢迎回来" },
    ],
  });
  app.onPick(() => [
    {
      name: "bundle.json",
      type: "application/json",
      data: new TextEncoder().encode(document),
    },
  ]);
  await app.press("id:import-chat");
  await pickDeviceFile(app);
  await app.waitFor("id:chat-row-bundle.jsonl", { timeout: 15000 });
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("已导入聊天")),
    { timeout: 15000 },
  );
  await app.waitFor("text:欢迎回来", { timeout: 15000 });
  await app.waitFor("text:你好", { timeout: 15000 });
  await app.press("id:chat-more");
  await app.press("id:rename-chat");
  await app.waitFor("id:rename-chat-input");
  await app.clear("id:rename-chat-input");
  await app.type("id:rename-chat-input", "导入会话");
  await app.press("id:save-rename-chat");
  await app.waitFor("id:chat-row-导入会话.jsonl", { timeout: 15000 });
  await app.waitFor("text:聊天已重命名", { timeout: 15000 });
});
