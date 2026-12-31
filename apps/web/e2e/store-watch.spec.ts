import type { Me, Permission } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });

async function open(page: Page, carriers: boolean, ...permissions: Permission[]) {
  await page.route("**/api/auth/me", async (route) => {
    const response = await route.fetch();
    const me: Me = await response.json();
    await route.fulfill({
      response,
      json: {
        ...me,
        user: {
          ...me.user,
          role: "custom_store",
          permissions: ["dashboard.use", "branches.read", ...permissions],
        },
      },
    });
  });
  await page.route("**/api/modules", (route) =>
    route.fulfill({ json: [{ name: "carriers", isOn: carriers }] }),
  );
  await page.route("**/api/store-work?*", (route) => route.fulfill({ json: [] }));
  const calls: string[] = [];
  await page.route(/\/api\/(cash-transfers|changes|carrier-work)\?/, (route) => {
    const url = new URL(route.request().url());
    calls.push(url.pathname);
    expect(url.searchParams.get("branchId")).toBe("7");
    const items =
      url.pathname === "/api/cash-transfers"
        ? [
            { id: 49, kind: "remit", senderName: "مصطفى", actions: ["witness"] },
            { id: 50, kind: "remit", actions: [] },
          ]
        : url.pathname === "/api/changes"
          ? [
              { number: "S-490", mayAnswer: "self" },
              { number: "S-491", mayAnswer: "call" },
            ]
          : [{ id: 49, name: "الناقل", ready: 1, listed: 0, given: 0, sentBack: 0 }];
    return route.fulfill({ json: { items, nextCursor: null } });
  });
  await page.goto("/store");
  await expect(page.getByRole("heading", { name: "عمل المخزن", level: 1 })).toBeVisible();
  await page.waitForLoadState("networkidle");
  return calls.sort();
}

test("متابعة المخزن بلا عمل تنفيذي لا تطلب قوائم النقد والتغييرات وشركات التوصيل", async ({
  page,
}) => {
  expect(await open(page, true)).toEqual([]);
});

test("شاهد المخزن يصل إلى التوريد المعيّن له وحده ولو لم يملك شاشة التوريد العامة", async ({
  page,
}) => {
  expect(await open(page, false, "shipments.store", "couriers.witness")).toEqual([
    "/api/cash-transfers",
    "/api/changes",
  ]);
  await expect(page.locator('a[href="/remit/49"]')).toBeVisible();
  await expect(page.locator('a[href="/remit/50"]')).toHaveCount(0);
  await expect(page.getByText(/تغيير في الشحنة S-490/)).toBeVisible();
  await expect(page.getByText(/S-491/)).toHaveCount(0);
});

test("موظف المخزن بلا صلاحيات نقد يرى التغييرات والناقل المتاح في فرعه", async ({ page }) => {
  expect(await open(page, true, "shipments.store")).toEqual(["/api/carrier-work", "/api/changes"]);
  await expect(page.locator('a[href="/carriers/49/give"]')).toBeVisible();
  await expect(page.getByText(/تغيير في الشحنة S-490/)).toBeVisible();
});
