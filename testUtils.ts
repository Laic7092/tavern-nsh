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
