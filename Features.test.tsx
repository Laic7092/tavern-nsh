import { expect, test } from "nsh/test";
import { openTestApp, pickDeviceFile } from "./testUtils";

const WORLD_JSON = JSON.stringify({
  entries: {
    "0": {
      uid: 0,
      key: ["遗迹", "ruins"],
      comment: "遗迹入口",
      content: "世界书注入内容：古老的遗迹在薄雾中若隐若现。",
      constant: false,
      disable: false,
      order: 100,
      position: 0,
      depth: 4,
      probability: 100,
    },
  },
});

const CHARACTER_JSON = JSON.stringify({
  spec: "chara_card_v2",
  spec_version: "2.0",
  data: {
    name: "导入测试",
    description: "原始简介",
    personality: "热情",
    scenario: "集市",
    first_mes: "欢迎来到集市！",
    mes_example: "",
    creator_notes: "",
    system_prompt: "",
    post_history_instructions: "",
    alternate_greetings: ["另一句开场白"],
    tags: ["测试"],
    creator: "tester",
    character_version: "1.0",
    extensions: {},
  },
});

test("chat message edit, rename and delete", async () => {
  const app = await openTestApp( { width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await app.waitFor("id:new-chat", { timeout: 15000 });
  await app.press("id:new-chat");
  await app.waitFor("id:message-more-0", { timeout: 15000 });
  await app.press("id:message-more-0");
  await app.waitFor("id:edit-message-0", { timeout: 15000 });
  await app.press("id:edit-message-0");
  await app.waitFor("id:message-edit-input");
  await app.clear("id:message-edit-input");
  await app.type("id:message-edit-input", "编辑后的消息");
  await app.press("id:save-message-edit");
  await app.waitFor("text:编辑后的消息", { timeout: 15000 });
  await app.press("id:chat-more");
  await app.press("id:rename-chat");
  await app.waitFor("id:rename-chat-input");
  await app.clear("id:rename-chat-input");
  await app.type("id:rename-chat-input", "测试聊天");
  await app.press("id:save-rename-chat");
  await app.waitFor("id:chat-row-测试聊天.jsonl", { timeout: 15000 });
  await app.press("id:message-more-0");
  await app.press("id:delete-message-0");
  await app.waitFor("id:chat-welcome", { timeout: 15000 });
  expect(app.texts().some((text) => text.includes("测试聊天"))).toBe(true);
});

test("world book entries can be edited, added, deleted and enabled", async () => {
  const app = await openTestApp( { width: 1200, height: 800 });
  app.onDialog(() => "删除");
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  app.onPick(() => [
    { name: "FeatureLore.json", type: "application/json", data: new TextEncoder().encode(WORLD_JSON) },
  ]);
  await app.press("id:open-panel");
  await app.press("id:panel-entry-worldinfo");
  await app.waitFor("id:world-import", { timeout: 15000 });
  await app.press("id:world-import");
  await pickDeviceFile(app);
  await app.waitFor("id:world-book-FeatureLore", { timeout: 15000 });
  await app.waitFor("id:world-entry-0", { timeout: 15000 });
  await app.press("id:edit-world-entry-0");
  await app.waitFor("id:world-entry-editor");
  await app.clear("id:world-edit-comment");
  await app.type("id:world-edit-comment", "更新备注");
  await app.clear("id:world-edit-content");
  await app.type("id:world-edit-content", "更新内容");
  await app.press("id:save-world-entry");
  await app.waitFor("text:更新备注", { timeout: 15000 });
  expect(app.texts()).toContain("更新内容");
  await app.press("id:add-world-entry");
  await app.waitFor("id:world-entry-editor");
  await app.type("id:world-edit-comment", "追加条目");
  await app.type("id:world-edit-content", "追加内容");
  await app.press("id:save-world-entry");
  await app.waitFor("id:world-entry-1", { timeout: 15000 });
  await app.press("id:delete-world-entry-1");
  await app.waitUntil(() => !app.shows("id:world-entry-1"), { timeout: 15000 });
  await app.press("id:toggle-world-active");
  await app.wait(150);
});

test("persona, generation defaults and prompt preview are kept in their own places", async () => {
  const app = await openTestApp( { width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  app.onPick(() => [
    { name: "PreviewLore.json", type: "application/json", data: new TextEncoder().encode(WORLD_JSON) },
  ]);
  await app.press("id:open-panel");
  await app.press("id:panel-entry-worldinfo");
  await app.waitFor("id:world-import", { timeout: 15000 });
  await app.press("id:world-import");
  await pickDeviceFile(app);
  await app.waitFor("id:world-book-PreviewLore", { timeout: 15000 });
  await app.press("id:toggle-world-active");
  await app.wait(150);

  await app.press("id:panel-entry-persona");
  await app.waitFor("id:persona-panel", { timeout: 15000 });
  expect(app.shows("id:settings-base-url")).toBe(false);
  expect(app.shows("id:prompt-temperature")).toBe(false);
  await app.clear("id:persona-user-name");
  await app.type("id:persona-user-name", "旅人");
  await app.type("id:persona-content", "旅者人设");
  await app.wait(150);
  await app.press("id:panel-entry-worldinfo");
  await app.press("id:panel-entry-persona");
  await app.waitFor("id:persona-panel", { timeout: 15000 });
  expect(app.value("id:persona-user-name")).toBe("旅人");
  expect(app.value("id:persona-content")).toBe("旅者人设");

  await app.press("id:overlay-close");
  await app.press("id:open-panel");
  await app.waitFor("id:panel-sidebar", { timeout: 15000 });
  await app.press("id:panel-entry-api-connections");
  await app.waitFor("id:settings-model-panel", { timeout: 15000 });
  expect(app.shows("id:settings-user-name")).toBe(false);
  expect(app.shows("id:persona-content")).toBe(false);
  await app.press("id:settings-provider-select");
  await app.waitFor("role:option[自定义接口]", { timeout: 15000 });
  await app.press("role:option[自定义接口]");
  await app.clear("id:settings-base-url");
  await app.type("id:settings-base-url", "http://127.0.0.1:9/v1");
  await app.clear("id:settings-model");
  await app.type("id:settings-model", "demo-model");
  await app.press("id:save-settings");
  await app.wait(150);
  await app.press("id:panel-entry-ai-config");
  await app.waitFor("id:settings-generation-panel", { timeout: 15000 });
  await app.clear("id:generation-temperature");
  await app.type("id:generation-temperature", "0.7");
  await app.clear("id:generation-max-tokens");
  await app.type("id:generation-max-tokens", "512");
  await app.press("id:save-generation-settings");
  await app.wait(150);

  await app.press("id:overlay-close");
  await app.press("id:open-panel");
  await app.press("id:panel-entry-ai-format");
  await app.waitFor("id:prompt-panel", { timeout: 15000 });
  expect(app.shows("id:prompt-persona")).toBe(false);
  expect(app.shows("id:prompt-temperature")).toBe(false);
  expect(app.shows("id:prompt-world-mode-static")).toBe(false);
  await app.press("id:toggle-prompt-preview");
  await app.press("id:prompt-preview-button");
  await app.waitFor("id:prompt-preview-panel", { timeout: 15000 });
  await app.waitUntil(
    () =>
      app.texts().some((text) => text.includes("旅者人设")) &&
      app.texts().some((text) => text.includes("世界书注入内容")),
    { timeout: 15000 },
  );
  expect(app.texts().some((text) => text.includes("0.7"))).toBe(false);

  await app.press("id:panel-entry-persona");
  await app.waitFor("id:persona-panel", { timeout: 15000 });
  expect(app.value("id:persona-user-name")).toBe("旅人");
  expect(app.value("id:persona-content")).toBe("旅者人设");
});

test("character import, edit, alternate greeting and create", async () => {
  const app = await openTestApp( { width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  app.onPick(() => [
    { name: "Imported.json", type: "application/json", data: new TextEncoder().encode(CHARACTER_JSON) },
  ]);
  await app.press("id:open-panel");
  await app.press("id:panel-entry-characters");
  await app.waitFor("id:character-detail", { timeout: 15000 });
  await app.press("id:characters-import");
  await pickDeviceFile(app);
  await app.waitFor("text:原始简介", { timeout: 15000 });
  await app.press("id:edit-character");
  await app.waitFor("id:character-edit-form");
  await app.clear("id:character-edit-description");
  await app.type("id:character-edit-description", "修改后的简介");
  await app.clear("id:character-edit-system-prompt");
  await app.type("id:character-edit-system-prompt", "测试系统提示");
  await app.press("id:save-character");
  await app.waitFor("text:修改后的简介", { timeout: 15000 });
  await app.press("id:use-alternate-greeting-0");
  await app.waitFor("text:另一句开场白", { timeout: 15000 });
  await app.waitFor("id:swipe-indicator-0", { timeout: 15000 });
  await app.press("id:swipe-next-0");
  await app.waitFor("text:欢迎来到集市！", { timeout: 15000 });
  await app.press("id:swipe-prev-0");
  await app.waitFor("text:另一句开场白", { timeout: 15000 });
  await app.press("id:open-panel");
  await app.press("id:panel-entry-characters");
  await app.waitFor("id:characters-new", { timeout: 15000 });
  await app.press("id:characters-new");
  await app.waitFor("id:character-edit-form");
  await app.type("id:character-edit-name", "新建角色");
  await app.type("id:character-edit-description", "新建简介");
  await app.type("id:character-edit-first-mes", "新建开场白");
  await app.press("id:save-character");
  await app.wait(150);
  expect(app.texts()).toContain("新建角色");
});

test("chat prompt preview opens", async () => {
  const app = await openTestApp( { width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await app.waitFor("id:chat-context", { timeout: 15000 });
  await app.press("id:chat-context");
  await app.waitFor("id:prompt-preview-button", { timeout: 15000 });
  await app.press("id:prompt-preview-button");
  await app.waitFor("id:prompt-preview-panel", { timeout: 15000 });
  await app.press("id:close-prompt-preview");
  await app.waitUntil(() => !app.shows("id:prompt-preview-panel"), { timeout: 15000 });
});
