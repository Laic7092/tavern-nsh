import { expect, test } from "nsh/test";
import { openTestApp } from "./testUtils";

test("provider templates and provider parameters save through settings", async () => {
  const app = await openTestApp( { width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await app.press("id:open-panel");
  await app.waitFor("id:panel-sidebar", { timeout: 15000 });
  await app.press("id:panel-entry-api-connections");
  await app.waitFor("id:settings-model-panel", { timeout: 15000 });
  await app.press("id:settings-provider-select");
  await app.waitFor("role:option[Claude]", { timeout: 15000 });
  await app.press("role:option[Claude]");
  await app.waitFor("id:settings-base-url", { timeout: 15000 });
  expect(app.value("id:settings-base-url")).toBe("https://api.anthropic.com/v1");
  await app.type("id:settings-model", "claude-sonnet-4-5");
  await app.type("id:settings-key", "sk-ant-demo");
  await app.press("id:save-settings");
  await app.waitFor("text:设置已保存", { timeout: 15000 });
  await app.press("id:panel-entry-ai-config");
  await app.waitFor("id:settings-generation-panel", { timeout: 15000 });
  await app.press("id:toggle-settings-provider");
  await app.type("id:settings-top-k", "40");
  await app.press("id:settings-reasoning-high");
  await app.press("id:settings-include-reasoning-off");
  await app.press("id:settings-cache-1h");
  await app.press("id:save-generation-settings");
  await app.waitFor("text:设置已保存", { timeout: 15000 });
  await app.press("id:panel-entry-api-connections");
  await app.waitFor("id:settings-model-panel", { timeout: 15000 });
  await app.press("id:settings-provider-select");
  await app.waitFor("role:option[自定义接口]", { timeout: 15000 });
  await app.press("role:option[自定义接口]");
  await app.clear("id:settings-base-url");
  await app.type("id:settings-base-url", "http://127.0.0.1:9/v1");
  await app.clear("id:settings-model");
  await app.type("id:settings-model", "demo-model");
  await app.press("id:settings-format-openai_compat");
  await app.press("id:save-settings");
  await app.waitFor("text:设置已保存", { timeout: 15000 });
  await app.press("id:panel-entry-ai-config");
  await app.waitFor("id:settings-generation-panel", { timeout: 15000 });
  await app.press("id:settings-reasoning-auto");
  await app.press("id:settings-include-reasoning-default");
  await app.press("id:settings-cache-5m");
  await app.press("id:save-generation-settings");
  await app.waitFor("text:设置已保存", { timeout: 15000 });
});

test("provider settings validate errors and connection failures", async () => {
  const app = await openTestApp( { width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await app.press("id:open-panel");
  await app.waitFor("id:panel-sidebar", { timeout: 15000 });
  await app.press("id:panel-entry-api-connections");
  await app.waitFor("id:settings-model-panel", { timeout: 15000 });
  await app.press("id:settings-provider-select");
  await app.waitFor("role:option[自定义接口]", { timeout: 15000 });
  await app.press("role:option[自定义接口]");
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
  await app.press("id:save-settings");
  await app.waitFor("text:设置已保存", { timeout: 15000 });
  await app.press("id:panel-entry-ai-config");
  await app.waitFor("id:settings-generation-panel", { timeout: 15000 });
  await app.press("id:toggle-settings-provider");
  await app.clear("id:settings-top-k");
  await app.type("id:settings-top-k", "999");
  await app.press("id:save-generation-settings");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("top_k")),
    { timeout: 15000 },
  );
  await app.clear("id:settings-top-k");
  await app.press("id:panel-entry-api-connections");
  await app.waitFor("id:settings-model-panel", { timeout: 15000 });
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

test("provider catalog includes OpenCode Go and saves it", async () => {
  const app = await openTestApp({ width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await app.press("id:open-panel");
  await app.waitFor("id:panel-sidebar", { timeout: 15000 });
  await app.press("id:panel-entry-api-connections");
  await app.waitFor("id:settings-model-panel", { timeout: 15000 });
  await app.press("id:settings-provider-select");
  await app.waitFor("id:provider-picker-search", { timeout: 15000 });
  await app.type("id:provider-picker-search", "OpenCode Go");
  await app.waitFor("role:option[OpenCode Go]", { timeout: 15000 });
  await app.press("role:option[OpenCode Go]");
  await app.waitFor("id:settings-base-url", { timeout: 15000 });
  expect(app.value("id:settings-base-url")).toBe(
    "https://opencode.ai/inference/go/openai/v1",
  );
  await app.press("id:settings-model-select");
  await app.waitFor("id:model-picker-search", { timeout: 15000 });
  await app.type("id:model-picker-search", "kimi-k3.1-pro");
  await app.waitFor("role:option[kimi-k3.1-pro]", {
    timeout: 15000,
  });
  await app.press("role:option[kimi-k3.1-pro]");
  expect(app.value("id:settings-model")).toBe("kimi-k3.1-pro");
  await app.type("id:settings-key", "sk-go-demo");
  await app.press("id:save-settings");
  await app.waitFor("text:设置已保存", { timeout: 15000 });
});

test("custom request headers and extra body save through settings", async () => {
  const app = await openTestApp({ width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await app.press("id:open-panel");
  await app.waitFor("id:panel-sidebar", { timeout: 15000 });
  await app.press("id:panel-entry-api-connections");
  await app.waitFor("id:settings-model-panel", { timeout: 15000 });
  await app.press("id:toggle-settings-request");
  await app.clear("id:settings-base-url");
  await app.type("id:settings-base-url", "http://127.0.0.1:9/v1");
  await app.clear("id:settings-model");
  await app.type("id:settings-model", "demo-model");

  await app.press("id:settings-header-add");
  await app.waitFor("id:settings-header-name-0", { timeout: 15000 });
  await app.type("id:settings-header-name-0", "HTTP-Referer");
  expect(app.value("id:settings-header-name-0")).toBe("HTTP-Referer");
  await app.type("id:settings-header-value-0", "https://tavern.test");
  await app.press("id:settings-header-add");
  await app.waitFor("id:settings-header-name-1", { timeout: 15000 });
  await app.type("id:settings-header-name-1", "X-Tenant");
  await app.type("id:settings-header-value-1", "tenant-42");
  await app.press("id:settings-header-remove-1");
  await app.waitUntil(() => !app.shows("id:settings-header-name-1"), {
    timeout: 15000,
  });
  await app.press("id:settings-header-add");
  await app.waitFor("id:settings-header-name-1", { timeout: 15000 });
  await app.type("id:settings-header-name-1", "X-Tenant");
  await app.type("id:settings-header-value-1", "tenant-42");

  await app.type("id:settings-extra-body", "[]");
  await app.press("id:save-settings");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("额外请求体需要是 JSON 对象")),
    { timeout: 15000 },
  );

  await app.clear("id:settings-extra-body");
  await app.type("id:settings-extra-body", '{"thinking":{"type":"enabled"}}');
  await app.press("id:save-settings");
  await app.waitFor("text:设置已保存", { timeout: 15000 });
  expect(app.value("id:settings-header-name-0")).toBe("HTTP-Referer");
  expect(app.value("id:settings-header-value-0")).toBe("https://tavern.test");
  expect(app.value("id:settings-header-name-1")).toBe("X-Tenant");
  expect(app.value("id:settings-header-value-1")).toBe("tenant-42");
  expect((app.value("id:settings-extra-body") ?? "").includes("thinking")).toBe(true);
});
