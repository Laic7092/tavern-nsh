import { expect, test } from "nsh/test";
import { openTestApp } from "./testUtils";

test("prompt presets can be managed as a multi-entry library", async () => {
  const app = await openTestApp({ width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await app.press("id:nav-library");
  await app.press("id:library-tab-prompts");
  await app.waitFor("id:prompt-panel", { timeout: 15000 });
  await app.waitFor("id:prompt-preset-panel", { timeout: 15000 });
  expect(app.texts().some((text) => text.includes("还没有自定义预设"))).toBe(
    true,
  );
  expect(
    app.texts().some((text) => text.includes("当前使用内置默认分层")),
  ).toBe(true);

  await app.press("id:toggle-prompt-layers");
  await app.waitFor("id:prompt-layer-0", { timeout: 15000 });
  await app.press("id:prompt-layer-expand-0");
  await app.clear("id:prompt-preset-name");
  await app.type("id:prompt-preset-name", "预设 A");
  await app.type("id:prompt-layer-content-0", "A 前缀内容");
  await app.press("id:save-prompt-preset");
  await app.waitFor("id:prompt-preset-row-预设 A", { timeout: 15000 });
  expect(app.shows("id:prompt-preset-select-预设 A")).toBe(true);
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("当前预设：预设 A")),
    { timeout: 15000 },
  );

  await app.press("id:prompt-new-preset");
  await app.press("id:prompt-layer-expand-0");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("已准备新预设草稿")),
    { timeout: 15000 },
  );
  await app.clear("id:prompt-preset-name");
  await app.type("id:prompt-preset-name", "预设 B");
  await app.clear("id:prompt-layer-content-0");
  await app.type("id:prompt-layer-content-0", "B 前缀内容");
  await app.press("id:save-prompt-preset");
  await app.waitFor("id:prompt-preset-row-预设 B", { timeout: 15000 });
  await app.waitUntil(
    () =>
      app.texts().some((text) => text.includes("当前预设：预设 B")) &&
      app.shows("id:prompt-preset-row-预设 A"),
    { timeout: 15000 },
  );

  await app.press("id:prompt-preset-use-预设 A");
  await app.waitFor("text:已启用预设：预设 A", { timeout: 15000 });
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("当前预设：预设 A")),
    { timeout: 15000 },
  );
  expect(app.value("id:prompt-layer-content-0")).toBe("A 前缀内容");
  expect(app.shows("id:prompt-preset-row-预设 B")).toBe(true);

  await app.press("id:toggle-prompt-preview");
  await app.press("id:prompt-preview-button");
  await app.waitFor("id:prompt-preview-panel", { timeout: 15000 });
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("A 前缀内容")),
    { timeout: 15000 },
  );
  expect(app.texts().some((text) => text.includes("B 前缀内容"))).toBe(false);

  await app.press("id:prompt-preset-more-预设 A");
  await app.press("id:prompt-preset-duplicate-预设 A");
  await app.waitFor("id:prompt-preset-row-预设 A 副本", { timeout: 15000 });
  await app.waitUntil(
    () =>
      app.texts().some((text) => text.includes("已复制预设：预设 A 副本")) &&
      app.texts().some((text) => text.includes("当前预设：预设 A 副本")),
    { timeout: 15000 },
  );

  await app.press("id:prompt-preset-more-预设 B");
  await app.press("id:prompt-preset-delete-预设 B");
  await app.waitFor("id:prompt-preset-confirm-delete-预设 B", {
    timeout: 15000,
  });
  await app.press("id:prompt-preset-confirm-delete-预设 B");
  await app.waitUntil(
    () =>
      !app.shows("id:prompt-preset-row-预设 B") &&
      app.texts().some((text) => text.includes("已删除预设：预设 B")),
    { timeout: 15000 },
  );
  expect(app.shows("id:prompt-preset-row-预设 A 副本")).toBe(true);

  await app.press("id:prompt-preset-more-预设 A 副本");
  await app.press("id:prompt-preset-delete-预设 A 副本");
  await app.waitFor("id:prompt-preset-confirm-delete-预设 A 副本", {
    timeout: 15000,
  });
  await app.press("id:prompt-preset-confirm-delete-预设 A 副本");
  await app.waitUntil(
    () =>
      !app.shows("id:prompt-preset-row-预设 A 副本") &&
      app
        .texts()
        .some((text) => text.includes("当前使用内置默认分层")),
    { timeout: 15000 },
  );
  expect(app.shows("id:prompt-preset-row-预设 A")).toBe(true);

  await app.press("id:nav-chat");
  await app.press("id:nav-library");
  await app.press("id:library-tab-prompts");
  await app.waitFor("id:prompt-preset-row-预设 A", { timeout: 15000 });
  expect(
    app.texts().some((text) => text.includes("当前使用内置默认分层")),
  ).toBe(true);

  await app.press("id:prompt-preset-use-预设 A");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("当前预设：预设 A")),
    { timeout: 15000 },
  );
  await app.press("id:prompt-preset-use-default");
  await app.waitFor("text:已切换到内置默认分层", { timeout: 15000 });
  await app.waitUntil(
    () =>
      app.texts().some((text) => text.includes("当前使用内置默认分层")) &&
      app.shows("id:prompt-preset-row-预设 A"),
    { timeout: 15000 },
  );
});
