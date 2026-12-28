import { expect, test } from "nsh/test";
import { openTestApp, pickDeviceFile } from "./testUtils";

const REGEX_PRESET = JSON.stringify({
  name: "显示正则预设",
  prompts: [
    { identifier: "main", content: "主提示词" },
    { identifier: "chatHistory", marker: true },
  ],
  extensions: {
    regex_scripts: [
      {
        id: "display-1",
        scriptName: "显示替换",
        findRegex: "/CAT/g",
        replaceString: "DOG",
        placement: [2],
        markdownOnly: true,
        promptOnly: false,
        runOnEdit: false,
        trimStrings: [],
        minDepth: 0,
        maxDepth: null,
        customExtra: "kept",
      },
      {
        id: "input-1",
        scriptName: "提示词输入替换",
        findRegex: "/hello/gi",
        replaceString: "HI",
        placement: [1],
        markdownOnly: false,
        promptOnly: true,
        disabled: false,
      },
    ],
  },
});

const REGEX_CHAT = JSON.stringify({
  user_name: "User",
  chat_metadata: {},
  messages: [
    { name: "User", is_user: true, is_system: false, mes: "hello there" },
    {
      name: "Seraphina",
      is_user: false,
      is_system: false,
      mes: "CAT says hi",
    },
    { name: "User", is_user: true, is_system: false, mes: "hello again" },
  ],
});

async function importPreset(app: Awaited<ReturnType<typeof openTestApp>>) {
  app.onPick(() => [
    {
      name: "显示正则预设.json",
      type: "application/json",
      data: new TextEncoder().encode(REGEX_PRESET),
    },
  ]);
  await app.press("id:prompt-more");
  await app.press("id:import-prompt-preset");
  await pickDeviceFile(app);
  await app.waitUntil(
    () =>
      app.texts().some((text) => text.includes("已导入预设：显示正则预设")),
    { timeout: 15000 },
  );
}

async function importRegexChat(app: Awaited<ReturnType<typeof openTestApp>>) {
  app.onPick(() => [
    {
      name: "正则聊天.json",
      type: "application/json",
      data: new TextEncoder().encode(REGEX_CHAT),
    },
  ]);
  await app.press("id:import-chat");
  await pickDeviceFile(app);
  await app.waitFor("id:chat-row-正则聊天.jsonl", { timeout: 15000 });
}

test("preset regex scripts render display text without mutating chat and apply prompt scripts in preview", async () => {
  const app = await openTestApp({ width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await importRegexChat(app);
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("CAT says hi")),
    { timeout: 15000 },
  );

  await app.press("id:open-panel");
  await app.press("id:panel-entry-ai-format");
  await app.waitFor("id:prompt-more", { timeout: 15000 });
  await importPreset(app);

  // Saving the preset from the editor preserves its embedded regex scripts.
  await app.press("id:toggle-prompt-layers");
  await app.waitFor("id:save-prompt-preset", { timeout: 15000 });
  await app.press("id:save-prompt-preset");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("提示词预设已保存")),
    { timeout: 15000 },
  );

  await app.press("id:overlay-close");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("DOG says hi")),
    { timeout: 15000 },
  );
  expect(app.texts().some((text) => text.includes("hello there"))).toBe(true);
  expect(app.texts().some((text) => text.includes("CAT says hi"))).toBe(false);

  await app.press("id:chat-context");
  await app.waitFor("id:prompt-preview-button", { timeout: 15000 });
  await app.press("id:prompt-preview-button");
  await app.waitFor("id:prompt-preview-panel", { timeout: 15000 });
  await app.waitUntil(
    () =>
      app.texts().some((text) => text.includes("HI there")) &&
      app.texts().some((text) => text.includes("CAT says hi")),
    { timeout: 15000 },
  );
  expect(app.texts().some((text) => text.includes("DOG says hi"))).toBe(true);

  // Disabling the preset restores the raw stored chat text.
  await app.press("id:open-panel");
  await app.press("id:panel-entry-ai-format");
  await app.waitFor("id:prompt-preset-use-default", { timeout: 15000 });
  await app.press("id:prompt-preset-use-default");
  await app.waitFor("text:已切换到内置默认分层", { timeout: 15000 });
  await app.press("id:overlay-close");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("CAT says hi")),
    { timeout: 15000 },
  );
  expect(app.texts().some((text) => text.includes("DOG says hi"))).toBe(false);
});

test("duplicating a preset preserves embedded regex scripts", async () => {
  const app = await openTestApp({ width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await app.press("id:open-panel");
  await app.press("id:panel-entry-ai-format");
  await app.waitFor("id:prompt-more", { timeout: 15000 });
  await importPreset(app);

  await app.press("id:prompt-preset-more-显示正则预设");
  await app.press("id:prompt-preset-duplicate-显示正则预设");
  await app.waitUntil(
    () =>
      app.texts().some((text) => text.includes("已复制预设：显示正则预设 副本")) &&
      app.texts().some((text) => text.includes("当前预设：显示正则预设 副本")),
    { timeout: 15000 },
  );

  await app.press("id:overlay-close");
  await app.waitFor("id:message-input", { timeout: 15000 });
  await importRegexChat(app);
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("DOG says hi")),
    { timeout: 15000 },
  );
});
