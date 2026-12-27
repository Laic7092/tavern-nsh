import { open } from "nsh/test";
import type { App, OpenOptions } from "nsh/test";

export async function openTestApp(
  options: Omit<OpenOptions, "host"> = {},
): Promise<App> {
  return open("./App.tsx", {
    ...options,
    host: { params: { isolatedTestData: true, testHost: true } },
  });
}

/** Confirm the in-app import sheet's local-file action (opens the OS picker). */
export async function pickDeviceFile(app: App) {
  await app.waitFor("id:file-picker-dialog", { timeout: 15000 });
  await app.press("id:file-picker-device");
}
