import { expect, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session, viewport: { width: 360, height: 780 } });
const entry = "/shipments/entry?merchantId=32&governorate=najaf";

test("يبقى المندوب غير المتاح ظاهراً حتى إلغاء تثبيته مع بقاء التاجر والمحافظة", async ({
  page,
}) => {
  await page.route(/\/api\/couriers\?/, (route) => route.fulfill({ json: [] }));
  await page.goto(`${entry}&courierId=99999999`);
  const courier = page.getByLabel("تُسند إلى المندوب");
  await expect(courier.locator("option:checked")).toHaveText("المندوب المثبّت غير متاح");
  const clear = page.getByRole("button", { name: "إلغاء تثبيت المندوب" });
  await expect(clear).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  if (process.env.PREVIEW48)
    await page.screenshot({ path: `${process.env.PREVIEW48}/panel48.png` });
  await clear.click();
  await expect(page).not.toHaveURL(/courierId=/);
  await expect(page).toHaveURL(/merchantId=32/);
  await expect(page.getByLabel("محافظة كل وصل")).toHaveValue("najaf");
  await expect(courier).toHaveValue("");
  await expect(page.getByText("لا يوجد مندوب متاح اليوم في هذا الفرع.")).toBeVisible();
});

test("تصحيح متجر من رابط قديم يزيل المندوب المرتبط به", async ({ page }) => {
  await page.goto(`${entry}&storeId=99999999&courierId=99999999`);
  await page.getByRole("button", { name: "إلغاء تثبيت المتجر" }).click();
  await expect(page).not.toHaveURL(/storeId=|courierId=/);
  await expect(page).toHaveURL(/merchantId=32/);
  await expect(page.getByLabel("تُسند إلى المندوب")).toBeEnabled();
});

test("إعادة جلب بيانات التاجر عند فشل الطلب دون تغيير التثبيت", async ({ page }) => {
  let failed = true;
  await page.route("**/api/merchants/32", (route) =>
    failed
      ? route.fulfill({ status: 503, json: { code: "unavailable", message: "تعذر الاتصال" } })
      : route.continue(),
  );
  await page.goto(entry);
  const retry = page.getByRole("button", { name: "إعادة المحاولة" });
  await expect(retry).toBeVisible({ timeout: 15000 });
  failed = false;
  await retry.click();
  await expect(page.getByLabel("تُسند إلى المندوب")).toBeEnabled();
  await expect(page).toHaveURL(/merchantId=32/);
  await expect(retry).toHaveCount(0);
});

test("تثبيت التخزين في الرابط لا يفتح خيارات المندوب لموظف الإدخال", async ({ page }) => {
  await page.route("**/api/auth/me", async (route) => {
    const response = await route.fetch();
    const me = await response.json();
    await route.fulfill({
      response,
      json: {
        ...me,
        user: {
          ...me.user,
          permissions: me.user.permissions.filter(
            (permission: string) =>
              permission !== "shipments.store" && permission !== "couriers.supervise",
          ),
        },
      },
    });
  });
  const requests: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/couriers") requests.push(request.url());
  });
  await page.goto(`${entry}&isHere=true`);
  await page.getByRole("button", { name: "إلغاء تثبيت التخزين" }).click();
  await expect(page).not.toHaveURL(/isHere=/);
  await expect(page.getByLabel("يبقى للوصل التالي")).toBeVisible();
  await expect(page.getByLabel("تُسند إلى المندوب")).toHaveCount(0);
  await expect(page.getByLabel(/الطرود أمامي/)).toHaveCount(0);
  expect(requests).toEqual([]);
});
