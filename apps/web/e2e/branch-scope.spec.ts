import { expect, type Page, test } from "@playwright/test";
import { ADMIN, MANAGER } from "./helpers.ts";

async function actor(page: Page, patch: Record<string, unknown>) {
  await page.route("**/api/auth/me", async (route) => {
    const response = await route.fetch();
    const me = await response.json();
    Object.assign(me.user, patch);
    await route.fulfill({ response, json: me });
  });
}
function requests(page: Page) {
  const paths: string[] = [];
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (url.pathname.startsWith("/api/")) paths.push(url.pathname);
  });
  return paths;
}
test.describe("اختيار الفرع", () => {
  test.use({ storageState: ADMIN.session, viewport: { width: 360, height: 780 } });
  test("لا يفتح فرعاً خارج الإقليم حتى لو ورد في الدليل", async ({ page }) => {
    await actor(page, { scope: "region", regionId: 3, branchId: null });
    await page.route("**/api/branches", (route) =>
      route.fulfill({
        json: [
          { id: 7, name: "النجف", regionId: 3 },
          { id: 8, name: "الفرع البعيد", regionId: 4 },
        ],
      }),
    );
    const paths = requests(page);
    await page.goto("/store?branchId=8&courierId=87");
    await expect(page.getByText(/الفرع في الرابط/)).toBeVisible();
    expect(paths).not.toContain("/api/store-work");
    const field = page.getByRole("combobox", { name: "الفرع", exact: true });
    await expect(field.locator("option")).toHaveCount(2);
    if (process.env.PREVIEW49)
      await page.screenshot({ path: `${process.env.PREVIEW49}/select49.png` });
    await field.selectOption("7");
    await expect(page).toHaveURL(/store\?branchId=7$/);
    await expect.poll(() => paths.filter((p) => p === "/api/store-work").length).toBe(1);
  });
  test("يعيد فحص الفرع بعد تعذر الدليل قبل طلب أعماله", async ({ page }) => {
    let failed = true;
    await page.route("**/api/branches", (route) =>
      failed
        ? route.fulfill({ status: 503, json: { message: "تعذر تحميل الدليل", code: "retry" } })
        : route.continue(),
    );
    const paths = requests(page);
    await page.goto("/store?branchId=7");
    const retry = page.getByRole("button", { name: "حاول مرة ثانية" });
    await expect(retry).toBeVisible();
    expect(paths).not.toContain("/api/store-work");
    failed = false;
    await retry.click();
    await expect.poll(() => paths.includes("/api/store-work")).toBe(true);
  });
});
test.describe("موظف الفرع", () => {
  test.use({ storageState: MANAGER.session });
  test("الرابط المختلف يحتاج اختياراً صريحاً دون جلب الدليل", async ({ page }) => {
    const paths = requests(page);
    await page.goto("/store?branchId=9999&courierId=3");
    await expect(page.getByText("الرابط يخص فرعاً آخر")).toBeVisible();
    expect(paths).not.toContain("/api/store-work");
    await page.getByRole("link", { name: "فتح فرعي" }).click();
    await expect(page).toHaveURL(/\/store$/);
    await expect.poll(() => paths.includes("/api/store-work")).toBe(true);
    expect(paths).not.toContain("/api/branches");
  });
  test("المشرف بلا تقويم يختار يومه دون طلب التقويم", async ({ page }) => {
    await actor(page, { permissions: ["dashboard.use", "couriers.supervise"] });
    const paths = requests(page);
    await page.goto("/dispatch");
    await expect(page.getByText(/اختر يوم التوزيع يدوياً/)).toBeVisible();
    expect(paths).not.toContain("/api/dispatch");
    const day = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    await page.getByLabel("يوم التوزيع").fill(day);
    await expect.poll(() => paths.includes("/api/dispatch")).toBe(true);
    expect(paths).not.toContain("/api/work-rules");
  });
  test("المسح المباشر يتطلب صلاحية قراءة", async ({ page }) => {
    await actor(page, { permissions: ["dashboard.use", "cash.receive"] });
    const paths = requests(page);
    await page.goto("/scans/live");
    await expect(page.getByText("لا تملك صلاحية متابعة المسح")).toBeVisible();
    expect(paths.filter((p) => p.startsWith("/api/scan"))).toEqual([]);
  });
});
test.describe("التوزيع والرحلات", () => {
  test.use({ storageState: MANAGER.session });
  test("لا يعرض تاريخ توزيع مستحيلاً", async ({ page }) => {
    const paths = requests(page);
    await page.goto("/dispatch?day=2031-02-29");
    await expect(page.getByText(/التاريخ في الرابط غير صالح/)).toBeVisible();
    expect(paths).not.toContain("/api/dispatch");
  });
  test("موظف المسح وحده لا يطلب دليل السائقين من الرحلة", async ({ page }) => {
    await actor(page, { permissions: ["dashboard.use", "shipments.store"] });
    await page.route("**/api/store-work?*", (route) =>
      route.fulfill({
        json: [
          {
            kind: "load",
            subject: "بغداد",
            subjectId: null,
            toBranchId: 8,
            at: null,
            done: 0,
            waiting: 4,
            isLate: false,
          },
        ],
      }),
    );
    const paths = requests(page);
    await page.goto("/store");
    await page.getByRole("button", { name: /^افتح رحلة:/ }).click();
    await expect(page.getByText(/اطلب من مشرف الفرع/)).toBeVisible();
    expect(paths).not.toContain("/api/couriers");
  });
});
