import { expect, test } from "nsh/test";
import { openTestApp, pickDeviceFile } from "./testUtils";

function base64Bytes(encoded: string): Uint8Array {
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

const PNG_BYTES = base64Bytes(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=",
);

test("chat composer attaches files, removes pending chips, sends and renders persisted attachments", async () => {
  const app = await openTestApp({ width: 1200, height: 800 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });

  // Configure a local dummy endpoint so sending persists the user message
  // before the background generation request fails.
  await app.press("id:open-panel");
  await app.waitFor("id:panel-sidebar", { timeout: 15000 });
  await app.press("id:panel-entry-api-connections");
  await app.waitFor("id:settings-model-panel", { timeout: 15000 });
  await app.clear("id:settings-base-url");
  await app.type("id:settings-base-url", "http://");
  await app.clear("id:settings-model");
  await app.type("id:settings-model", "demo-model");
  await app.press("id:save-settings");
  await app.waitFor("text:设置已保存", { timeout: 15000 });
  await app.press("id:overlay-close");
  await app.waitFor("id:message-input", { timeout: 15000 });

  app.onPick(() => [
    {
      name: "notes.txt",
      type: "text/plain",
      data: new TextEncoder().encode("attachment notes"),
    },
  ]);
  await app.press("id:chat-input-actions");
  await app.press("id:input-action-attach");
  await app.waitFor("id:file-picker-dialog", { timeout: 15000 });
  expect(app.shows("id:file-picker-device")).toBe(true);
  expect(app.shows("id:pending-attachment-0")).toBe(false);
  await app.press("id:file-picker-device");
  await app.waitFor("id:pending-attachment-0", { timeout: 15000 });
  expect(app.shows("id:file-picker-dialog")).toBe(false);
  expect(app.texts()).toContain("notes.txt");
  await app.press("id:remove-pending-attachment-0");
  await app.waitUntil(() => !app.shows("id:pending-attachment-0"), {
    timeout: 15000,
  });

  app.onPick(() => [
    {
      name: "cat.png",
      type: "image/png",
      data: PNG_BYTES,
    },
  ]);
  await app.press("id:chat-input-actions");
  await app.press("id:input-action-attach");
  await pickDeviceFile(app);
  await app.waitFor("id:pending-attachment-0", { timeout: 15000 });
  expect(app.shows("id:file-picker-dialog")).toBe(false);
  await app.waitFor("id:pending-attachment-image-0", { timeout: 15000 });
  expect(app.texts()).toContain("cat.png");
  expect(app.enabled("id:send-button")).toBe(true);

  await app.type("id:message-input", "看看这张图");
  await app.press("id:send-button");
  await app.waitFor("id:message-attachments-1", { timeout: 15000 });
  await app.waitFor("id:message-attachment-image-1-0", { timeout: 15000 });
  expect(app.texts()).toContain("看看这张图");
  await app.waitFor("id:message-attachment-remove-1-0", { timeout: 15000 });

  await app.press("id:message-attachment-remove-1-0");
  await app.waitFor("text:已移除附件", { timeout: 5000 });
  await app.waitUntil(
    () => !app.shows("id:message-attachments-1"),
    { timeout: 15000 },
  );

  // Remaining original message is still intact and persisted.
  await app.waitFor("text:Seraphina", { timeout: 15000 });
});
