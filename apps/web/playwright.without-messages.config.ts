import { defineConfig } from "@playwright/test";
import withMessages from "./playwright.config.ts";

const [api, web] = [withMessages.webServer ?? []].flat();
if (!api || !web) throw new Error("no servers");

/** النظام كما يبدأ: بلا مزود رسائل، فيُفعَّل حساب التاجر بحضوره */
export default defineConfig({
  ...withMessages,
  testDir: "./e2e/without-messages",
  projects: [{ name: "without-messages" }],
  webServer: [{ ...api, env: { MESSAGES: "off" } }, web],
});
