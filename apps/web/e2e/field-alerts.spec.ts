import type { Me } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
async function setup(page: Page, allow = true) {
  const me: Me = await (await page.request.get("/api/auth/me")).json();
  if (!allow) me.user.permissions = ["dashboard.use", "branches.read", "shipments.read"];
  await page.route("**/api/auth/me", (r) => r.fulfill({ json: me }));
  await page.route(/\/api\/branch-alerts\?/, (r) => {
    expect(r.request().headers()["x-expected-user-id"]).toBe(me.user.id);
    return r.fulfill({
      json: [
        {
          kind: "idle",
          count: 2,
          idleHours: 37,
          first: [
            { id: "123", label: "123" },
            { id: "456", label: "456" },
          ],
        },
        {
          kind: "courier_reports",
          count: 2,
          first: [
            { id: "1", label: "سالم علي · حادث أو خطر عليّ" },
            { id: "2", label: "حسن ناصر · المركبة تعطلت" },
          ],
        },
      ],
    });
  });
  await page.goto("/");
}
for (const width of [1440, 360])
  test(`تنبيه المندوب ثابت عند تصفية الأولوية ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 960 });
    await setup(page);
    const urgent = page.getByRole("link", { name: "ردّ الآن" });
    await expect(urgent).toBeVisible();
    await expect(urgent).toHaveAttribute("href", /couriers\?branchId=/);
    await expect(urgent).toHaveAccessibleDescription(/سالم علي/);
    await page.waitForLoadState("networkidle");
    await urgent.scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    if (process.env.PREVIEW77)
      await page.screenshot({
        path: `${process.env.PREVIEW77}/${width === 360 ? "phone" : "desktop"}77.png`,
      });
    await page.getByRole("button", { name: /تحتاج متابعة/ }).click();
    await expect(urgent).toBeVisible();
    await expect(page.locator('main a[href*="idleHours=37"]').first()).toBeAttached();
  });
test("قارئ الفرع بلا إشراف لا يرى اسم المندوب حتى لو أعاده خادم أقدم", async ({ page }) => {
  await setup(page, false);
  await expect(page.locator('main a[href*="idleHours=37"]').first()).toBeAttached();
  await expect(page.getByText(/سالم علي · حادث/)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "ردّ الآن" })).toHaveCount(0);
});
test("مشرف الفرع بلا قائمة الفروع يرد مباشرة من الرئيسية", async ({ page }) => {
  const me: Me = await (await page.request.get("/api/auth/me")).json();
  me.user.permissions = ["dashboard.use", "couriers.supervise"];
  await page.route("**/api/auth/me", (r) => r.fulfill({ json: me }));
  await page.goto("/");
  const panel = page.locator("section").filter({ hasText: "ينتظرون ردك الآن" });
  await expect(panel).toContainText("المركبة تعطلت");
  await expect(panel.locator('a[href^="/cases"]')).toHaveCount(0);
  await panel.getByRole("button", { name: "اكتب الرد" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
});
