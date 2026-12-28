import { expect, test } from "nsh/test";
import { openTestApp, pickDeviceFile } from "./testUtils";

const CHECKPOINT_CHAT = JSON.stringify({
  user_name: "User",
  chat_metadata: {},
  messages: [
    { name: "User", is_user: true, is_system: false, mes: "起点消息" },
    { name: "Seraphina", is_user: false, is_system: false, mes: "终点消息" },
  ],
});

const FOUR_MESSAGE_CHAT = JSON.stringify({
  user_name: "User",
  chat_metadata: {},
  messages: [
    { name: "User", is_user: true, is_system: false, mes: "旧消息甲" },
    { name: "Seraphina", is_user: false, is_system: false, mes: "旧消息乙" },
    { name: "User", is_user: true, is_system: false, mes: "最近消息丙" },
    { name: "Seraphina", is_user: false, is_system: false, mes: "最近消息丁" },
  ],
});

const WORLD_JSON = JSON.stringify({
  entries: {
    "0": {
      uid: 0,
      key: ["遗迹"],
      comment: "导出条目",
      content: "世界书导出测试内容：薄雾中的遗迹。",
      constant: false,
      order: 100,
    },
  },
});

const CHARACTER_WITH_GREETING = JSON.stringify({
  spec: "chara_card_v2",
  spec_version: "2.0",
  data: {
    name: "开场测试",
    description: "测试角色",
    personality: "",
    scenario: "",
    first_mes: "基础开场",
    mes_example: "",
    creator_notes: "",
    system_prompt: "",
    post_history_instructions: "",
    alternate_greetings: ["旧备选开场"],
    tags: ["奇幻", "测试"],
    creator: "tester",
    character_version: "1.0",
    extensions: {},
  },
});

function characterCard(name: string, tags: string[]) {
  return JSON.stringify({
    spec: "chara_card_v2",
    spec_version: "2.0",
    data: {
      name,
      description: `${name} 简介`,
      personality: "",
      scenario: "",
      first_mes: `${name} 开场`,
      mes_example: "",
      creator_notes: "",
      system_prompt: "",
      post_history_instructions: "",
      alternate_greetings: [],
      tags,
      creator: "tester",
      character_version: "1.0",
      extensions: {},
    },
  });
}

async function importChat(
  app: Awaited<ReturnType<typeof openTestApp>>,
  name: string,
  content: string,
) {
  app.onPick(() => [
    {
      name,
      type: "application/json",
      data: new TextEncoder().encode(content),
    },
  ]);
  await app.press("id:import-chat");
  await pickDeviceFile(app);
}

test("checkpoints save, restore with backup and delete", async () => {
  const app = await openTestApp({ width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await importChat(app, "检查点源.json", CHECKPOINT_CHAT);
  await app.waitFor("text:终点消息", { timeout: 15000 });
  await app.waitFor("id:message-more-1", { timeout: 15000 });

  await app.press("id:chat-more");
  await app.waitFor("id:open-checkpoints");
  await app.press("id:open-checkpoints");
  await app.waitFor("id:checkpoints-dialog");
  await app.type("id:checkpoint-name-input", "存档A");
  await app.press("id:save-checkpoint");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("检查点已保存")),
    { timeout: 15000 },
  );
  await app.waitFor("text:存档A", { timeout: 15000 });
  await app.press("id:close-checkpoints");
  await app.waitUntil(() => !app.shows("id:checkpoints-dialog"), {
    timeout: 15000,
  });

  await app.press("id:message-more-1");
  await app.waitFor("id:delete-message-1");
  await app.press("id:delete-message-1");
  await app.waitUntil(
    () => !app.texts().some((text) => text.includes("终点消息")),
    { timeout: 15000 },
  );

  await app.press("id:chat-more");
  await app.waitFor("id:open-checkpoints");
  await app.press("id:open-checkpoints");
  await app.waitFor("id:checkpoint-row-0");
  await app.press("id:restore-checkpoint-0");
  await app.waitFor("id:confirm-restore-checkpoint-0");
  await app.press("id:confirm-restore-checkpoint-0");
  await app.waitUntil(
    () =>
      app.texts().some((text) => text.includes("已恢复检查点")) &&
      app.texts().some((text) => text.includes("终点消息")),
    { timeout: 15000 },
  );
  await app.waitUntil(() => !app.shows("id:checkpoints-dialog"), {
    timeout: 15000,
  });

  await app.press("id:chat-more");
  await app.waitFor("id:open-checkpoints");
  await app.press("id:open-checkpoints");
  await app.waitFor("id:checkpoint-row-1");
  expect(app.texts().some((text) => text.includes("恢复前自动备份"))).toBe(
    true,
  );
  await app.press("id:delete-checkpoint-1");
  await app.waitUntil(
    () => !app.texts().some((text) => text.includes("存档A")),
    { timeout: 15000 },
  );
  await app.press("id:close-checkpoints");
});

