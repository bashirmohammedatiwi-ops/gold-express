import { formatNumber, type Me, type Permission } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { ADMIN } from "./helpers.ts";

test.use({ storageState: ADMIN.session, viewport: { width: 360, height: 780 } });
async function grant(page: Page, ...permissions: Permission[]) {
  await page.route("**/api/auth/me", async (route) => {
    const response = await route.fetch();
    const me: Me = await response.json();
    await route.fulfill({
      response,
      json: {
        ...me,
        user: { ...me.user, role: "limited", permissions: ["dashboard.use", ...permissions] },
      },
    });
  });
}

test("تعذر مراجعة الدفعات يبقي المصروفات ويعيد طلب الدفعات وحدها", async ({ page }) => {
  await grant(page, "payouts.approve", "cash.approve");
  let expenses = 0;
  let payouts = 0;
  let recover = false;
  await page.route("**/api/expenses?status=requested*", (route) => {
    expenses++;
    return route.fulfill({
      json: {
        items: [{ preparedByName: "محمود", amount: 700, actions: ["approve"] }],
        nextCursor: null,
      },
    });
  });
  await page.route("**/api/payouts?view=approve*", (route) => {
    payouts++;
    return recover
      ? route.fulfill({
          json: {
            items: [{ merchantName: "متجر", amount: 1200, actions: ["approve"] }],
            nextCursor: null,
          },
        })
      : route.fulfill({ status: 422, json: { code: "INVALID", message: "تعذّر الطلب" } });
  });
  await page.goto("/");
  const error = page.getByRole("status").filter({ hasText: "تعذّر تحديث" });
  await expect(error).toContainText("دفعات تجار تنتظر الموافقة");
  await expect(page.locator('a[href="/expenses?status=requested"]')).toBeVisible();
  expect(expenses).toBe(1);
  expect(payouts).toBe(1);
  recover = true;
  await page.getByRole("button", { name: "إعادة المحاولة" }).click();
  await expect(page.locator('a[href="/payouts?view=approve"]')).toBeVisible();
  await expect(error).toHaveCount(0);
  expect(payouts).toBe(2);
  expect(expenses).toBe(1);
});

test("لا يطلب حساب المصروفات دفعات أو فحصاً ليلياً أو قضايا بلا صلاحياتها", async ({ page }) => {
  await grant(page, "cash.approve");
  const blocked: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (
      /^\/api\/(payouts|ledger-checks|case-counts|cases|compensations|advances|early-pays)$/.test(
        path,
      )
    )
      blocked.push(path);
  });
  await page.route("**/api/expenses?status=requested*", (route) =>
    route.fulfill({
      json: {
        items: [{ preparedByName: "محمود", amount: 700, actions: ["approve"] }],
        nextCursor: null,
      },
    }),
  );
  await page.goto("/");
  await expect(page.locator('a[href="/expenses?status=requested"]')).toBeVisible();
  expect(blocked).toEqual([]);
});

test("فشل تفاصيل القضايا لا يمحو عدّادها المؤكد", async ({ page }) => {
  await grant(page, "shipments.read", "cases.work", "couriers.witness");
  let remit = 0;
  await page.route("**/api/cash-transfers*", (route) => {
    remit++;
    return route.fulfill({ json: { items: [], nextCursor: null } });
  });
  await page.route("**/api/case-counts", (route) =>
    route.fulfill({ json: { views: { mine: 34 } } }),
  );
  await page.route("**/api/cases?view=mine*", (route) =>
    route.fulfill({ status: 422, json: { code: "INVALID", message: "تعذّر الطلب" } }),
  );
  await page.goto("/");
  await expect(page.getByRole("status").filter({ hasText: "تعذّر تحديث" })).toContainText(
    "قضايا دورك فيها",
  );
  await expect(
    page.getByText(`قضايا دورك فيها: ${formatNumber(34)}`, { exact: true }),
  ).toBeVisible();
  await expect(page.locator('a[href="/cases?view=mine"]')).toBeVisible();
  // شهادة المندوب وحدها لا تفتح شاشة التوريد.
  expect(remit).toBe(0);
});
