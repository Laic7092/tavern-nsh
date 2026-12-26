import { expect, test } from "nsh/test";
import { openTestApp } from "./testUtils";

const TIMESTAMP_CHAT = JSON.stringify({
  user_name: "User",
  chat_metadata: {},
  messages: [
    {
      name: "Seraphina",
      is_user: false,
      is_system: false,
      send_date: "2026-01-01 10:00",
      mes: "带时间戳的回复",
    },
    {
      name: "User",
      is_user: true,
      is_system: false,
      send_date: "2026-01-01 10:01",
      mes: "用户消息",
    },
  ],
});

test("appearance preferences persist, apply and switch locale to English", async () => {
  const app = await openTestApp({ width: 1600, height: 900 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });
  await app.press("id:nav-settings");
  await app.waitFor("id:settings-panel", { timeout: 15000 });
  await app.press("id:settings-entry-appearance");
  await app.waitFor("id:appearance-panel", { timeout: 15000 });

  await app.press("id:appearance-locale-en");
  await app.waitUntil(
    () =>
      app.texts().some((text) => text.includes("Interface language")) &&
      app.texts().includes("English") &&
      app.texts().includes("My") &&
      app.texts().includes("Library"),
    { timeout: 15000 },
  );
  expect(app.texts().some((text) => text.includes("Accent theme"))).toBe(true);
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("Ocean")),
    { timeout: 15000 },
  );
  await app.wait(100);

  await app.press("id:appearance-accent-ocean");
  await app.wait(120);
  await app.press("id:appearance-chat-width-wide");
  await app.wait(120);
  await app.press("id:appearance-density-compact");
  await app.wait(120);
  await app.press("id:appearance-timestamps");
  await app.wait(120);
  await app.press("id:appearance-avatar-shape-rounded");
  await app.wait(120);
  await app.press("id:appearance-avatar-size-lg");
  await app.wait(150);

  // Returning to My keeps translated headings/entries and persisted controls.
  await app.press("id:nav-settings");
  await app.waitFor("id:settings-panel", { timeout: 15000 });
  expect(app.texts().some((text) => text.includes("Model & generation"))).toBe(
    true,
  );
  expect(
    app.texts().some((text) => text.includes("Extension packages")),
  ).toBe(true);
  await app.press("id:settings-entry-appearance");
  await app.waitFor("id:appearance-panel", { timeout: 15000 });
  expect(app.accessibility("id:appearance-chat-width-wide")?.selected).toBe(
    true,
  );
  expect(app.accessibility("id:appearance-density-compact")?.selected).toBe(
    true,
  );
  expect(app.accessibility("id:appearance-avatar-size-lg")?.selected).toBe(
    true,
  );

  await app.press("id:nav-chat");
  await app.waitFor("id:message-input", { timeout: 15000 });
  expect(app.texts()).toContain("Chat");
  expect(app.texts()).toContain("Library");
  expect(app.texts()).toContain("My");
  expect(app.texts()).toContain("Send");
  const sendStyle = app.viewStyle("id:send-button");
  expect(sendStyle?.backgroundColor).toBe("#0369a1ff");

  app.onPick(() => [
    {
      name: "timestamp.json",
      type: "application/json",
      data: new TextEncoder().encode(TIMESTAMP_CHAT),
    },
  ]);
  await app.press("id:import-chat");
  await app.waitFor("id:message-timestamp-0", { timeout: 15000 });
  expect(app.texts().some((text) => text.includes("2026-01-01 10:00"))).toBe(
    true,
  );
  const avatar = app.layout("id:message-avatar-0");
  expect(avatar?.width).toBe(40);
  const inner = app.layout("id:chat-messages-inner");
  expect(inner?.width ?? 0).toBeGreaterThan(900);
});