test("prompt modules configure author note, context template, instruct mode and stop strings", async () => {
  const app = await openTestApp({ width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await importChat(app, "模块预览.json", FOUR_MESSAGE_CHAT);
  await app.waitFor("text:最近消息丁", { timeout: 15000 });

  await app.press("id:open-panel");
  await app.press("id:panel-entry-ai-format");
  await app.waitFor("id:prompt-panel", { timeout: 15000 });
  await app.press("id:toggle-prompt-modules");
  await app.waitFor("id:prompt-modules-panel", { timeout: 15000 });

  await app.press("id:prompt-author-note-enabled");
  await app.type("id:prompt-author-note-content", "作者注记：雾港密信");
  await app.press("id:prompt-author-note-role-user");
  await app.clear("id:prompt-author-note-depth");
  await app.type("id:prompt-author-note-depth", "1");

  await app.press("id:prompt-context-template-enabled");
  await app.type("id:prompt-context-template-max-messages", "2");

  await app.press("id:prompt-instruct-enabled");
  await app.clear("id:prompt-instruct-user-sequence");
  await app.type("id:prompt-instruct-user-sequence", "USER[{{name}}]{{content}}");
  await app.clear("id:prompt-instruct-user-name");
  await app.type("id:prompt-instruct-user-name", "旅人");

  await app.clear("id:prompt-utility-continue");
  await app.type("id:prompt-utility-continue", "自定义续写指令");
  await app.type("id:prompt-stop-strings", "STOP\nEND");
  await app.press("id:save-prompt-modules");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("提示词模块设置已保存")),
    { timeout: 15000 },
  );

  await app.press("id:toggle-prompt-preview");
  await app.press("id:prompt-preview-button");
  await app.waitFor("id:prompt-preview-panel", { timeout: 15000 });
  await app.waitUntil(
    () =>
      app.texts().some((text) => text.includes("作者注记：雾港密信")) &&
      app.texts().some((text) => text.includes("USER[旅人]")) &&
      app.texts().some((text) => text.includes("最近消息丙")) &&
      app.texts().some((text) => text.includes("最近消息丁")),
    { timeout: 15000 },
  );
  expect(app.texts().some((text) => text.includes("旧消息甲"))).toBe(false);
  expect(app.texts().some((text) => text.includes("旧消息乙"))).toBe(false);

  await app.press("id:overlay-close");
  await app.press("id:open-panel");
  await app.press("id:panel-entry-ai-format");
  await app.waitFor("id:prompt-panel", { timeout: 15000 });
  if (!app.shows("id:prompt-modules-panel")) {
    await app.press("id:toggle-prompt-modules");
  }
  await app.waitFor("id:prompt-modules-panel", { timeout: 15000 });
  expect(app.value("id:prompt-utility-continue")).toBe("自定义续写指令");
  expect(app.value("id:prompt-stop-strings")).toBe("STOP\nEND");
});

