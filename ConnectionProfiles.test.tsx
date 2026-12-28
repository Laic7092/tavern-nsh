import { expect, test } from "nsh/test";
import { openTestApp } from "./testUtils";

async function openModelSettings(app: Awaited<ReturnType<typeof openTestApp>>) {
  await app.press("id:open-panel");
  await app.waitFor("id:panel-sidebar", { timeout: 15000 });
  await app.press("id:panel-entry-api-connections");
  await app.waitFor("id:settings-model-panel", { timeout: 15000 });
  await app.waitFor("id:settings-profile-select", { timeout: 15000 });
}

test("connection profiles migrate, create, switch, rename and delete", async () => {
  const app = await openTestApp({ width: 1200, height: 900 });
  app.onDialog(() => "删除");
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await openModelSettings(app);

  // Existing configuration is migrated into a default profile.
  expect(app.texts().some((text) => text.includes("默认连接"))).toBe(true);

  await app.press("id:settings-profile-new");
  await app.waitFor("id:settings-profile-name-input", { timeout: 15000 });
  await app.clear("id:settings-profile-name-input");
  await app.type("id:settings-profile-name-input", "本地A");
  await app.press("id:settings-profile-save-confirm");
  await app.waitFor("text:已创建连接配置：本地A", { timeout: 15000 });

  // Use a local preset and text completion format.
  await app.press("id:settings-provider-select");
  await app.waitFor("role:option[Ollama]", { timeout: 15000 });
  await app.press("role:option[Ollama]");
  expect(app.value("id:settings-base-url")).toBe("http://localhost:11434/v1");
  await app.press("id:settings-format-text_completion");
  await app.clear("id:settings-model");
  await app.type("id:settings-model", "llama3.1");
  await app.press("id:save-settings");
  await app.waitFor("text:设置已保存", { timeout: 15000 });

  // Create a second profile and configure it as a custom endpoint.
  await app.press("id:settings-profile-new");
  await app.waitFor("id:settings-profile-name-input", { timeout: 15000 });
  await app.clear("id:settings-profile-name-input");
  await app.type("id:settings-profile-name-input", "云端B");
  await app.press("id:settings-profile-save-confirm");
  await app.waitFor("text:已创建连接配置：云端B", { timeout: 15000 });
  await app.press("id:settings-provider-select");
  await app.waitFor("role:option[自定义接口]", { timeout: 15000 });
  await app.press("role:option[自定义接口]");
  await app.clear("id:settings-base-url");
  await app.type("id:settings-base-url", "http://127.0.0.1:9/v1");
  await app.press("id:settings-format-openai_compat");
  await app.clear("id:settings-model");
  await app.type("id:settings-model", "cloud-model");
  await app.press("id:save-settings");
  await app.waitFor("text:设置已保存", { timeout: 15000 });

  // Switch back to profile A: the form mirrors the active profile's config.
  await app.press("id:settings-profile-select");
  await app.waitFor("role:option[本地A]", { timeout: 15000 });
  await app.press("role:option[本地A]");
  await app.waitFor("text:已切换连接配置：本地A", { timeout: 15000 });
  expect(app.value("id:settings-base-url")).toBe("http://localhost:11434/v1");
  expect(app.value("id:settings-model")).toBe("llama3.1");

  await app.press("id:settings-profile-more");
  await app.waitFor("id:settings-profile-rename", { timeout: 15000 });
  await app.press("id:settings-profile-rename");
  await app.waitFor("id:settings-profile-name-input", { timeout: 15000 });
  await app.clear("id:settings-profile-name-input");
  await app.type("id:settings-profile-name-input", "本地A2");
  await app.press("id:settings-profile-save-confirm");
  await app.waitFor("text:连接配置已重命名为：本地A2", { timeout: 15000 });

  await app.press("id:settings-profile-select");
  await app.waitFor("role:option[云端B]", { timeout: 15000 });
  await app.press("role:option[云端B]");
  await app.waitFor("text:已切换连接配置：云端B", { timeout: 15000 });
  expect(app.value("id:settings-base-url")).toBe("http://127.0.0.1:9/v1");
  expect(app.value("id:settings-model")).toBe("cloud-model");

  await app.press("id:settings-profile-more");
  await app.waitFor("id:settings-profile-delete", { timeout: 15000 });
  await app.press("id:settings-profile-delete");
  await app.waitFor("text:连接配置已删除", { timeout: 15000 });
  await app.press("id:settings-profile-select");
  await app.waitUntil(
    () =>
      app.texts().some((text) => text.includes("本地A2")) &&
      !app.texts().some((text) => text.includes("云端B")),
    { timeout: 15000 },
  );
});
