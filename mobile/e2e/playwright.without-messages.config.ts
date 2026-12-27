import { defineConfig } from "@playwright/test";
import withMessages from "./playwright.config.ts";

const [api, ...apps] = [withMessages.webServer ?? []].flat();
if (!api) throw new Error("no servers");

/** النظام كما يبدأ: بلا مزود رسائل، فالرموز من تطبيق المصادقة والكلمات من يد إلى يد */
export default defineConfig({
  ...withMessages,
  testDir: "./without-messages",
  testIgnore: [],
  // الهاتف يسأل عن قرار مديره كل 5 ثوانٍ
  expect: { timeout: 15_000 },
  webServer: [{ ...api, env: { MESSAGES: "off" } }, ...apps],
});
