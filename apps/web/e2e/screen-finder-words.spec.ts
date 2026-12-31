import type { Me } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { ADMIN } from "./helpers.ts";

test.use({ storageState: ADMIN.session });

async function finder(page: Page) {
  await page.goto("/account");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog", { name: "اذهب إلى شاشة" });
  const search = dialog.getByRole("combobox", { name: "اسم الشاشة" });
  await expect(search).toBeFocused();
  return { dialog, search };
}

test("أسماء العمل العراقية مع التشكيل والتطويل وكلمات من الشرح", async ({ page }) => {
  const { dialog, search } = await finder(page);
  for (const [phrase, href] of [
    ["تَـنْسِيب مُوَقَّت", "/users/covers"],
    ["تخويل المستخدمين", "/settings/roles"],
    ["كَـاتِب وصولات", "/shipments/entry"],
    ["تصفية ذمة المندوب", "/cash"],
    ["رواجع التجار", "/returns"],
    ["أميـن المخزن", "/store"],
    ["طلبات متلكيه", "/reports/stuck"],
    // «تنسيب» من مرادفات العمل و«لاحقاً» من شرح الشاشة.
    ["تنسيب لاحقا", "/users/covers"],
  ] as const) {
    await search.fill(phrase);
    await expect(dialog.getByRole("option").first(), phrase).toHaveAttribute("href", href);
  }
});

test("يتبدل الفهرس داخل النافذة نفسها مع القسم الاختياري وصلاحيات الموظف", async ({ page }) => {
  await page.clock.install();
  let limited = false;
  let carriers = true;
  await page.route("**/api/auth/me", async (route) => {
    const response = await route.fetch();
    const me: Me = await response.json();
    if (limited) me.user.permissions = ["dashboard.use"];
    await route.fulfill({ response, json: me });
  });
  await page.route("**/api/modules", (route) =>
    route.fulfill({ json: [{ name: "carriers", isOn: carriers }] }),
  );
  const { dialog, search } = await finder(page);
  const refresh = async (url: string) => {
    await page.clock.fastForward(65_000);
    const refreshed = page.waitForResponse(url);
    await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
    await refreshed;
  };
  await search.fill("ناقل خارجي");
  await expect(dialog.getByRole("option").first()).toHaveAttribute("href", "/carriers");
  carriers = false;
  await refresh("**/api/modules");
  await expect(dialog.getByRole("option")).toHaveCount(0);
  await search.fill("تنسيب مؤقت");
  await expect(dialog.getByRole("option").first()).toHaveAttribute("href", "/users/covers");
  limited = true;
  await refresh("**/api/auth/me");
  await expect(search).toHaveValue("تنسيب مؤقت");
  await expect(dialog.getByRole("option")).toHaveCount(0);
  await search.fill("تخويل المستخدمين");
  await expect(dialog.getByRole("option")).toHaveCount(0);
  await search.fill("حسابي");
  await expect(dialog.getByRole("option").first()).toHaveAttribute("href", "/account");
});
