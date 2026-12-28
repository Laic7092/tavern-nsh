import { expect, test } from "nsh/test";
import { openTestApp, pickDeviceFile } from "./testUtils";

const PACKAGE_MANIFEST = {
  id: "demo-pack",
  name: "示例扩展包",
  version: "1.2.0",
  author: "tester",
  description: "快捷回复、正则、预设、世界书与主题",
  content: {
    quickReplies: [
      {
        name: "扩展快捷",
        items: [{ label: "问候", message: "你好，旅人", enabled: true }],
      },
    ],
    regexScripts: [
      {
        id: "ext-regex",
        name: "扩展正则",
        find: "foo",
        replace: "bar",
        flags: "g",
        target: "both",
        enabled: true,
      },
    ],
    promptPresets: [
      {
        name: "扩展预设",
        layers: [
          {
            id: "system_prompt",
            enabled: true,
            role: "system",
            content: "Hi {{char}}",
            section: "prefix",
          },
        ],
        disabled_layers: [],
        post_history_instructions: null,
      },
    ],
    worldBooks: [
      {
        file_id: "扩展世界",
        document: {
          name: "扩展世界",
          entries: {
            "0": {
              uid: 0,
              key: ["遗迹"],
              comment: "扩展条目",
              content: "扩展世界内容",
            },
          },
        },
      },
    ],
    theme: { name: "扩展海蓝", accent: "#0ea5e9" },
  },
};

function manifestFile(name: string, value: unknown) {
  return {
    name,
    type: "application/json",
    data: new TextEncoder().encode(JSON.stringify(value)),
  };
}

test("extension packages validate, import applied content, disable, enable and remove", async () => {
  const app = await openTestApp({ width: 1400, height: 850 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await app.press("id:open-panel");
  await app.waitFor("id:panel-sidebar", { timeout: 15000 });
  await app.press("id:panel-entry-extensions");
  await app.waitFor("id:extensions-panel", { timeout: 15000 });
  await app.waitFor("id:extensions-empty", { timeout: 15000 });

  app.onPick(() => [
    manifestFile("bad.json", {
      name: "坏扩展",
      content: {
        regexScripts: [
          {
            name: "坏正则",
            find: "(",
            replace: "",
            flags: "g",
            target: "both",
          },
        ],
      },
    }),
  ]);
  await app.press("id:extensions-import");
  await pickDeviceFile(app);
  await app.waitFor("id:extensions-error", { timeout: 15000 });
  expect(app.texts().some((text) => text.includes("导入扩展包失败"))).toBe(
    true,
  );
  expect(app.shows("id:extension-package-demo-pack")).toBe(false);

  app.onPick(() => [manifestFile("demo-pack.json", PACKAGE_MANIFEST)]);
  await app.press("id:extensions-import");
  await pickDeviceFile(app);
  await app.waitFor("id:extension-package-demo-pack", { timeout: 15000 });
  expect(
    app.texts().some((text) => text.includes("已导入扩展包：示例扩展包")),
  ).toBe(true);
  expect(app.texts().some((text) => text.includes("快捷回复 1"))).toBe(true);
  expect(app.texts().some((text) => text.includes("主题"))).toBe(true);

  // Bundled content is applied into the existing stores.
  await app.press("id:overlay-close");
  await app.press("id:open-panel");
  await app.press("id:panel-entry-extensions");
  await app.press("id:panel-tab-extensions-quickreplies");
  await app.waitFor("id:quick-reply-set-扩展快捷", { timeout: 15000 });
  await app.press("id:panel-entry-extensions");
  await app.press("id:panel-tab-extensions-regex");
  await app.waitFor("id:regex-script-ext-regex", { timeout: 15000 });
  await app.press("id:panel-entry-ai-format");
  await app.waitFor("id:prompt-preset-row-扩展预设", { timeout: 15000 });
  await app.press("id:panel-entry-worldinfo");
  await app.waitFor("id:world-book-扩展世界", { timeout: 15000 });

  // Imported theme applies through the accent token.
  await app.press("id:overlay-close");
  await app.waitFor("id:send-button", { timeout: 15000 });
  expect(app.viewStyle("id:send-button")?.backgroundColor).toBe("#0ea5e9ff");

  // Disable rolls bundled content back.
  await app.press("id:open-panel");
  await app.waitFor("id:panel-sidebar", { timeout: 15000 });
  await app.press("id:panel-entry-extensions");
  await app.waitFor("id:extension-package-demo-pack", { timeout: 15000 });
  await app.press("id:extension-toggle-demo-pack");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("扩展包已停用")),
    { timeout: 15000 },
  );
  await app.press("id:overlay-close");
  await app.press("id:open-panel");
  await app.press("id:panel-entry-extensions");
  await app.press("id:panel-tab-extensions-quickreplies");
  await app.waitUntil(() => !app.shows("id:quick-reply-set-扩展快捷"), {
    timeout: 15000,
  });
  await app.press("id:panel-entry-extensions");
  await app.press("id:panel-tab-extensions-regex");
  await app.waitUntil(() => !app.shows("id:regex-script-ext-regex"), {
    timeout: 15000,
  });

  // Enable reapplies bundled content.
  await app.press("id:overlay-close");
  await app.press("id:open-panel");
  await app.press("id:panel-entry-extensions");
  await app.waitFor("id:extension-package-demo-pack", { timeout: 15000 });
  await app.press("id:extension-toggle-demo-pack");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("扩展包已启用")),
    { timeout: 15000 },
  );
  await app.press("id:overlay-close");
  await app.press("id:open-panel");
  await app.press("id:panel-entry-extensions");
  await app.press("id:panel-tab-extensions-quickreplies");
  await app.waitFor("id:quick-reply-set-扩展快捷", { timeout: 15000 });

  // Remove rolls back and deletes the package record.
  await app.press("id:overlay-close");
  await app.press("id:open-panel");
  await app.press("id:panel-entry-extensions");
  await app.waitFor("id:extension-package-demo-pack", { timeout: 15000 });
  await app.press("id:extension-remove-demo-pack");
  await app.waitUntil(() => !app.shows("id:extension-package-demo-pack"), {
    timeout: 15000,
  });
  expect(app.texts().some((text) => text.includes("扩展包已移除"))).toBe(true);
  await app.press("id:overlay-close");
  await app.press("id:open-panel");
  await app.press("id:panel-entry-extensions");
  await app.press("id:panel-tab-extensions-quickreplies");
  await app.waitUntil(() => !app.shows("id:quick-reply-set-扩展快捷"), {
    timeout: 15000,
  });
});
