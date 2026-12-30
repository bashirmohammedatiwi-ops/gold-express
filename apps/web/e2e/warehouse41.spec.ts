import { expect, test } from "@playwright/test";
import { ADMIN, MANAGER } from "./helpers.ts";

test.describe("تنبيهات المخزن", () => {
  test.use({ storageState: MANAGER.session });
  test("يفتح تنبيه الفرع بمهلته وتبقى المهلة ظاهرة وقابلة للإلغاء", async ({ page }) => {
    await page.route(/\/api\/branch-alerts\?/, (route) =>
      route.fulfill({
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
        ],
      }),
    );
    await page.goto("/");
    const link = page.locator('main a[href*="idleHours=37"]').first();
    await expect(link).toBeAttached();
    if (!(await link.isVisible()))
      await page.locator("main summary").filter({ hasText: "ينتظر أيضاً" }).first().click();
    const loaded = page.waitForResponse((r) => {
      const u = new URL(r.url());
      return u.pathname === "/api/shipments" && u.searchParams.get("idleHours") === "37";
    });
    await link.click();
    const response = await loaded;
    expect(response.status()).toBe(200);
    const query = new URL(response.url()).searchParams;
    expect(query.get("atBranchId")).toBe("7");
    expect(query.has("late")).toBe(false);
    const chip = page.getByRole("button", { name: /ألغِ الشرط.*ساعة/ });
    await expect(chip).toBeVisible();
    await page.waitForLoadState("networkidle");
    const dir = process.env.PREVIEW41;
    if (dir) await page.screenshot({ path: `${dir}/idle41.png` });
    await page.setViewportSize({ width: 360, height: 800 });
    await expect(chip).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.getByRole("button", { name: "أضف شرطاً" }).click();
    const dialog = page.getByRole("dialog");
    const hours = dialog.getByLabel("واقفة في المخزن منذ");
    await expect(hours).toHaveValue("37");
    await hours.selectOption("6");
    await dialog.getByRole("button", { name: "اعرضها" }).click();
    await expect(page).toHaveURL(/idleHours=6/);
    await page.getByRole("button", { name: /ألغِ الشرط.*ساعات/ }).click();
    await expect(page).not.toHaveURL(/idleHours/);
    await expect(page).toHaveURL(/atBranchId=7/);
  });
  test("لا تطلب قائمة الشحنات وشروطها أدلة إدارة الفروع دون الإذن", async ({ page }) => {
    await page.route("**/api/auth/me", async (route) => {
      const response = await route.fetch();
      const me = await response.json();
      await route.fulfill({
        response,
        json: {
          ...me,
          user: { ...me.user, role: "reader", permissions: ["dashboard.use", "shipments.read"] },
        },
      });
    });
    const forbidden: string[] = [];
    page.on("request", (r) => {
      const path = new URL(r.url()).pathname;
      if (/^\/api\/(regions|stations|branches)(\/|$)/.test(path)) forbidden.push(path);
    });
    await page.goto("/shipments?stationId=1&regionId=1");
    await page.getByRole("button", { name: "أضف شرطاً" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(forbidden).toEqual([]);
  });
  test("لا تُحمّل أدلة التصفية عند فتح القائمة دون شروط", async ({ page }) => {
    const extra: string[] = [];
    page.on("request", (r) => {
      const path = new URL(r.url()).pathname;
      if (/^\/api\/(branch-names|regions|stations|reasons|branches\/\d+\/couriers)$/.test(path))
        extra.push(path);
    });
    await page.goto("/shipments");
    await expect(page.getByRole("button", { name: "أضف شرطاً" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(extra).toEqual([]);
  });
});

test.describe("أسماء الموظفين في شروط الشحنات", () => {
  test.use({ storageState: ADMIN.session });
  test("يظهر اسم كل موظف على شرطه وتُطلب الأسماء دون تكرار", async ({ page }) => {
    const writer = crypto.randomUUID(),
      caller = crypto.randomUUID();
    const ids: string[] = [];
    await page.route(/\/api\/users\?id=/, (route) => {
      const id = new URL(route.request().url()).searchParams.get("id") ?? "";
      ids.push(id);
      return route.fulfill({
        json: { items: [{ id, fullName: id === writer ? "كاتب الفرع" : "موظف الاتصال" }] },
      });
    });
    await page.goto(`/shipments?enteredBy=${writer}&calledBy=${caller}&failedBy=${caller}`);
    for (const name of [/أدخلها كاتب الفرع/, /اتصل بشأنها موظف الاتصال/, /لم يقدر موظف الاتصال/])
      await expect(page.getByRole("button", { name })).toBeVisible();
    expect(ids.sort()).toEqual([writer, caller].sort());
  });
});
