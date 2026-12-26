import { expect, test } from "nsh/test";
import { openTestApp } from "./testUtils";

const CHARACTER_WITH_BOOK = JSON.stringify({
  spec: "chara_card_v2",
  spec_version: "2.0",
  data: {
    name: "书页角色",
    description: "原始简介",
    personality: "安静",
    scenario: "图书馆",
    first_mes: "欢迎查阅书页。",
    mes_example: "",
    creator_notes: "",
    system_prompt: "",
    post_history_instructions: "",
    alternate_greetings: [],
    tags: ["测试"],
    creator: "tester",
    character_version: "1.0",
    extensions: {},
    character_book: {
      name: "角色书测试世界",
      description: "角色附带的世界书",
      scan_depth: 4,
      token_budget: 512,
      recursive_scanning: false,
      extensions: {},
      entries: [
        {
          id: 0,
          keys: ["遗迹"],
          secondary_keys: [],
          comment: "初始条目",
          content: "初始内容",
          enabled: true,
          constant: false,
          selective: false,
          insertion_order: 100,
          position: "before_char",
          extensions: {
            position: 0,
            depth: 4,
            probability: 100,
            useProbability: true,
          },
        },
      ],
    },
  },
});

test("regex scripts can be created, previewed, toggled, persisted and deleted", async () => {
  const app = await openTestApp( { width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await app.press("id:nav-library");
  await app.press("id:library-tab-regex");
  await app.waitFor("id:regex-new", { timeout: 15000 });
  await app.press("id:regex-new");
  await app.waitFor("id:regex-name");
  await app.clear("id:regex-name");
  await app.type("id:regex-name", "压缩空格");
  await app.type("id:regex-find", "(");
  await app.type("id:regex-replace", " ");
  await app.press("id:regex-preview-run");
  await app.waitFor("id:regex-preview-error", { timeout: 15000 });
  expect(app.texts().some((text) => text.includes("正则表达式无效"))).toBe(true);

  await app.clear("id:regex-find");
  await app.type("id:regex-find", "\\s+");
  await app.clear("id:regex-preview-input");
  await app.type("id:regex-preview-input", "你好   世界");
  await app.press("id:regex-preview-run");
  await app.waitFor("id:regex-preview-output", { timeout: 15000 });
  expect(app.texts()).toContain("你好 世界");

  await app.press("id:regex-target-user");
  await app.press("id:regex-save");
  await app.waitFor("id:regex-script-regex-1", { timeout: 15000 });
  expect(app.texts().some((text) => text.includes("已保存正则脚本"))).toBe(true);

  await app.press("id:nav-library");
  await app.press("id:library-tab-characters");
  await app.waitFor("id:character-detail", { timeout: 15000 });
  await app.press("id:nav-library");
  await app.press("id:library-tab-regex");
  await app.waitFor("id:regex-script-regex-1", { timeout: 15000 });
  await app.press("id:regex-script-regex-1");
  await app.waitFor("id:regex-name");
  expect(app.value("id:regex-name")).toBe("压缩空格");
  expect(app.value("id:regex-flags")).toBe("g");
  await app.press("id:regex-enabled");
  await app.press("id:regex-save");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("已保存正则脚本")),
    { timeout: 15000 },
  );
  await app.press("id:regex-delete");
  await app.waitFor("id:regex-confirm-delete");
  await app.press("id:regex-confirm-delete");
  await app.waitUntil(() => !app.shows("id:regex-script-regex-1"), {
    timeout: 15000,
  });
  expect(app.texts().some((text) => text.includes("还没有正则脚本"))).toBe(true);
});

test("character book entries edit, sync to world book and export PNG", async () => {
  const app = await openTestApp( { width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  app.onPick(() => [
    {
      name: "BookCharacter.json",
      type: "application/json",
      data: new TextEncoder().encode(CHARACTER_WITH_BOOK),
    },
  ]);
  await app.press("id:nav-library");
  await app.press("id:library-tab-characters");
  await app.waitFor("id:character-detail", { timeout: 15000 });
  await app.press("id:characters-import");
  await app.waitFor("text:原始简介", { timeout: 15000 });

  await app.press("id:open-character-book");
  await app.waitFor("id:character-book-editor", { timeout: 15000 });
  await app.waitFor("id:book-entry-0", { timeout: 15000 });
  expect(app.texts()).toContain("初始条目");

  await app.press("id:edit-book-entry-0");
  await app.waitFor("id:book-entry-editor");
  await app.clear("id:book-edit-comment");
  await app.type("id:book-edit-comment", "更新条目");
  await app.clear("id:book-edit-keys");
  await app.type("id:book-edit-keys", "遗迹, 新词");
  await app.clear("id:book-edit-content");
  await app.type("id:book-edit-content", "更新条目内容");
  await app.press("id:save-book-entry");
  await app.waitFor("text:更新条目", { timeout: 15000 });
  expect(app.texts()).toContain("更新条目内容");

  await app.press("id:book-add-entry");
  await app.waitFor("id:book-entry-editor");
  await app.type("id:book-edit-comment", "新增条目");
  await app.type("id:book-edit-keys", "星图");
  await app.type("id:book-edit-content", "星图指向古老高塔。");
  await app.press("id:save-book-entry");
  await app.waitFor("id:book-entry-1", { timeout: 15000 });

  await app.press("id:book-add-entry");
  await app.waitFor("id:book-entry-editor");
  await app.type("id:book-edit-comment", "待删除条目");
  await app.type("id:book-edit-content", "这条会被删除");
  await app.press("id:save-book-entry");
  await app.waitFor("id:book-entry-2", { timeout: 15000 });
  await app.press("id:delete-book-entry-2");
  await app.press("id:confirm-delete-book-entry-2");
  await app.waitUntil(() => !app.shows("id:book-entry-2"), { timeout: 15000 });

  await app.press("id:save-character-book");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("角色世界书已保存")),
    { timeout: 15000 },
  );
  expect(
    app.texts().some((text) => text.includes("同步世界书：角色书测试世界")),
  ).toBe(true);

  await app.back();
  await app.waitFor("id:character-detail", { timeout: 15000 });
  await app.press("id:open-character-book");
  await app.waitFor("id:book-entry-1", { timeout: 15000 });
  expect(app.texts()).toContain("更新条目内容");
  await app.back();
  await app.waitFor("id:character-detail", { timeout: 15000 });

  await app.press("id:nav-library");
  await app.press("id:library-tab-worldinfo");
  await app.waitFor("id:world-book-角色书测试世界", { timeout: 15000 });
  await app.press("id:world-book-角色书测试世界");
  await app.waitFor("text:更新条目", { timeout: 15000 });
  expect(app.texts()).toContain("更新条目内容");
  expect(app.texts()).toContain("星图指向古老高塔。");

  await app.press("id:nav-library");
  await app.press("id:library-tab-characters");
  await app.waitFor("id:character-detail", { timeout: 15000 });
  await app.press("id:character-more");
  await app.press("id:export-character-png");
  await app.waitUntil(
    () =>
      app.texts().some((text) => text.includes("已导出 PNG")) &&
      app.texts().some((text) => text.includes("书页角色.png")),
    { timeout: 15000 },
  );
});
