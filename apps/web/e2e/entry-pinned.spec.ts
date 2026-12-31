import { expect, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });

test("يرجع إلى الحقول الأساسية المملوءة دون حفظ أو خسارة الكتابة", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  let writes = 0;
  await page.route("**/api/shipments/entries", (route) => {
    writes++;
    return route.abort();
  });
  await page.goto("/shipments/entry?merchantId=32&governorate=najaf");
  const ref = page.getByLabel("رقم الوصل", { exact: true });
  const phone = page.getByLabel("هاتف الزبون", { exact: true });
  const address = page.getByLabel("العنوان وأقرب نقطة دالة");
  const area = page.getByLabel("المنطقة", { exact: true });
  const amount = page.getByLabel("المبلغ من الزبون، مع الأجرة (د.ع)");
  await expect(ref).toBeFocused();
  await ref.fill("E59-001");
  await ref.press("Enter");
  await expect(phone).toBeFocused();
  await phone.fill("07701234567");
  await phone.press("Enter");
  await expect(area).toBeFocused();
  await area.selectOption({ label: "حي السلام" });
  await area.press("Enter");
  await expect(address).toBeFocused();
  await address.fill("قرب المدرسة");
  await address.press("Enter");
  await expect(amount).toBeFocused();
  await amount.fill("45000");
  await amount.press("Shift+Enter");
  await expect(address).toBeFocused();
  await expect(address).toHaveValue("قرب المدرسة");
  await address.press("Shift+Enter");
  await expect(area).toBeFocused();
  await phone.press("Shift+Enter");
  await expect(ref).toBeFocused();
  await ref.press("Shift+Enter");
  await expect(ref).toBeFocused();
  await expect(ref).toHaveValue("E59-001");
  await expect(amount).toHaveValue("45000");
  const note = page.locator("textarea[name=internalNote]");
  await note.fill("مراجعة");
  await note.press("End");
  await note.press("Shift+Enter");
  await expect(note).toHaveValue("مراجعة\n");
  expect(writes).toBe(0);
  if (process.env.PREVIEW59)
    await page.screenshot({ path: `${process.env.PREVIEW59}/form59.png`, fullPage: true });
});

test("على الهاتف يوضح أثر التثبيت قبل الحفظ", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/shipments/entry?merchantId=32&governorate=najaf");
  await expect(page.getByText("تسجيل فقط", { exact: true })).toBeVisible();
  await expect(page.locator("input[name=reference]")).toBeFocused();
  const storage = page.getByLabel("الطرود أمامي، وتدخل المخزن مع حفظها");
  await storage.click();
  await expect(storage).toBeChecked();
  await expect(page.getByText("تخزين عند الحفظ", { exact: true })).toBeVisible();
  await expect(page.getByText(/للتاجر .*دخول المخزن/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "الطرد والتحصيل" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  if (process.env.PREVIEW59)
    await page.screenshot({ path: `${process.env.PREVIEW59}/pins59.png`, fullPage: true });
});
