import { expect, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
const url = "/shipments/entry?merchantId=32&governorate=najaf";
test("الكتابة السريعة لا تثبّت نتيجة بحث قديمة", async ({ page }) => {
  await page.goto("/shipments/entry");
  const field = page.getByLabel("التاجر", { exact: true });
  await field.fill("عطور الشرق");
  await expect(page.getByRole("button", { name: "عطور الشرق النجف" })).toBeVisible();
  await field.fill("zzz-missing-48");
  await field.press("Enter");
  await expect(page.getByText(/لا يوجد تاجر فعال/)).toBeVisible();
  await expect(page).not.toHaveURL(/merchantId/);
});
test("لا يعود الوصل لفرع التاجر عندما تكون المتاجر النشطة خارج نطاق الموظف", async ({ page }) => {
  const paths: string[] = [];
  page.on("request", (r) => paths.push(new URL(r.url()).pathname));
  await page.route("**/api/merchants/32", async (route) => {
    const response = await route.fetch();
    const merchant = await response.json();
    merchant.stores = [
      { id: 22, isActive: true, branchId: 99999, name: "خارج الفرع" },
      { id: 23, isActive: false, branchId: 7, name: "متوقف" },
    ];
    await route.fulfill({ response, json: merchant });
  });
  await page.goto(url);
  await expect(page.getByText("لا يوجد متجر نشط لهذا التاجر ضمن نطاق عملك.")).toBeVisible();
  await expect(page.getByRole("button", { name: "احفظ وابدأ التالي" })).toBeDisabled();
  await page.waitForLoadState("networkidle");
  for (const path of ["/api/branches", "/api/couriers", "/api/shipments/asked"])
    expect(paths).not.toContain(path);
});

test("لا يحفظ عند تعذر شروط البضاعة ولا يطلب المندوبين قبل التحقق", async ({ page }) => {
  let failed = true;
  let couriers = 0;
  page.on("request", (r) => {
    if (new URL(r.url()).pathname === "/api/couriers") couriers++;
  });
  await page.route("**/api/shipments/asked?*", (r) =>
    failed ? r.fulfill({ status: 422, json: { message: "تعذّر التحقق" } }) : r.continue(),
  );
  await page.goto(url);
  const save = page.getByRole("button", { name: "احفظ وابدأ التالي" });
  const field = page.getByLabel("رقم الوصل", { exact: true });
  await expect(page.getByText("تعذّر التحقق من فرع المنشأ وشروط البضاعة.")).toBeVisible();
  await field.fill("R48-keep");
  await expect(save).toBeDisabled();
  expect(couriers).toBe(0);
  failed = false;
  await page.getByRole("button", { name: "إعادة المحاولة" }).click();
  await expect(save).toBeEnabled();
  await expect(field).toHaveValue("R48-keep");
  await expect.poll(() => couriers).toBe(1);
});
test("لا تُطلب تفاصيل تاجر بلا صلاحية قراءته", async ({ page }) => {
  await page.route("**/api/auth/me", async (route) => {
    const response = await route.fetch();
    const me = await response.json();
    me.user.permissions = ["dashboard.use", "shipments.write", "shipments.read"];
    await route.fulfill({ response, json: me });
  });
  const paths: string[] = [];
  page.on("request", (r) => paths.push(new URL(r.url()).pathname));
  await page.goto(url);
  await expect(page.getByText("تحتاج صلاحية قراءة التجار لاختيار التاجر.")).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(
    paths.filter((x) => /^\/api\/(merchants|branches|couriers|shipments\/asked)\b/.test(x)),
  ).toEqual([]);
});

test("لا ينتقل الوصل تلقائياً إذا تبدل المتجر الوحيد أثناء الكتابة", async ({ page }) => {
  let replaced = false;
  await page.route("**/api/merchants/32", async (route) => {
    const response = await route.fetch();
    const merchant = await response.json();
    merchant.stores = [
      {
        id: replaced ? 802 : 801,
        isActive: true,
        branchId: 7,
        name: replaced ? "المتجر الثاني" : "المتجر الأول",
      },
    ];
    await route.fulfill({ response, json: merchant });
  });
  await page.route("**/api/shipments/asked?*", async (route) => {
    const response = await route.fetch({
      url: new URL("/api/shipments/asked?merchantId=32", route.request().url()).href,
    });
    if (!response.ok()) return route.fulfill({ json: { photo: "off" } });
    return route.fulfill({ response });
  });
  await page.goto(url);
  const save = page.getByRole("button", { name: "احفظ وابدأ التالي" });
  await expect(save).toBeEnabled();
  const field = page.getByLabel("رقم الوصل", { exact: true });
  await field.fill("KEEP48");
  await expect(page.getByLabel("المتجر", { exact: true })).toHaveValue("801");
  replaced = true;
  await page.getByTitle("اضغط لتحدّث الأرقام الآن").click();
  const review = page.getByRole("button", { name: "إعادة اختيار المنشأ" });
  await expect(review).toBeVisible();
  await expect(save).toBeDisabled();
  await expect(field).toHaveValue("KEEP48");
  await review.click();
  await expect(page.getByLabel("المتجر", { exact: true })).toHaveValue("802");
  await expect(save).toBeEnabled();
  await expect(field).toHaveValue("KEEP48");
});

test("لا يعيد استعمال شروط الفرع السابق عند نقل المتجر نفسه", async ({ page }) => {
  await page.clock.install();
  await page.route("**/api/auth/me", async (route) => {
    const response = await route.fetch();
    const me = await response.json();
    me.user.scope = "company";
    me.user.branchId = null;
    await route.fulfill({ response, json: me });
  });
  let branchId = 7;
  await page.route("**/api/merchants/32", async (route) => {
    const response = await route.fetch();
    const merchant = await response.json();
    merchant.stores = [{ id: 803, isActive: true, branchId, name: "متجر تجريبي" }];
    await route.fulfill({ response, json: merchant });
  });
  let rules = 0;
  await page.route("**/api/shipments/asked?*", (route) => {
    rules++;
    return route.fulfill({ json: { photo: "off" } });
  });
  const loaded: string[] = [];
  await page.route("**/api/couriers?*", (route) => {
    loaded.push(new URL(route.request().url()).searchParams.get("branchId") ?? "");
    return route.fulfill({ json: [] });
  });
  await page.goto(url);
  await expect.poll(() => loaded).toEqual(["7"]);
  branchId = 9;
  await page.clock.fastForward(20_000);
  await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
  const review = page.getByRole("button", { name: "إعادة اختيار المنشأ" });
  await expect(review).toBeVisible();
  await expect(page.getByRole("button", { name: "احفظ وابدأ التالي" })).toBeDisabled();
  const before = rules;
  await review.click();
  await expect.poll(() => loaded.includes("9")).toBe(true);
  expect(rules).toBe(before + 1);
});