test("chat summary manual edit, injection and clear with graceful no-model error", async () => {
  const app = await openTestApp({ width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await app.press("id:chat-context");
  await app.waitFor("id:chat-summary-panel", { timeout: 15000 });
  await app.press("id:summary-generate");
  await app.waitUntil(
    () =>
      app.texts().some((text) => text.includes("请先在设置中配置模型接口")),
    { timeout: 15000 },
  );

  await app.press("id:summary-edit");
  await app.waitFor("id:summary-edit-input");
  await app.type("id:summary-edit-input", "摘要：主角在图书馆找到密信");
  await app.press("id:save-summary");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("摘要已保存")),
    { timeout: 15000 },
  );
  await app.waitUntil(
    () =>
      app
        .texts()
        .some((text) => text.includes("摘要：主角在图书馆找到密信")),
    { timeout: 15000 },
  );

  await app.press("id:prompt-preview-button");
  await app.waitFor("id:prompt-preview-panel", { timeout: 15000 });
  await app.waitUntil(
    () =>
      app
        .texts()
        .some((text) => text.includes("摘要：主角在图书馆找到密信")),
    { timeout: 15000 },
  );

  await app.press("id:summary-clear");
  await app.waitFor("id:confirm-clear-summary");
  await app.press("id:confirm-clear-summary");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("摘要已清除")),
    { timeout: 15000 },
  );
  await app.press("id:prompt-preview-button");
  await app.waitUntil(
    () =>
      !app.texts().some((text) => text.includes("摘要：主角在图书馆找到密信")),
    { timeout: 15000 },
  );
});

test("slash commands, variables and quick-reply scripts execute", async () => {
  const app = await openTestApp({ width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await importChat(app, "命令会话.json", CHECKPOINT_CHAT);
  await app.waitFor("text:终点消息", { timeout: 15000 });

  await app.type("id:message-input", "/help");
  await app.press("id:send-button");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("/send")),
    { timeout: 15000 },
  );

  await app.type("id:message-input", "/sys 系统旁白");
  await app.press("id:send-button");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("系统旁白")),
    { timeout: 15000 },
  );

  await app.type("id:message-input", "/setvar hero 阿明");
  await app.press("id:send-button");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("变量已设置：hero=阿明")),
    { timeout: 15000 },
  );

  await app.type("id:message-input", "/getvar hero");
  await app.press("id:send-button");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("变量 hero=阿明")),
    { timeout: 15000 },
  );

  await app.type("id:message-input", "/roll 1");
  await app.press("id:send-button");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("掷骰结果：1")),
    { timeout: 15000 },
  );

  await app.type("id:message-input", "/pass 你好 {{getvar::hero}}");
  await app.press("id:send-button");
  await app.waitUntil(() => app.value("id:message-input") === "你好 阿明", {
    timeout: 15000,
  });

  await app.press("id:open-panel");
  await app.press("id:panel-entry-extensions");
  await app.press("id:panel-tab-extensions-quickreplies");
  await app.waitFor("id:quick-reply-new", { timeout: 15000 });
  await app.press("id:quick-reply-new");
  await app.waitFor("id:quick-reply-editor");
  await app.clear("id:quick-reply-set-name");
  await app.type("id:quick-reply-set-name", "脚本集");
  await app.type("id:quick-reply-label-0", "执行脚本");
  await app.type(
    "id:quick-reply-message-0",
    "/setvar hero 旅人\n/pass 脚本变量={{getvar::hero}}",
  );
  await app.waitFor("id:quick-reply-set-脚本集", { timeout: 15000 });
  await app.press("id:overlay-close");
  await app.press("id:chat-input-actions");
  await app.press("id:input-action-quickreplies");
  await app.waitFor("id:composer-quick-reply-脚本集-1", { timeout: 15000 });
  await app.press("id:composer-quick-reply-脚本集-1");
  await app.waitUntil(() => app.value("id:message-input") === "脚本变量=旅人", {
    timeout: 15000,
  });
});

