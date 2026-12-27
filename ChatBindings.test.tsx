import { expect, test } from "nsh/test";
import { openTestApp, pickDeviceFile } from "./testUtils";

function worldBook(content: string): Uint8Array {
  return new TextEncoder().encode(
    JSON.stringify({
      entries: {
        "0": {
          uid: 0,
          key: ["测试"],
          comment: "测试条目",
          content,
          constant: true,
          disable: false,
          order: 100,
          position: 0,
          depth: 4,
          probability: 100,
        },
      },
    }),
  );
}

function chatDocument(message: string): Uint8Array {
  return new TextEncoder().encode(
    JSON.stringify({
      user_name: "User",
      chat_metadata: {},
      messages: [
        { name: "User", is_user: true, is_system: false, mes: "你好" },
        { name: "Seraphina", is_user: false, is_system: false, mes: message },
      ],
    }),
  );
}

test("chat bindings override persona, preset, world books and prompt per chat", async () => {
  const app = await openTestApp({ width: 1200, height: 900 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });

  // Import two world books used as chat lore / extra world.
  for (const [name, content] of [
    ["ChatLore.json", "聊天专属世界书内容"],
    ["ExtraLore.json", "额外世界书内容"],
  ] as const) {
    app.onPick(() => [
      {
        name,
        type: "application/json",
        data: worldBook(content),
      },
    ]);
    await app.press("id:nav-library");
    await app.press("id:library-tab-worldinfo");
    await app.waitFor("id:world-import", { timeout: 15000 });
    await app.press("id:world-import");
    await pickDeviceFile(app);
    await app.waitFor(`id:world-book-${name.replace(/\.json$/i, "")}`, {
      timeout: 15000,
    });
  }

  // Create a prompt preset available for per-chat selection.
  await app.press("id:library-tab-prompts");
  await app.waitFor("id:prompt-panel", { timeout: 15000 });
  await app.press("id:toggle-prompt-layers");
  await app.waitFor("id:prompt-layer-0", { timeout: 15000 });
  await app.press("id:prompt-layer-expand-0");
  await app.clear("id:prompt-preset-name");
  await app.type("id:prompt-preset-name", "聊天预设");
  await app.type("id:prompt-layer-content-0", "聊天预设前缀内容");
  await app.press("id:save-prompt-preset");
  await app.waitFor("id:prompt-preset-row-聊天预设", { timeout: 15000 });

  // Create a second persona for per-chat selection.
  await app.press("id:library-tab-persona");
  await app.waitFor("id:persona-panel", { timeout: 15000 });
  await app.press("id:persona-new");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("已创建人设")),
    { timeout: 15000 },
  );
  await app.clear("id:persona-user-name");
  await app.type("id:persona-user-name", "聊天人设");
  await app.clear("id:persona-content");
  await app.type("id:persona-content", "聊天人设描述");
  await app.waitFor("text:用户人设已保存", { timeout: 15000 });
  await app.waitFor("role:button[设 聊天人设 为默认人设]", {
    timeout: 15000,
  });

  // Import two named chats to verify isolation between chats.
  await app.press("id:nav-chat");
  await app.waitFor("id:import-chat", { timeout: 15000 });
  for (const [name, message] of [
    ["聊天A.json", "A聊天内容"],
    ["聊天B.json", "B聊天内容"],
  ] as const) {
    app.onPick(() => [
      {
        name,
        type: "application/json",
        data: chatDocument(message),
      },
    ]);
    await app.press("id:import-chat");
    await pickDeviceFile(app);
    await app.waitFor(
      `id:chat-row-${name.replace(/\.json$/i, "")}.jsonl`,
      { timeout: 15000 },
    );
  }

  await app.press("id:chat-row-聊天A.jsonl");
  await app.waitFor("text:A聊天内容", { timeout: 15000 });
  await app.press("id:chat-context");
  await app.waitFor("id:chat-bindings-panel", { timeout: 15000 });
  await app.waitFor("id:chat-lore-trigger", { timeout: 15000 });

  await app.press("id:chat-persona-trigger");
  await app.waitFor("role:option[聊天人设]", { timeout: 15000 });
  await app.press("role:option[聊天人设]");
  await app.waitFor("text:聊天人设绑定已更新", { timeout: 15000 });

  await app.press("id:chat-preset-trigger");
  await app.waitFor("role:option[聊天预设]", { timeout: 15000 });
  await app.press("role:option[聊天预设]");
  await app.waitFor("text:聊天提示词预设已更新", { timeout: 15000 });

  await app.press("id:chat-lore-trigger");
  await app.waitFor("role:option[ChatLore]", { timeout: 15000 });
  await app.press("role:option[ChatLore]");
  await app.waitFor("text:聊天世界书已更新", { timeout: 15000 });

  await app.press("id:chat-toggle-book-ExtraLore");
  await app.waitFor("text:聊天世界书绑定已更新", { timeout: 15000 });

  await app.type("id:chat-prompt-override", "聊天A专属指令");
  await app.press("id:save-chat-prompt-override");
  await app.waitFor("text:聊天附加提示词已保存", { timeout: 15000 });

  await app.press("id:prompt-preview-button");
  await app.waitFor("id:prompt-preview-panel", { timeout: 15000 });
  await app.waitUntil(
    () =>
      app.texts().some((text) => text.includes("聊天人设描述")) &&
      app.texts().some((text) => text.includes("聊天预设前缀内容")) &&
      app.texts().some((text) => text.includes("聊天A专属指令")) &&
      app.texts().some((text) => text.includes("聊天专属世界书内容")) &&
      app.texts().some((text) => text.includes("额外世界书内容")),
    { timeout: 15000 },
  );

  await app.press("id:export-chat-lore");
  await app.waitFor("text:聊天世界书已导出到剪贴板", { timeout: 15000 });
  expect(app.clipboard() ?? "").toContain("聊天专属世界书内容");

  app.onPick(() => [
    {
      name: "ImportedLore.json",
      type: "application/json",
      data: worldBook("导入的聊天世界书内容"),
    },
  ]);
  await app.press("id:import-chat-lore");
  await pickDeviceFile(app);
  await app.waitFor("text:已导入聊天世界书：ImportedLore", {
    timeout: 15000,
  });
  await app.press("id:prompt-preview-button");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("导入的聊天世界书内容")),
    { timeout: 15000 },
  );

  // Switch to chat B: none of chat A's overrides may leak.
  await app.press("id:chat-row-聊天B.jsonl");
  await app.waitFor("text:B聊天内容", { timeout: 15000 });
  await app.press("id:chat-context");
  await app.waitFor("id:chat-bindings-panel", { timeout: 15000 });
  await app.press("id:prompt-preview-button");
  await app.waitFor("id:prompt-preview-panel", { timeout: 15000 });
  await app.waitUntil(
    () =>
      !app.texts().some((text) => text.includes("聊天A专属指令")) &&
      !app.texts().some((text) => text.includes("导入的聊天世界书内容")) &&
      !app.texts().some((text) => text.includes("聊天人设描述")),
    { timeout: 15000 },
  );

  await app.type("id:chat-prompt-override", "聊天B专属指令");
  await app.press("id:save-chat-prompt-override");
  await app.waitFor("text:聊天附加提示词已保存", { timeout: 15000 });
  await app.press("id:prompt-preview-button");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("聊天B专属指令")),
    { timeout: 15000 },
  );

  // Return to chat A: its bindings are still persisted.
  await app.press("id:chat-row-聊天A.jsonl");
  await app.waitFor("text:A聊天内容", { timeout: 15000 });
  await app.press("id:chat-context");
  await app.waitFor("id:chat-bindings-panel", { timeout: 15000 });
  await app.press("id:prompt-preview-button");
  await app.waitFor("id:prompt-preview-panel", { timeout: 15000 });
  await app.waitUntil(
    () =>
      app.texts().some((text) => text.includes("聊天A专属指令")) &&
      app.texts().some((text) => text.includes("导入的聊天世界书内容")),
    { timeout: 15000 },
  );
});
