import { expect, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
const pinned = "/shipments/entry?merchantId=32&governorate=najaf";

test("التاجر المثبت لا يحتاج اقتراحات ولا دليل المناطق لمن لا يقرأ الفروع", async ({ page }) => {
  const unexpected: string[] = [];
  await page.route("**/api/auth/me", async (route) => {
    const response = await route.fetch();
    const me = await response.json();
    me.user.permissions = ["dashboard.use", "shipments.write", "shipments.read", "merchants.read"];
    await route.fulfill({ response, json: me });
  });
  page.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (["/api/areas", "/api/merchants", "/api/couriers"].includes(path)) unexpected.push(path);
  });
  await page.goto(pinned);
  await expect(page.getByText(/لا تملك صلاحية قراءة دليل المناطق/)).toBeVisible();
  await expect(page.locator("input[name=reference]")).toBeFocused();
  await expect(page.getByLabel("المنطقة", { exact: true })).toHaveCount(0);
  await expect(page.getByLabel("المحافظة", { exact: true })).toHaveValue("najaf");
  await expect(page.getByLabel("تُسند إلى المندوب")).toHaveCount(0);
  expect(unexpected).toEqual([]);
});

test("بعد الحفظ لا يحجب طلب العدّاد المعلّق آخر وصل", async ({ page }) => {
  let reads = 0;
  let release = () => {};
  const gate = new Promise<void>((done) => {
    release = done;
  });
  await page.route("**/api/shipments/entries?*", async (route) => {
    if (++reads === 1) {
      await gate;
      await route.fulfill({ json: { count: 0, last: null } });
    } else await route.continue();
  });
  try {
    await page.goto(pinned);
    const mark = String(Date.now()).slice(-7);
    const ref = `${mark}-59`;
    const receipt = page.locator("input[name=reference]");
    await expect(receipt).toBeFocused();
    await expect.poll(() => reads).toBe(1);
    await receipt.fill(ref);
    await page.getByLabel("هاتف الزبون", { exact: true }).fill(`0774${mark}`);
    await page.getByLabel("المنطقة", { exact: true }).selectOption({ label: "حي السلام" });
    await page.getByLabel("العنوان وأقرب نقطة دالة").fill("قرب المدرسة");
    const amount = page.getByLabel("المبلغ من الزبون، مع الأجرة (د.ع)");
    await amount.fill("30000");
    await amount.press("Enter");
    await expect(page.getByText(`وصل ${ref}`)).toBeVisible();
    expect(reads).toBe(2);
  } finally {
    release();
  }
});