test("world book export, alternate greetings editing and character favorites/filter/sort", async () => {
  const app = await openTestApp({ width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });

  app.onPick(() => [
    {
      name: "ExportLore.json",
      type: "application/json",
      data: new TextEncoder().encode(WORLD_JSON),
    },
  ]);
  await app.press("id:open-panel");
  await app.press("id:panel-entry-worldinfo");
  await app.waitFor("id:world-import", { timeout: 15000 });
  await app.press("id:world-import");
  await pickDeviceFile(app);
  await app.waitFor("id:world-book-ExportLore", { timeout: 15000 });
  await app.waitFor("id:world-detail-more", { timeout: 15000 });
  await app.press("id:world-detail-more");
  await app.waitFor("id:export-world");
  await app.press("id:export-world");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("世界书已导出到剪贴板")),
    { timeout: 15000 },
  );
  const exportedWorld = app.clipboard() ?? "";
  expect(exportedWorld.includes("世界书导出测试内容")).toBe(true);

  await app.press("id:panel-entry-characters");
  await app.waitFor("id:characters-import", { timeout: 15000 });
  const greetingCard = CHARACTER_WITH_GREETING;
  const alphaCard = characterCard("Alpha", ["奇幻"]);
  const betaCard = characterCard("Beta", ["科幻"]);
  let pickQueue = [greetingCard, alphaCard, betaCard];
  app.onPick(() => {
    const next = pickQueue.shift() ?? greetingCard;
    return [
      {
        name: `${pickQueue.length}.json`,
        type: "application/json",
        data: new TextEncoder().encode(next),
      },
    ];
  });
  await app.press("id:characters-import");
  await pickDeviceFile(app);
  await app.waitFor("text:开场测试", { timeout: 15000 });
  await app.press("id:characters-import");
  await pickDeviceFile(app);
  await app.waitFor("id:character-list-row-Alpha", { timeout: 15000 });
  await app.press("id:characters-import");
  await pickDeviceFile(app);
  await app.waitFor("id:character-list-row-Beta", { timeout: 15000 });

  await app.press("id:character-list-row-开场测试");
  await app.waitFor("id:character-detail", { timeout: 15000 });
  await app.press("id:edit-character");
  await app.waitFor("id:character-edit-form", { timeout: 15000 });
  expect(app.value("id:character-edit-alt-greeting-0")).toBe("旧备选开场");
  await app.clear("id:character-edit-alt-greeting-0");
  await app.type("id:character-edit-alt-greeting-0", "修改后备选");
  await app.press("id:character-add-alt-greeting");
  await app.waitFor("id:character-edit-alt-greeting-1", { timeout: 15000 });
  await app.type("id:character-edit-alt-greeting-1", "新增备选");
  await app.press("id:save-character");
  await app.waitUntil(
    () =>
      app.texts().some((text) => text.includes("修改后备选")) &&
      app.texts().some((text) => text.includes("新增备选")),
    { timeout: 15000 },
  );
  await app.press("id:edit-character");
  await app.waitFor("id:character-edit-alt-greeting-1", { timeout: 15000 });
  await app.press("id:character-remove-alt-greeting-1");
  await app.waitUntil(
    () => !app.shows("id:character-remove-alt-greeting-1"),
    { timeout: 15000 },
  );
  await app.press("id:save-character");
  await app.waitUntil(
    () =>
      app.texts().some((text) => text.includes("修改后备选")) &&
      !app.texts().some((text) => text.includes("新增备选")),
    { timeout: 15000 },
  );

  await app.press("id:character-favorite-Beta");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("已收藏角色：Beta")),
    { timeout: 15000 },
  );

  await app.press("id:characters-tag-filter");
  await app.waitFor("role:option[奇幻]", { timeout: 15000 });
  await app.press("role:option[奇幻]");
  await app.waitUntil(() => !app.shows("id:character-list-row-Beta"), {
    timeout: 15000,
  });
  expect(app.shows("id:character-list-row-Alpha")).toBe(true);

  await app.press("id:characters-tag-filter");
  await app.waitFor("role:option[全部标签]", { timeout: 15000 });
  await app.press("role:option[全部标签]");
  await app.waitFor("id:character-list-row-Beta", { timeout: 15000 });

  await app.press("id:characters-sort");
  await app.waitFor("role:option[收藏优先]", { timeout: 15000 });
  await app.press("role:option[收藏优先]");
  await app.waitUntil(() => {
    const beta = app.layout("id:character-list-row-Beta");
    const alpha = app.layout("id:character-list-row-Alpha");
    return !!beta && !!alpha && beta.y < alpha.y;
  }, { timeout: 15000 });
});
