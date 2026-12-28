import { expect, test } from "nsh/test";
import { openTestApp, pickDeviceFile } from "./testUtils";

const COMPANION_CARD = JSON.stringify({
  spec: "chara_card_v2",
  spec_version: "2.0",
  data: {
    name: "伙伴",
    description: "群聊中的第二位角色。",
    personality: "活泼",
    scenario: "图书馆",
    first_mes: "伙伴来啦！",
    mes_example: "",
    creator_notes: "",
    system_prompt: "",
    post_history_instructions: "",
    alternate_greetings: [],
    tags: [],
    creator: "tester",
    character_version: "1.0",
    extensions: {},
  },
});

async function configureModel(app: Awaited<ReturnType<typeof openTestApp>>) {
  await app.press("id:open-panel");
  await app.waitFor("id:panel-sidebar", { timeout: 15000 });
  await app.press("id:panel-entry-api-connections");
  await app.waitFor("id:settings-model-panel", { timeout: 15000 });
  await app.press("id:settings-provider-select");
  await app.waitFor("role:option[自定义接口]", { timeout: 15000 });
  await app.press("role:option[自定义接口]");
  await app.clear("id:settings-base-url");
  await app.type("id:settings-base-url", "http://127.0.0.1:9/v1");
  await app.clear("id:settings-model");
  await app.type("id:settings-model", "demo-model");
  await app.press("id:save-settings");
  await app.waitFor("text:设置已保存", { timeout: 15000 });
  await app.press("id:overlay-close");
  await app.waitFor("id:message-input", { timeout: 15000 });
}

test("groups can be created, edited, started and send messages", async () => {
  const app = await openTestApp({ width: 1200, height: 900 });
  app.onDialog(() => "删除");
  await app.waitFor("text:Seraphina", { timeout: 30000 });

  app.onPick(() => [
    {
      name: "伙伴.json",
      type: "application/json",
      data: new TextEncoder().encode(COMPANION_CARD),
    },
  ]);
  await app.press("id:open-panel");
  await app.press("id:panel-entry-characters");
  await app.waitFor("id:characters-import", { timeout: 15000 });
  await app.press("id:characters-import");
  await pickDeviceFile(app);
  await app.waitFor("text:伙伴", { timeout: 15000 });

  await app.press("id:overlay-close");
  await configureModel(app);

  await app.press("id:open-panel");
  await app.press("id:panel-entry-characters");
  await app.press("id:panel-tab-characters-groups");
  await app.waitFor("id:groups-panel", { timeout: 15000 });
  await app.press("id:group-new");
  await app.waitFor("id:group-name", { timeout: 15000 });
  await app.type("id:group-name", "测试群聊");
  await app.type("id:group-greeting", "大家好，{{user}}");
  await app.press("id:group-member-add-default_Seraphina");
  await app.waitFor("id:group-member-default_Seraphina", { timeout: 15000 });
  await app.press("id:group-member-add-伙伴");
  await app.waitFor("id:group-member-伙伴", { timeout: 15000 });
  await app.press("id:group-member-more-伙伴");
  await app.waitFor("id:group-member-mute-伙伴", { timeout: 15000 });
  await app.press("id:group-member-mute-伙伴");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("（静音）")),
    { timeout: 15000 },
  );
  await app.press("id:group-member-more-伙伴");
  await app.waitFor("id:group-member-mute-伙伴", { timeout: 15000 });
  await app.press("id:group-member-mute-伙伴");
  await app.waitUntil(
    () => !app.texts().some((text) => text.includes("（静音）")),
    { timeout: 15000 },
  );
  await app.press("id:group-active-伙伴");
  await app.press("id:save-group");
  await app.waitFor("text:已保存群聊：测试群聊", { timeout: 15000 });
  await app.waitFor("role:button[开始群聊 测试群聊]", { timeout: 15000 });

  await app.press("role:button[开始群聊 测试群聊]");
  await app.waitFor("text:大家好，User", { timeout: 15000 });
  await app.waitFor("id:message-input", { timeout: 15000 });

  await app.press("id:chat-context");
  await app.waitFor("id:group-speaker-panel", { timeout: 15000 });
  await app.press("id:group-speaker-伙伴");
  await app.waitFor("text:已切换发言者：伙伴", { timeout: 15000 });
  await app.press("id:close-context");
  await app.waitUntil(() => !app.shows("id:context-panel"), {
    timeout: 15000,
  });

  await app.type("id:message-input", "群聊测试消息");
  await app.press("id:send-button");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("群聊测试消息")),
    { timeout: 20000 },
  );

  await app.press("id:open-panel");
  await app.press("id:panel-entry-characters");
  await app.press("id:panel-tab-characters-groups");
  await app.waitFor("role:button[更多群聊操作 测试群聊]", { timeout: 15000 });
  await app.press("role:button[更多群聊操作 测试群聊]");
  await app.waitFor("text:编辑群聊", { timeout: 15000 });
  await app.press("text:编辑群聊");
  await app.press("id:group-mode-round_robin");
  await app.press("id:save-group");
  await app.waitFor("text:轮流发言", { timeout: 15000 });

  await app.press("role:button[更多群聊操作 测试群聊]");
  await app.waitFor("text:删除群聊", { timeout: 15000 });
  await app.press("text:删除群聊");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("群聊已删除")),
    { timeout: 15000 },
  );
  await app.waitUntil(
    () => !app.shows("role:button[开始群聊 测试群聊]"),
    { timeout: 15000 },
  );
});
