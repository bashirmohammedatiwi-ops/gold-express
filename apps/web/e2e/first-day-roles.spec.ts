import type { Me, Permission } from "@dahab/shared";
import { expect, test } from "@playwright/test";
import { staffFirstDay } from "../src/features/help/first-day.ts";
import { ADMIN } from "./helpers.ts";

test.use({ storageState: ADMIN.session });

function guide(role: string, permissions: Permission[], screens: string[], covering = false) {
  return staffFirstDay({ role, permissions } as Me["user"], new Set(screens), covering);
}

test("إتاحة الشاشة للقراءة لا تتيح مهام الإضافة والموافقة", () => {
  const screens = ["/users", "/payouts"];
  const read = guide("hq_admin", ["users.read", "money.read"], screens);
  expect(read.some(({ text }) => text.includes("أضف من سيعمل"))).toBe(false);
  expect(read.some(({ href }) => href === "/payouts")).toBe(false);
  const actions = guide(
    "hq_admin",
    ["users.read", "users.write", "payouts.approve_large"],
    screens,
  );
  expect(actions.some(({ text }) => text.includes("أضف من سيعمل"))).toBe(true);
  expect(actions.some(({ href }) => href === "/payouts")).toBe(true);
  expect(actions.some(({ href }) => href === "/settings/prices")).toBe(false);
});

test("لا يعرض مهمة إنشاء تغطية لمن يعمل بالتغطية", () => {
  const available = (covering: boolean) =>
    guide("region_manager", ["users.read", "users.write"], ["/users/covers"], covering).some(
      ({ href }) => href === "/users/covers",
    );
  expect(available(false)).toBe(true);
  expect(available(true)).toBe(false);
});

test("لدور القراءة المخصص دليل للهاتف يفتح شاشة شحناته فقط", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 720 });
  await page.route("**/api/auth/me", async (route) => {
    const response = await route.fetch();
    const me: Me = await response.json();
    await route.fulfill({
      response,
      json: {
        ...me,
        user: { ...me.user, role: "reader", permissions: ["dashboard.use", "shipments.read"] },
      },
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "يومك الأول" }).click();
  const dialog = page.getByRole("dialog", { name: "يومك الأول" });
  const shipments = dialog.getByRole("link", { name: /ابحث برقم الوصل/ });
  await expect(shipments).toHaveAttribute("href", "/shipments");
  await expect(dialog.locator('a:not([href="/shipments"]):not([href="/reports"])')).toHaveCount(0);
  expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await shipments.click();
  await expect(page).toHaveURL(/\/shipments$/);
  await expect(dialog).toHaveCount(0);
});

test("قارئ موظفي لوحة المتابعة يجد رابط القراءة بلا إضافة", async ({ page }) => {
  await page.route("**/api/auth/me", async (route) => {
    const response = await route.fetch();
    const me: Me = await response.json();
    await route.fulfill({
      response,
      json: {
        ...me,
        user: {
          ...me.user,
          role: "reader",
          scope: "region",
          permissions: ["dashboard.use", "users.read"],
        },
      },
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "يومك الأول" }).click();
  const dialog = page.getByRole("dialog", { name: "يومك الأول" });
  await expect(dialog.locator('a[href="/users"]')).toContainText("راجع أسماء الموظفين");
  await expect(dialog).not.toContainText("أضف");
});
