import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, type Page } from "@playwright/test";
import { PASSWORD } from "../helpers.ts";

/** فريق «أزياء ليان النجف» في بيانات التجربة، راجع apps/api/src/cli/seed-merchant-team.ts */
export const OWNER = { phone: "07821000030", session: "e2e/.auth/portal-owner.json" };
export const PACKING = { phone: "07700000023", session: "e2e/.auth/portal-packing.json" };
export const ACCOUNTANT = { phone: "07700000024", session: "e2e/.auth/portal-accountant.json" };

/** سجل السيرفر، وفيه الرسائل التي كانت ستصل الهواتف */
export const MESSAGES_FILE = resolve(import.meta.dirname, "../.auth/messages.txt");

const messagesTo = (phone: string): string[] =>
  existsSync(MESSAGES_FILE)
    ? readFileSync(MESSAGES_FILE, "utf8")
        .split("\n")
        .filter((line) => line.startsWith(`[message to ${phone}]`))
    : [];

/** الرمز الذي وصل بعد ما يفعله ask */
export async function codeAfter(phone: string, ask: () => Promise<unknown>): Promise<string> {
  const before = messagesTo(phone).length;
  await ask();
  await expect.poll(() => messagesTo(phone).length).toBeGreaterThan(before);
  const code = /\d{6}/.exec(messagesTo(phone).at(-1)?.split("]")[1] ?? "")?.[0];
  if (!code) throw new Error(`no code for ${phone}`);
  return code;
}

export async function enter(page: Page, phone: string): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("رقم الموبايل").fill(phone);
  await page.getByLabel("كلمة السر").fill(PASSWORD);
  await page.getByRole("button", { name: "دخول" }).click();
}

/** يدخل من جهاز جديد: كلمته، ثم الرمز الذي وصل هاتفه */
export async function signIn(page: Page, phone: string): Promise<void> {
  const code = await codeAfter(phone, () => enter(page, phone));
  await page.getByLabel("الرمز", { exact: true }).fill(code);
  await page.getByRole("button", { name: "ادخل" }).click();
  await expect(page.getByRole("navigation", { name: "الأقسام" }).first()).toBeVisible();
}

/** قسم من القائمة على الحاسوب */
export const openSection = (page: Page, name: string) =>
  page.getByRole("navigation", { name: "الأقسام" }).getByRole("link", { name }).first().click();
