import { defineConfig } from "@playwright/test";
import withMessages from "./playwright.config.ts";

const [api, web] = [withMessages.webServer ?? []].flat();
if (!api || !web) throw new Error("no servers");

/** الرموز مطفأة مؤقتاً: كلمة السر، وموافقة صاحب الحساب على جهازه الجديد من جهازه الأول */
export default defineConfig({
  ...withMessages,
  testDir: "./e2e/without-codes",
  projects: [{ name: "without-codes" }],
  webServer: [{ ...api, env: { MESSAGES: "off", SIGN_IN_CODES: "off" } }, web],
});
