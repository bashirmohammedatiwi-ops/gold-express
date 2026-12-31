import type { Me } from "@dahab/shared";
import { expect, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });

for (const width of [1440, 360])
  test(`القضايا تعرض رقم الملف والمهلة وتثبت الحساب عند طلب الأعداد والقائمة ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 970 });
    const { user }: Me = await (await page.request.get("/api/auth/me")).json();
    const reads: string[] = [];
    page.on("request", (r) => {
      const url = new URL(r.url());
      if (["/api/cases", "/api/case-counts"].includes(url.pathname)) {
        expect(r.headers()["x-expected-user-id"]).toBe(user.id);
        reads.push(url.pathname);
      }
    });
    await page.goto("/cases?view=working");
    const list = page.getByRole("list", { name: "القضايا" });
    await expect(list.locator("time").first()).toBeVisible();
    await expect(list.getByText(/^#\d+$/).first()).toBeVisible();
    if (width > 1000)
      await expect(page.getByRole("region", { name: "حالة القضية ومسؤولها" })).toBeVisible();
    expect(reads).toContain("/api/case-counts");
    expect(reads).toContain("/api/cases");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    if (process.env.PREVIEW75)
      await page.screenshot({
        path: `${process.env.PREVIEW75}/${width === 360 ? "phone" : "desktop"}75.png`,
      });
    if (width === 360) await page.getByRole("button", { name: /^تصفية/ }).click();
    await page.getByRole("combobox", { name: "النوع", exact: true }).selectOption("road_closed");
    await page.getByRole("button", { name: /إزالة تصفية النوع/ }).click();
    await expect(page).toHaveURL(/\/cases\?view=working$/);
  });

test("رابط دورك لا يتحول إلى جميع الموظفين عند انعدام صلاحية العمل", async ({ page }) => {
  const me: Me = await (await page.request.get("/api/auth/me")).json();
  me.user.permissions = ["dashboard.use", "shipments.read"];
  await page.route("**/api/auth/me", (r) => r.fulfill({ json: me }));
  const queries: string[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname === "/api/cases") queries.push(r.url());
  });
  await page.goto("/cases?view=mine");
  await expect(page.getByText(/تعذّر تطبيق فلاتر القضايا/)).toBeVisible();
  await expect(page.getByRole("button", { name: "تنزيل Excel أو PDF" })).toHaveCount(0);
  expect(queries).toEqual([]);
  await page.getByRole("button", { name: "إزالة الفلاتر" }).click();
  await expect(page.getByRole("list", { name: "القضايا" })).toBeVisible();
  expect(queries[0]).toContain("view=working");
});

test("معرّف فرع من مسافات لا يُهمل بصمت", async ({ page }) => {
  await page.goto("/cases?view=working&branchId=%20");
  await expect(page.getByText(/تعذّر تطبيق فلاتر القضايا/)).toBeVisible();
  await expect(page.getByRole("button", { name: "تنزيل Excel أو PDF" })).toHaveCount(0);
});
