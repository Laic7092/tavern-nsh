import { expect, test } from "nsh/test";
import { openTestApp } from "./testUtils";

test("mobile layout switches panes and keeps navigation usable", async () => {
  const app = await openTestApp( { width: 420, height: 780 });
  await app.waitFor("id:character-switcher", { timeout: 30000 });
  await app.press("id:character-switcher");
  await app.waitFor("id:character-row-Seraphina", { timeout: 15000 });
  await app.press("id:character-row-Seraphina");
  await app.waitFor("id:message-input", { timeout: 15000 });
  await app.press("id:chat-back");
  await app.waitFor("id:character-switcher", { timeout: 15000 });
  await app.press("id:nav-library");
  await app.press("id:library-tab-characters");
  await app.waitFor("id:characters-search", { timeout: 15000 });
  await app.press("id:character-list-row-Seraphina");
  await app.waitFor("id:character-detail", { timeout: 15000 });
  await app.press("id:character-back");
  await app.waitFor("id:characters-search", { timeout: 15000 });
  await app.press("id:nav-library");
  await app.press("id:library-tab-worldinfo");
  await app.waitFor("id:world-import", { timeout: 15000 });
  await app.press("id:nav-settings");
  await app.waitFor("id:settings-panel", { timeout: 15000 });
  const panel = app.layout("id:settings-panel");
  expect(panel?.width ?? 0).toBeLessThanOrEqual(420);
});
