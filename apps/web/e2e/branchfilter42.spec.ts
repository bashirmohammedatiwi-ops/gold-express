import type { Me, Permission } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { ADMIN } from "./helpers.ts";

test.use({ storageState: ADMIN.session });

/** تبقى الجلسة الفعلية قادرة على القراءة، لنكشف أي استدعاء للدليل حتى لو نجح. */
async function limited(page: Page, permission: Permission) {
  await page.route("**/api/auth/me", async (route) => {
    const response = await route.fetch();
    const me: Me = await response.json();
    await route.fulfill({
      response,
      json: { ...me, user: { ...me.user, permissions: ["dashboard.use", permission] } },
    });
  });
  const directories: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (["/api/branches", "/api/branch-names", "/api/regions"].includes(path))
      directories.push(path);
  });
  return directories;
}

test("تزال تصفية الفرع من أرشيف القضايا دون طلب الدليل أو فقدان النوع", async ({ page }) => {
  const requests = await limited(page, "shipments.read");
  await page.goto("/cases?view=closed&kind=duplicate_order&branchId=7");
  await expect(page.getByRole("heading", { name: "أرشيف القضايا المغلقة" })).toBeVisible();
  const clear = page.getByRole("button", { name: "إزالة تصفية الفرع" });
  await expect(page.getByRole("combobox", { name: "الفرع", exact: true })).toHaveCount(0);
  const refreshed = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.pathname === "/api/cases" &&
      !url.searchParams.has("branchId") &&
      url.searchParams.get("kind") === "duplicate_order" &&
      url.searchParams.get("view") === "closed"
    );
  });
  await clear.click();
  await refreshed;
  await expect(clear).toHaveCount(0);
  await expect(page).not.toHaveURL(/branchId=/);
  expect(requests).toEqual([]);
});

test("قارئ الموظفين وحده يزيل فرع التغطية دون عرض الدليل", async ({ page }) => {
  const requests = await limited(page, "users.read");
  await page.goto("/users/covers?branchId=7&state=ending");
  await page.getByRole("button", { name: "إزالة تصفية الفرع" }).click();
  await expect(page).toHaveURL(/\/users\/covers\?state=ending$/);
  await expect(page.getByRole("combobox", { name: "الفرع", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "تغطية جديدة" })).toHaveCount(0);
  expect(requests).toEqual([]);
});

test("عند توفر الدليل يبقى اختيار الفرع ومسح القيمة غير المدرجة ممكنين", async ({ page }) => {
  await page.route("**/api/branches", (route) =>
    route.fulfill({
      json: [
        { id: 2, name: "فرع الاختبار الأول" },
        { id: 3, name: "فرع الاختبار الثاني" },
      ],
    }),
  );
  await page.goto("/cases?view=working&branchId=7");
  const field = page.getByRole("combobox", { name: "الفرع", exact: true });
  await expect(field).toHaveValue("7");
  await expect(field.locator("option:checked")).toHaveText("خارج القائمة");
  await field.selectOption("3");
  await expect(page).toHaveURL(/branchId=3/);
  await field.selectOption("");
  await expect(page).not.toHaveURL(/branchId=/);
  await expect(field).toHaveValue("");
});

test("لا تبقى تصفية مخفية إذا لم يعرض الدليل إلا فرعاً واحداً", async ({ page }) => {
  await page.route("**/api/branches", (route) =>
    route.fulfill({ json: [{ id: 7, name: "الفرع الوحيد" }] }),
  );
  await Promise.all([
    page.waitForResponse("**/api/branches"),
    page.goto("/cases?view=working&branchId=7"),
  ]);
  await page.getByRole("button", { name: "إزالة تصفية الفرع" }).click();
  await expect(page).toHaveURL(/\/cases\?view=working$/);
  await expect(page.getByRole("combobox", { name: "الفرع", exact: true })).toHaveCount(0);
});
