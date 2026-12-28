import { expect, test } from "nsh/test";
import { openTestApp, pickDeviceFile } from "./testUtils";

test("quick replies can be created, edited, used and deleted", async () => {
  const app = await openTestApp( { width: 1200, height: 800 });
  app.onDialog(() => "删除");
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await app.press("id:open-panel");
  await app.press("id:panel-entry-extensions");
  await app.press("id:panel-tab-extensions-quickreplies");
  await app.waitFor("id:quick-reply-new", { timeout: 15000 });
  await app.press("id:quick-reply-new");
  await app.waitFor("id:quick-reply-editor");
  await app.clear("id:quick-reply-set-name");
  await app.type("id:quick-reply-set-name", "测试快捷集");
  await app.type("id:quick-reply-label-0", "招呼");
  await app.type("id:quick-reply-message-0", "你好，旅人");
  await app.press("id:quick-reply-add-item");
  await app.waitFor("id:quick-reply-item-1");
  await app.type("id:quick-reply-label-1", "告别");
  await app.type("id:quick-reply-message-1", "后会有期");
  await app.waitFor("id:quick-reply-set-测试快捷集", { timeout: 15000 });
  expect(app.texts().some((text) => text.includes("已保存"))).toBe(true);
  await app.press("id:quick-reply-copy-1");
  await app.waitUntil(
    () => app.clipboard() === "后会有期",
    { timeout: 15000 },
  );
  await app.press("id:quick-reply-use-0");
  await app.waitFor("id:message-input", { timeout: 15000 });
  expect(app.value("id:message-input")).toBe("你好，旅人");
  await app.press("id:open-panel");
  await app.press("id:panel-entry-extensions");
  await app.press("id:panel-tab-extensions-quickreplies");
  await app.waitFor("id:quick-reply-set-测试快捷集", { timeout: 15000 });
  await app.press("id:quick-reply-set-测试快捷集");
  await app.waitFor("id:quick-reply-delete-set");
  await app.press("id:quick-reply-delete-set");
  await app.waitUntil(() => !app.shows("id:quick-reply-set-测试快捷集"), {
    timeout: 15000,
  });
});

test("global search finds quick replies and opens them", async () => {
  const app = await openTestApp( { width: 1200, height: 800 });
  app.onDialog(() => "删除");
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await app.press("id:open-panel");
  await app.press("id:panel-entry-extensions");
  await app.press("id:panel-tab-extensions-quickreplies");
  await app.waitFor("id:quick-reply-new", { timeout: 15000 });
  await app.press("id:quick-reply-new");
  await app.waitFor("id:quick-reply-editor");
  await app.clear("id:quick-reply-set-name");
  await app.type("id:quick-reply-set-name", "星河检索集");
  await app.type("id:quick-reply-label-0", "星标");
  await app.type("id:quick-reply-message-0", "星河流转的秘密藏在旧塔之下");
  await app.waitFor("id:quick-reply-set-星河检索集", { timeout: 15000 });
  await app.press("id:overlay-close");
  await app.press("id:open-search");
  await app.waitFor("id:search-input", { timeout: 15000 });
  await app.type("id:search-input", "星河流转");
  await app.press("id:search-button");
  await app.waitFor("id:search-result-0", { timeout: 15000 });
  expect(app.texts().some((text) => text.includes("星河流转的秘密"))).toBe(true);
  await app.press("id:search-open-0");
  await app.waitFor("id:quick-reply-set-星河检索集", { timeout: 15000 });
  await app.press("id:overlay-close");
  await app.press("id:open-search");
  await app.waitFor("id:search-input", { timeout: 15000 });
  await app.clear("id:search-input");
  await app.type("id:search-input", "Seraphina");
  await app.press("id:search-button");
  await app.waitFor("id:search-result-0", { timeout: 15000 });
  expect(app.texts().some((text) => text.includes("角色"))).toBe(true);
  await app.press("id:search-filter-chat");
  expect(app.texts().some((text) => text.includes("聊天"))).toBe(true);
});

test("backup export and import restores quick reply data", async () => {
  const app = await openTestApp( { width: 1200, height: 800 });
  app.onDialog(() => "删除");
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await app.press("id:open-panel");
  await app.press("id:panel-entry-extensions");
  await app.press("id:panel-tab-extensions-quickreplies");
  await app.waitFor("id:quick-reply-new", { timeout: 15000 });
  await app.press("id:quick-reply-new");
  await app.waitFor("id:quick-reply-editor");
  await app.clear("id:quick-reply-set-name");
  await app.type("id:quick-reply-set-name", "备份保真集");
  await app.type("id:quick-reply-label-0", "保真");
  await app.type("id:quick-reply-message-0", "这份内容需要通过备份恢复");
  await app.waitFor("id:quick-reply-set-备份保真集", { timeout: 15000 });
  await app.press("id:overlay-close");
  await app.press("id:open-panel");
  await app.waitFor("id:panel-sidebar", { timeout: 15000 });
  await app.press("id:panel-entry-user-settings");
  await app.press("id:panel-tab-user-settings-data");
  await app.waitFor("id:backup-panel", { timeout: 15000 });
  await app.waitFor("id:backup-export", { timeout: 15000 });
  await app.press("id:backup-export");
  await app.waitFor("id:backup-notice", { timeout: 15000 });
  const raw = app.clipboard();
  expect(typeof raw).toBe("string");
  const backupText = raw as string;
  expect(backupText.includes("tavern-nsh-backup")).toBe(true);
  const parsed = JSON.parse(backupText) as { files: { path: string }[] };
  expect(
    parsed.files.some((file) => file.path.includes("QuickReplies/")),
  ).toBe(true);
  expect(parsed.files.some((file) => file.path.endsWith("secrets.json"))).toBe(false);
  await app.press("id:overlay-close");
  await app.press("id:open-panel");
  await app.press("id:panel-entry-extensions");
  await app.press("id:panel-tab-extensions-quickreplies");
  await app.waitFor("id:quick-reply-set-备份保真集", { timeout: 15000 });
  await app.press("id:quick-reply-set-备份保真集");
  await app.waitFor("id:quick-reply-delete-set");
  await app.press("id:quick-reply-delete-set");
  await app.waitUntil(() => !app.shows("id:quick-reply-set-备份保真集"), {
    timeout: 15000,
  });
  await app.press("id:overlay-close");
  await app.press("id:open-panel");
  await app.waitFor("id:panel-sidebar", { timeout: 15000 });
  await app.press("id:panel-entry-user-settings");
  await app.press("id:panel-tab-user-settings-data");
  await app.waitFor("id:backup-panel", { timeout: 15000 });
  await app.waitFor("id:backup-import", { timeout: 15000 });
  app.onPick(() => [
    {
      name: "tavern-backup.json",
      type: "application/json",
      data: new TextEncoder().encode(backupText),
    },
  ]);
  await app.press("id:backup-import");
  await pickDeviceFile(app);
  await app.waitFor("id:backup-import-summary", { timeout: 30000 });
  expect(app.texts().some((text) => text.includes("已导入备份"))).toBe(true);
  await app.press("id:overlay-close");
  await app.press("id:open-panel");
  await app.press("id:panel-entry-extensions");
  await app.press("id:panel-tab-extensions-quickreplies");
  await app.waitFor("id:quick-reply-set-备份保真集", { timeout: 15000 });
  await app.press("id:quick-reply-set-备份保真集");
  await app.waitFor("id:quick-reply-message-0", { timeout: 15000 });
  expect(app.value("id:quick-reply-message-0")).toBe(
    "这份内容需要通过备份恢复",
  );
});
