/** الرموز مطفأة: يدخل صاحب الحساب بكلمته وحدها، ويوافق على جهازه الثاني من الأول */
import type { ActivationStarted } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { slot } from "../addresses.ts";
import { MANAGER, shot, signedInOnce } from "../helpers.ts";

const PORTAL = `http://portal.localhost:${3100 + slot}`;
const SHOP = "عطور الشرق النجف";
const OWN = "his-own-pass-2026";
const CHANGED = "after-a-doubt-2026";

async function enter(page: Page, phone: string, password: string) {
  await page.goto(`${PORTAL}/login`);
  await page.getByLabel("رقم الموبايل").fill(phone);
  await page.getByLabel("كلمة السر").fill(password);
  await page.getByRole("button", { name: "دخول" }).click();
}

test("أول جهاز يدخل بلا رمز، والثاني بعد «نعم، أنا»، وكلمة جديدة تُخرجه", async ({
  browser,
  playwright,
  baseURL,
}) => {
  const origin = baseURL ?? "";
  const storageState = await signedInOnce(playwright, origin, MANAGER.phone);
  const desk = await playwright.request.newContext({
    ...{ baseURL: origin, storageState, extraHTTPHeaders: { origin } },
  });
  const found = await desk.get("/api/merchants", { params: { q: SHOP } });
  const { items } = (await found.json()) as { items: { id: number }[] };
  const started = await desk.post(`/api/merchants/${items[0]?.id}/activation`, {
    data: { phone: null },
  });
  expect(started.ok(), await started.text()).toBe(true);
  const { activation, temporaryPassword } = (await started.json()) as ActivationStarted;

  const first = await (await browser.newContext()).newPage();
  await enter(first, activation.phone, temporaryPassword);
  await first.getByLabel("كلمة السر الجديدة").fill(OWN);
  await first.getByLabel("اكتبها مرة ثانية").fill(OWN);
  await first.getByRole("button", { name: "احفظ وادخل" }).click();
  await expect(first.getByText("حسابك ينتظر موافقة الإدارة")).toBeVisible();

  const second = await (await browser.newContext()).newPage();
  await enter(second, activation.phone, OWN);
  await expect(second.getByText("وافق من جهازك الأول")).toBeVisible();
  await expect(second.getByText(/رمز/)).toHaveCount(0);
  await shot(second, "device-waits");
  await expect(first.getByText("جهاز جديد يريد الدخول إلى حسابك. هل هذا أنت؟")).toBeVisible();
  await shot(first, "device-asks");
  await first.getByRole("button", { name: "نعم، أنا" }).click();
  await expect(second.getByText("حسابك ينتظر موافقة الإدارة")).toBeVisible();

  const third = await (await browser.newContext()).newPage();
  await enter(third, activation.phone, OWN);
  await second.getByRole("button", { name: "لا، امنعه" }).click();
  await expect(third.getByText(/رُفض هذا الجهاز/)).toBeVisible();

  await first.goto(`${PORTAL}/account`);
  await first.getByRole("button", { name: "غيّر كلمة السر" }).click();
  const dialog = first.getByRole("dialog");
  await dialog.getByLabel("كلمة السر الحالية").fill(OWN);
  await dialog.getByLabel("كلمة السر الجديدة").fill(CHANGED);
  await dialog.getByLabel("اكتبها مرة ثانية").fill(CHANGED);
  await shot(first, "own-password");
  await dialog.getByRole("button", { name: "غيّرها" }).click();
  await expect(dialog).toHaveCount(0);
  await second.reload();
  await expect(second.getByRole("button", { name: "دخول" })).toBeVisible();
  await first.reload();
  await expect(first.getByRole("button", { name: "غيّر كلمة السر" })).toBeVisible();
});
