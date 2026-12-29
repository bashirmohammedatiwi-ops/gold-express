import { expect, test } from "@playwright/test";
import { ADMIN, fitsPhone, MANAGER } from "./helpers.ts";

test.describe("التقرير اليومي", () => {
  test.use({ storageState: ADMIN.session });
  test("يحتفظ بالمكان والتاريخ عند فتح المدخلات ومقارنة الفروع", async ({ page }) => {
    await page.goto("/reports/daily?branchId=7");
    await expect(page.locator("tbody tr")).toHaveCount(7);
    await fitsPhone(page, "daily");
    const row = page
      .locator("tbody tr")
      .filter({ has: page.locator('a[href*="createdFrom="]') })
      .first();
    const report = row.getByRole("link").first();
    const day = new URL((await report.getAttribute("href")) ?? "", page.url()).searchParams.get(
      "from",
    );
    expect(day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const created = row.locator('a[href*="createdFrom="]');
    const count = await created.textContent();
    await created.click();
    await expect(page).toHaveURL(/\/shipments\?/);
    const params = new URL(page.url()).searchParams;
    expect(params.get("fromBranchId")).toBe("7");
    expect(params.get("createdFrom")).toBe(day);
    expect(params.get("createdTo")).toBe(day);
    await expect(page.getByRole("status").filter({ hasText: count ?? "" })).toBeVisible();
    await page.goBack();
    await report.click();
    await expect(page).toHaveURL(/\/reports\/stages\?/);
    const actual = new URL(page.url()).searchParams;
    expect(actual.get("from")).toBe(day);
    expect(actual.get("to")).toBe(day);
    expect(actual.get("branchId")).toBe("7");
  });
  test("الناجح والراجع والمدخلات تساوي عدد الطلبات في كل قائمة مرتبطة", async ({ page }) => {
    await page.goto("/reports/daily?branchId=7");
    const totals = page.locator('tfoot a[href^="/shipments?"]');
    await expect(totals).toHaveCount(3);
    for (const link of await totals.all()) {
      const href = await link.getAttribute("href");
      const expected = Number((await link.textContent())?.replaceAll(",", ""));
      const response = await page.request.get(`/api/shipments/totals?${href?.split("?")[1]}`);
      expect(response.ok(), href ?? "").toBe(true);
      expect((await response.json()).count, href ?? "").toBe(expected);
    }
  });
  test("تبقى أرقام الإقليم مرتبطة باليوم المختار من الرئيسية", async ({ page }) => {
    await page.goto("/?day=2026-06-17");
    const region = page.getByRole("main").locator('a[href^="/?regionId="]').first();
    await expect(region).toHaveAttribute("href", /regionId=\d+&day=2026-06-17/);
    await region.click();
    await expect(page).toHaveURL(/regionId=\d+&day=2026-06-17/);
  });
});

test.describe("رئيسية الفرع", () => {
  test.use({ storageState: MANAGER.session });
  test("التقرير اليومي يفتح يوم العمود المختار ضمن الفرع", async ({ page }) => {
    await page.goto("/");
    const day = page.getByRole("main").locator("time[datetime]").last();
    await page
      .getByRole("radio", { name: /نجاح المحاولات/ })
      .first()
      .press("Space");
    const chosen = await day.getAttribute("datetime");
    await page.getByRole("main").getByRole("link", { name: "التقرير اليومي", exact: true }).click();
    await expect(page.locator("tbody tr")).toHaveCount(1);
    const params = new URL(page.url()).searchParams;
    expect(params.get("from")).toBe(chosen);
    expect(params.get("to")).toBe(chosen);
    expect(params.get("branchId")).toMatch(/^\d+$/);
    await expect(page.getByLabel("المكان")).toHaveCount(0);
  });
});
