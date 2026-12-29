import type { CourierRow } from "@dahab/shared";
import { expect, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });

test("من يوم الفرع إلى العهد المتأخرة حسب مهلة الفرع مع البحث والتصفية", async ({ page }) => {
  await page.route(/\/api\/couriers\?branchId=\d+$/, async (route) => {
    const response = await route.fetch();
    const rows: CourierRow[] = await response.json();
    expect(rows.length).toBeGreaterThanOrEqual(3);
    await route.fulfill({
      response,
      json: rows.map((row, i) => ({
        ...row,
        courierName: ["مندوب أول", "مندوب ثان", "مندوب ثالث"][i] ?? row.courierName,
        longHours: 48,
        heldLong: i === 0 ? 1 : i === 1 ? 3 : 0,
        held: 4,
        mustReturn: i === 2 ? 1 : 0,
        areas: i === 1 ? [{ id: 1, name: "حي الاختبار" }] : [],
      })),
    });
  });
  await page.goto("/");
  await page.getByText("المندوبون والمحطات", { exact: true }).click();
  const link = page.getByRole("link", { name: "متابعة العهد المتأخرة" });
  await expect(link).toHaveAttribute("href", /branchId=\d+&focus=long/);
  await link.click();
  const group = page.getByRole("group", { name: "متابعة المندوبين" });
  await expect(group.getByRole("button", { name: /عهد متأخرة/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const rows = page.locator("tbody tr").filter({ hasText: /مندوب (أول|ثان|ثالث)/ });
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("مندوب ثان");
  await expect(rows.first().locator('a[href*="withCourierHours"]')).toHaveAttribute(
    "href",
    /withCourierHours=48/,
  );
  const search = page.getByLabel("اسم المندوب أو الرئيسي أو المنطقة");
  await search.fill("حي الاختبار");
  await expect(rows).toHaveCount(1);
  await group.getByRole("button", { name: /إرجاع اليوم/ }).click();
  await expect(page).toHaveURL(/branchId=\d+&focus=return/);
  await expect(page.getByText("لا يوجد مندوب يطابق التصفية.")).toBeVisible();
  await search.clear();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("مندوب ثالث");
  await page.getByRole("button", { name: "مسح التصفية" }).click();
  await expect(rows).toHaveCount(3);
  await page.setViewportSize({ width: 360, height: 780 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
