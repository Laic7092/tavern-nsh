import { expect, test } from "nsh/test";
import { openTestApp } from "./testUtils";

test("persona library supports create, edit, activate, duplicate and delete", async () => {
  const app = await openTestApp({ width: 1200, height: 900 });
  app.onDialog(() => "删除");
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await app.press("id:open-manage");
  await app.press("id:library-tab-persona");
  await app.waitFor("id:persona-panel", { timeout: 15000 });
  await app.waitFor("id:persona-user-name", { timeout: 15000 });

  await app.clear("id:persona-user-name");
  await app.type("id:persona-user-name", "旅人");
  await app.type("id:persona-content", "旅者人设");
  await app.waitFor("role:button[编辑人设 旅人]", { timeout: 15000 });
  await app.waitFor("text:用户人设已保存", { timeout: 15000 });

  await app.press("id:persona-new");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("已创建人设")),
    { timeout: 15000 },
  );
  await app.waitUntil(
    () => (app.value("id:persona-user-name") ?? "").includes("新人设"),
    { timeout: 15000 },
  );
  await app.clear("id:persona-user-name");
  await app.type("id:persona-user-name", "第二人设");
  await app.clear("id:persona-content");
  await app.type("id:persona-content", "第二描述");
  await app.waitFor("role:button[设 第二人设 为默认人设]", {
    timeout: 15000,
  });
  await app.waitFor("text:用户人设已保存", { timeout: 15000 });

  await app.press("role:button[设 第二人设 为默认人设]");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("已设为默认人设：第二人设")),
    { timeout: 15000 },
  );

  await app.press("role:button[更多人设操作 第二人设]");
  await app.waitFor("text:复制", { timeout: 15000 });
  await app.press("text:复制");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("已复制人设：第二人设 副本")),
    { timeout: 15000 },
  );
  await app.waitFor("role:button[更多人设操作 第二人设 副本]", {
    timeout: 15000,
  });
  await app.press("role:button[更多人设操作 第二人设 副本]");
  await app.waitFor("text:删除", { timeout: 15000 });
  await app.press("text:删除");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("已删除人设：第二人设 副本")),
    { timeout: 15000 },
  );
  await app.waitUntil(
    () => !app.shows("role:button[更多人设操作 第二人设 副本]"),
    { timeout: 15000 },
  );

  await app.press("role:button[编辑人设 旅人]");
  await app.waitFor("id:persona-user-name", { timeout: 15000 });
  expect(app.value("id:persona-user-name")).toBe("旅人");
  expect(app.value("id:persona-content")).toBe("旅者人设");

  await app.press("role:button[设 旅人 为默认人设]");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("已设为默认人设：旅人")),
    { timeout: 15000 },
  );

  await app.press("id:overlay-close");
  await app.waitFor("id:chat-context", { timeout: 15000 });
  await app.press("id:chat-context");
  await app.waitFor("id:prompt-preview-button", { timeout: 15000 });
  await app.press("id:prompt-preview-button");
  await app.waitFor("id:prompt-preview-panel", { timeout: 15000 });
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("旅者人设")),
    { timeout: 15000 },
  );

  await app.press("id:open-manage");
  await app.press("id:library-tab-persona");
  await app.waitFor("id:persona-panel", { timeout: 15000 });
  await app.waitUntil(
    () => {
      const name = app.value("id:persona-user-name") ?? "";
      return name === "旅人";
    },
    { timeout: 15000 },
  );
});
