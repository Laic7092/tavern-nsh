import { expect, test } from "nsh/test";
import { open } from "nsh/test";
import { openTestApp } from "./testUtils";

async function openPathPickerApp() {
  return open("./App.tsx", {
    width: 1200,
    height: 800,
    host: { params: { isolatedTestData: true, testHost: true, pathPicker: true } },
  });
}

test("terminal path picker imports a character from a typed path", async () => {
  const app = await openPathPickerApp();
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await app.press("id:nav-library");
  await app.press("id:library-tab-characters");
  await app.waitFor("id:characters-import", { timeout: 15000 });
  await app.press("id:characters-import");
  await app.waitFor("id:file-picker-dialog", { timeout: 15000 });
  expect(app.shows("id:file-picker-path")).toBe(true);
  await app.type(
    "id:file-picker-path",
    "demo-data/default-user/characters/default_Seraphina.png",
  );
  await app.press("id:file-picker-confirm");
  await app.waitUntil(() => !app.shows("id:file-picker-dialog"), {
    timeout: 15000,
  });
  await app.waitFor("id:characters-notice", { timeout: 15000 });
  expect(
    app.texts().some((text) => text.includes("已导入：Seraphina")),
  ).toBe(true);
});

test("terminal file browser navigates directories and imports by clicking a file", async () => {
  const app = await openPathPickerApp();
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await app.press("id:nav-library");
  await app.press("id:library-tab-characters");
  await app.waitFor("id:characters-import", { timeout: 15000 });
  await app.press("id:characters-import");
  await app.waitFor("id:file-picker-dialog", { timeout: 15000 });

  await app.type("id:file-picker-path", "demo-data/default-user/characters");
  await app.press("id:file-picker-confirm");
  await app.waitFor("id:file-picker-file-default_Seraphina.png", {
    timeout: 15000,
  });
  await app.waitFor("id:file-picker-up", { timeout: 15000 });
  await app.press("id:file-picker-up");
  await app.waitFor("id:file-picker-dir-characters", { timeout: 15000 });
  await app.waitFor("id:file-picker-dir-chats", { timeout: 15000 });
  await app.press("id:file-picker-dir-characters");
  await app.waitFor("id:file-picker-file-default_Seraphina.png", {
    timeout: 15000,
  });
  await app.press("id:file-picker-file-default_Seraphina.png");
  await app.waitUntil(() => !app.shows("id:file-picker-dialog"), {
    timeout: 15000,
  });
  await app.waitFor("id:characters-notice", { timeout: 15000 });
  expect(
    app.texts().some((text) => text.includes("已导入：Seraphina")),
  ).toBe(true);
});

test("terminal file picker reports unreadable paths and cancels cleanly", async () => {
  const app = await openPathPickerApp();
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await app.press("id:nav-library");
  await app.press("id:library-tab-worldinfo");
  await app.waitFor("id:world-import", { timeout: 15000 });
  await app.press("id:world-import");
  await app.waitFor("id:file-picker-dialog", { timeout: 15000 });
  await app.type("id:file-picker-path", "/definitely/missing/lore.json");
  await app.press("id:file-picker-confirm");
  await app.waitFor("id:file-picker-error", { timeout: 15000 });
  expect(app.shows("id:file-picker-dialog")).toBe(true);
  expect(
    app.texts().some((text) => text.includes("读取文件失败")),
  ).toBe(true);
  await app.press("id:file-picker-cancel");
  await app.waitUntil(() => !app.shows("id:file-picker-dialog"), {
    timeout: 15000,
  });
});

test("link import validates the URL and reports the error in the dialog", async () => {
  const app = await openPathPickerApp();
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await app.press("id:nav-library");
  await app.press("id:library-tab-characters");
  await app.waitFor("id:characters-import", { timeout: 15000 });
  await app.press("id:characters-import");
  await app.waitFor("id:file-picker-dialog", { timeout: 15000 });
  await app.press("id:file-picker-source-url");
  await app.waitFor("id:file-picker-url", { timeout: 15000 });
  await app.type("id:file-picker-url", "ftp://example.com/card.png");
  await app.press("id:file-picker-url-confirm");
  await app.waitFor("id:file-picker-url-error", { timeout: 15000 });
  expect(
    app.texts().some((text) => text.includes("http:// 或 https://")),
  ).toBe(true);
  expect(app.shows("id:file-picker-dialog")).toBe(true);
  await app.press("id:file-picker-cancel");
  await app.waitUntil(() => !app.shows("id:file-picker-dialog"), {
    timeout: 15000,
  });
});

test("import always opens the in-app sheet with local file and network link choices", async () => {
  const app = await openTestApp({ width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await app.press("id:nav-library");
  await app.press("id:library-tab-characters");
  await app.waitFor("id:characters-import", { timeout: 15000 });
  await app.press("id:characters-import");
  await app.waitFor("id:file-picker-dialog", { timeout: 15000 });
  await app.waitFor("id:file-picker-source-device", { timeout: 15000 });
  await app.waitFor("id:file-picker-source-url", { timeout: 15000 });
  // The dialog opens on local file; it does not launch the OS picker by itself.
  await app.waitFor("id:file-picker-device", { timeout: 15000 });
  expect(app.shows("id:file-picker-url")).toBe(false);
  const activeBg = app.viewStyle("id:file-picker-source-device")?.backgroundColor;
  expect(activeBg).toBeTruthy();
  await app.press("id:file-picker-source-url");
  await app.waitFor("id:file-picker-url", { timeout: 15000 });
  expect(app.accessibility("id:file-picker-source-url")?.selected).toBe(true);
  expect(app.accessibility("id:file-picker-source-device")?.selected).toBe(false);
  expect(app.viewStyle("id:file-picker-source-url")?.backgroundColor).toBe(activeBg);
  expect(app.viewStyle("id:file-picker-source-device")?.backgroundColor).not.toBe(activeBg);
  await app.press("id:file-picker-source-device");
  await app.waitFor("id:file-picker-device", { timeout: 15000 });
  expect(app.accessibility("id:file-picker-source-device")?.selected).toBe(true);
  expect(app.viewStyle("id:file-picker-source-device")?.backgroundColor).toBe(activeBg);
  await app.press("id:file-picker-cancel");
  await app.waitUntil(() => !app.shows("id:file-picker-dialog"), {
    timeout: 15000,
  });
});
