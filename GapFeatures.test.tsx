import { expect, test } from "nsh/test";
import { openTestApp } from "./testUtils";

test("slash pipes feed command output through {{pipe}}", async () => {
  const app = await openTestApp({ width: 1200, height: 900 });
  await app.waitFor("text:Seraphina", { timeout: 30000 });

  await app.type("id:message-input", "/setvar hero 阿明 | /pass 你好 {{pipe}}");
  await app.press("id:send-button");
  await app.waitUntil(() => app.value("id:message-input") === "你好 阿明", {
    timeout: 15000,
  });

  await app.clear("id:message-input");
  await app.type("id:message-input", "/echo hi | /setvar word {{pipe}} | /getvar word");
  await app.press("id:send-button");
  await app.waitUntil(
    () => app.texts().some((text) => text.includes("变量 word=hi")),
    { timeout: 15000 },
  );
});
