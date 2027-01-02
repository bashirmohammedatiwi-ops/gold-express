import { defineConfig } from "@playwright/test";
import withMessages from "./playwright.config.ts";

const [api, ...apps] = [withMessages.webServer ?? []].flat();
if (!api) throw new Error("no servers");

/** كما يُجرَّب على السيرفر الحقيقي: بلا رسائل، وبلا رمز واحد */
export default defineConfig({
  ...withMessages,
  testDir: "./without-codes",
  testIgnore: [],
  webServer: [{ ...api, env: { MESSAGES: "off", SIGN_IN_CODES: "off" } }, ...apps],
});
