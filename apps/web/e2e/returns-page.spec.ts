import { expect, type Page, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
async function role(page: Page, permissions: string[]) {
  await page.route("**/api/auth/me", async (route) => {
    const response = await route.fetch(),
      me = await response.json();
    await route.fulfill({
      response,
      json: {
        ...me,
        user: { ...me.user, role: "reader", permissions: ["dashboard.use", ...permissions] },
      },
    });
  });
}
test("الكلي والجزئي يفلتران المجموعات والأعداد والقائمة معاً قبل فتح المسح", async ({ page }) => {
  const sizes = new Set<string>();
  page.on("request", (request) => {
    const u = new URL(request.url());
    if (u.pathname.startsWith("/api/") && u.searchParams.get("size") === "part")
      sizes.add(u.pathname);
  });
  await page.goto("/returns");
  const scan = page.getByRole("button", { name: /ابدأ المسح|افتح رحلة/ });
  await expect(scan).toBeVisible();
  await page.getByLabel("النوع").selectOption("part");
  await expect
    .poll(() => [...sizes].sort())
    .toEqual(["/api/return-counts", "/api/return-groups", "/api/returns"]);
  await expect(scan).toHaveCount(0);
  await page.getByRole("navigation", { name: "قوائم الراجع" }).getByRole("link").last().click();
  await expect(page).toHaveURL(/list=to_merchants.*size=part/);
  await page.getByRole("button", { name: "مسح الفلاتر" }).click();
  await expect(scan).toBeVisible();
});
test("الفرع القارئ لا يفتح الشحنات ولا المسح", async ({ page }) => {
  await role(page, ["branches.read"]);
  await page.goto("/returns");
  await expect(page.locator("tbody tr").first()).toBeVisible();
  await expect(page.locator("tbody a")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /ابدأ المسح|افتح رحلة/ })).toHaveCount(0);
});
test("لا طلبات راجع بلا صلاحية", async ({ page }) => {
  let calls = 0;
  await role(page, ["shipments.read"]);
  page.on("request", (request) => {
    if (request.url().includes("/api/return")) calls++;
  });
  await page.goto("/returns");
  await expect(page.getByText("هذه الشاشة ليست من صلاحيتك")).toBeVisible();
  expect(calls).toBe(0);
});
test("تعطل المجموعات يحجب الإجراء والتنزيل حتى إعادة المحاولة", async ({ page }) => {
  await page.route("**/api/return-groups?*", (route) =>
    route.fulfill({ status: 400, json: { message: "تعذر تحميل الجهات" } }),
  );
  await page.goto("/returns");
  await expect(page.locator("tbody tr").first()).toBeVisible();
  const retry = page.getByRole("button", { name: "حاول مرة ثانية" });
  await expect(retry).toBeVisible();
  await expect(page.getByRole("button", { name: /ابدأ المسح|افتح رحلة|تنزيل Excel/ })).toHaveCount(
    0,
  );
  await page.unroute("**/api/return-groups?*");
  await retry.click();
  await expect(page.getByRole("button", { name: /ابدأ المسح|افتح رحلة/ })).toBeVisible();
});
test("النقر المزدوج يفتح طلباً واحداً ويمكن المحاولة بعد الرفض", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/scan-sessions", (route) => {
    calls++;
    return route.fulfill({ status: 400, json: { message: "تعذر فتح المسح" } });
  });
  await page.goto("/returns?list=to_merchants");
  const scan = page.getByRole("button", { name: "ابدأ المسح" });
  await expect(scan).toBeEnabled();
  await scan.evaluate((el) => {
    (el as HTMLButtonElement).click();
    (el as HTMLButtonElement).click();
  });
  await expect.poll(() => calls).toBe(1);
  await expect(scan).toBeEnabled();
  await scan.click();
  await expect.poll(() => calls).toBe(2);
});
test("ينتقل للمسح حتى لو فشل تحديث العدادات بعد إنشاء الجلسة", async ({ page }) => {
  let started = false,
    failed = false;
  await page.route("**/api/return-counts?*", (route) => {
    if (!started) return route.continue();
    failed = true;
    return route.fulfill({ status: 400, json: { message: "تعذر تحديث العدادات" } });
  });
  await page.route("**/api/scan-sessions", (route) => {
    started = true;
    return route.fulfill({ status: 201, json: { id: 53009 } });
  });
  await page.goto("/returns?list=to_merchants");
  await page.getByRole("button", { name: "ابدأ المسح" }).click();
  await expect(page).toHaveURL(/\/scan\/53009/);
  expect(failed).toBe(true);
});
