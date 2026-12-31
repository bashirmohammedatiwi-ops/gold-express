import { formatDate, formatMoney, formatNumber, type Me } from "@dahab/shared";
import { expect, test } from "@playwright/test";
import { worksInAccounts } from "../src/lib/nav.ts";
import { ADMIN } from "./helpers.ts";

test.use({ storageState: ADMIN.session });

test("رئيسية المحاسب العام للشركة ولمن يستلم ويقرأ المال فقط دون إدارة الموظفين", () => {
  const me = { scope: "company", permissions: ["cash.receive", "money.read"] } as Me["user"];
  expect(worksInAccounts(me)).toBe(true);
  expect(worksInAccounts({ ...me, scope: "branch" })).toBe(false);
  expect(worksInAccounts({ ...me, permissions: ["cash.receive"] })).toBe(false);
  expect(worksInAccounts({ ...me, permissions: ["money.read"] })).toBe(false);
  expect(worksInAccounts({ ...me, permissions: [...me.permissions, "users.write"] })).toBe(false);
});

test("تعذر الأرباح وحده وعودة المبلغ بعد المحاولة مع بقاء التسوية والموقف", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.route("**/api/auth/me", async (route) => {
    const response = await route.fetch();
    const me: Me = await response.json();
    await route.fulfill({
      response,
      json: {
        ...me,
        user: {
          ...me.user,
          role: "general_accountant",
          permissions: [
            "dashboard.use",
            "branches.read",
            "shipments.read",
            "merchants.read",
            "prices.read",
            "money.read",
            "cash.receive",
          ],
        },
      },
    });
  });
  const day = "2026-03-12";
  await page.route("**/api/reports/position*", (route) =>
    route.fulfill({ json: { day, lastDay: day, totals: { ours: 9090 } } }),
  );
  let settlements = 0;
  await page.route("**/api/reports/settlements*", (route) => {
    settlements++;
    return route.fulfill({ json: { total: { missing: 0 } } });
  });
  let recover = false;
  let period = "";
  let month = "";
  await page.route("**/api/reports/profits*", (route) => {
    const params = new URL(route.request().url()).searchParams;
    month = `from=${params.get("from")}&to=${params.get("to")}`;
    period = `من ${formatDate(params.get("from") ?? "")} إلى ${formatDate(params.get("to") ?? "")}`;
    return recover
      ? route.fulfill({ json: { total: { profit: -7510 } } })
      : route.fulfill({ status: 422, json: { message: "تعذّر الطلب" } });
  });
  await page.route("**/api/remit-branches", (route) =>
    route.fulfill({
      json: ["approved", "sent", "counted"].map((status) => ({
        open: { status },
        isOverLimit: false,
      })),
    }),
  );
  await page.goto("/");
  await expect(page.getByText("مهام التوريد المفتوحة في جميع مراحلها")).toBeVisible();
  await expect(
    page.locator("p").filter({ hasText: "توريد أُرسل وهو في الطريق إليك" }).locator("span").first(),
  ).toHaveText(formatNumber(1));
  const profits = page
    .locator('a[href^="/reports/profits"]')
    .filter({ hasText: "ما بقي بعد الكلف" });
  const position = page.locator('a[href^="/reports/position"]').filter({ hasText: "حتى نهاية" });
  await expect(position).toContainText(formatMoney(9090));
  await expect(position).toContainText(formatDate(day));
  await expect(position).toContainText("نقد ينتظر العدّ");
  await expect(
    page.locator('a[href^="/reports/settlements"]').filter({ hasText: "النقص في المبالغ" }),
  ).toContainText(formatMoney(0));
  const retry = page.getByRole("button", { name: "إعادة تحميل الأرباح" });
  await expect(retry).toBeVisible();
  await expect(profits).not.toContainText(formatMoney(0));
  const previous = settlements;
  recover = true;
  await retry.click();
  await expect(profits).toContainText(formatMoney(-7510));
  await expect(profits).toContainText(period);
  await expect(profits).toHaveAttribute("href", `/reports/profits?${month}&by=branch`);
  await expect(position).toHaveAttribute("href", `/reports/position?day=${day}`);
  await expect(
    page.locator('a[href^="/reports/settlements"]').filter({ hasText: "النقص في المبالغ" }),
  ).toHaveAttribute("href", `/reports/settlements?${month}`);
  await expect(retry).toHaveCount(0);
  expect(settlements).toBe(previous);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
