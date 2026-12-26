import { expect, test } from "nsh/test";
import { openTestApp } from "./testUtils";

test("provider templates and provider parameters save through settings", async () => {
  const app = await openTestApp( { width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await app.press("id:nav-settings");
  await app.waitFor("id:settings-panel", { timeout: 15000 });
  await app.press("id:toggle-settings-provider");
  await app.press("id:settings-provider-claude");
  await app.waitFor("id:settings-provider-claude");
  expect(app.value("id:settings-base-url")).toBe("https://api.anthropic.com/v1");
  await app.type("id:settings-model", "claude-sonnet-4-5");
  await app.type("id:settings-key", "sk-ant-demo");
  await app.type("id:settings-top-k", "40");
  await app.press("id:settings-reasoning-high");
  await app.press("id:settings-include-reasoning");
  await app.press("id:settings-include-reasoning");
  await app.press("id:settings-cache-1h");
  await app.press("id:save-settings");
  await app.waitFor("text:设置已保存", { timeout: 15000 });
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("已配置：Claude")),
    { timeout: 15000 },
  );
  await app.press("id:settings-provider-custom");
  await app.clear("id:settings-base-url");
  await app.type("id:settings-base-url", "http://127.0.0.1:9/v1");
  await app.clear("id:settings-model");
  await app.type("id:settings-model", "demo-model");
  await app.press("id:settings-format-openai_compat");
  await app.press("id:settings-reasoning-auto");
  await app.press("id:settings-include-reasoning");
  await app.press("id:settings-cache-5m");
  await app.press("id:save-settings");
  await app.waitFor("text:设置已保存", { timeout: 15000 });
});

test("provider settings validate errors and connection failures", async () => {
  const app = await openTestApp( { width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await app.press("id:nav-settings");
  await app.waitFor("id:settings-panel", { timeout: 15000 });
  await app.press("id:toggle-settings-provider");
  await app.press("id:settings-provider-custom");
  await app.clear("id:settings-base-url");
  await app.clear("id:settings-model");
  await app.type("id:settings-model", "demo-model");
  await app.press("id:settings-test-connection");
  await app.waitFor("id:settings-connection-error", { timeout: 15000 });
  expect(
    app.texts().some((text) => text.includes("连接测试失败")),
  ).toBe(true);
  await app.type("id:settings-base-url", "http://127.0.0.1:9/v1");
  await app.press("id:settings-test-connection");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("连接测试失败")),
    { timeout: 15000 },
  );
  await app.press("id:settings-fetch-models");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("拉取模型失败")),
    { timeout: 15000 },
  );
  await app.clear("id:settings-top-k");
  await app.type("id:settings-top-k", "999");
  await app.press("id:save-settings");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("top_k")),
    { timeout: 15000 },
  );
  await app.clear("id:settings-top-k");
  await app.clear("id:settings-base-url");
  await app.press("id:save-settings");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("Base URL 不能为空")),
    { timeout: 15000 },
  );
  await app.type("id:settings-base-url", "http://127.0.0.1:9/v1");
  await app.press("id:save-settings");
  await app.waitFor("text:设置已保存", { timeout: 15000 });
});
