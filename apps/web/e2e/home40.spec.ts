import { expect, test } from "@playwright/test";
import { ADMIN, MANAGER } from "./helpers.ts";

test.describe("تاريخ لوحة الشركة", () => {
  test.use({ storageState: ADMIN.session });
  test("لا تُطلب موافقات اليوم ليوم سابق وتبقى العودة في الفرع نفسه", async ({ page }) => {
    const past = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
    const calls: string[] = [];
    page.on("request", (r) => calls.push(new URL(r.url()).pathname));
    await page.goto(`/?branchId=7&day=${past}`);
    await expect(page.getByText("عرض يوم سابق")).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(page.getByText("تحتاج قرارك")).toHaveCount(0);
    expect(
      calls.filter((p) =>
        /^\/api\/(payouts|cash-transfers|agreements|merchant-approvals|expenses|ledger-checks|early-pays|charges|cash-line|compensations)\b/.test(
          p,
        ),
      ),
    ).toEqual([]);
    if (process.env.PREVIEW40)
      await page.screenshot({ path: `${process.env.PREVIEW40}/past40.png` });
    await page.getByRole("link", { name: "العودة إلى اليوم" }).click();
    await expect(page).toHaveURL(/\/\?branchId=7$/);
    await expect(page.getByText("تحتاج قرارك")).toBeVisible();
    await expect(page.getByText("عرض يوم سابق")).toHaveCount(0);
    await page.waitForLoadState("networkidle");
    expect(calls).not.toContain("/api/merchant-approvals");
    expect(calls).not.toContain("/api/agreements/counts");
  });
});
test.describe("مدير الفرع", () => {
  test.use({ storageState: MANAGER.session });
  test("تُقرأ المحطات عند فتح تفاصيلها دون تكرار طلب عدد القضايا", async ({ page }) => {
    const paths: string[] = [];
    page.on("request", (r) => paths.push(new URL(r.url()).pathname));
    await page.goto("/");
    const section = page.getByText("المندوبون والمحطات", { exact: true });
    await expect(section).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(paths).not.toContain("/api/stations");
    expect(paths.filter((path) => path === "/api/case-counts")).toHaveLength(1);
    const response = page.waitForResponse("**/api/stations");
    await section.click();
    expect((await response).ok()).toBe(true);
    await expect(page.getByText("المحطات", { exact: true }).last()).toBeVisible();
  });
});
