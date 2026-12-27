import { defineConfig } from "@playwright/test";
import withMessages from "./playwright.config.ts";

const [api, ...apps] = [withMessages.webServer ?? []].flat();
if (!api) throw new Error("no servers");

/** النظام كما يبدأ: بلا مزود رسائل، فالرموز من تطبيق المصادقة والكلمات من يد إلى يد */
export default defineConfig({
  ...withMessages,
  testDir: "./without-messages",
  testIgnore: [],
  webServer: [{ ...api, env: { MESSAGES: "off" } }, ...apps],
});
