import { expect, test } from "@playwright/test";
import { MANAGER, openSection, shot } from "./helpers.ts";

test.use({ storageState: MANAGER.session });

test("شحنة من الإنشاء إلى الإلغاء، ورقم الزبون لا يظهر إلا بطلب", async ({ page }) => {
  await page.goto("/");
  await openSection(page, "الشحنات");
  await expect(page.locator("tbody tr").first()).toBeVisible();
  await shot(page, "shipments");

  await page.getByRole("link", { name: "شحنة جديدة" }).click();
  await page.getByLabel("التاجر", { exact: true }).fill("عطور الشرق");
  await page.getByRole("button", { name: "عطور الشرق النجف" }).click();
  await page.getByLabel("هاتف الزبون").fill("0770 555 1234");
  await page.getByLabel("المحافظة").selectOption("najaf");
  await page.getByLabel("المنطقة").selectOption({ label: "حي السلام" });
  await expect(page.getByText(/5,000/).first()).toBeVisible();
  await page.getByLabel("العنوان وأقرب نقطة دالة").fill("قرب المدرسة");
  await page.getByLabel("المبلغ من الزبون").fill("45000");
  await shot(page, "shipment-new", true);
  await page.getByRole("button", { name: "حفظ وفتح الشحنة" }).click();

  await expect(page).toHaveURL(/\/shipments\/\d{10}$/);
  await expect(page.getByText("07705551234")).toHaveCount(0);
  await page.getByRole("button", { name: "كشف الرقم" }).click();
  await expect(page.getByText("07705551234")).toBeVisible();
  await shot(page, "shipment", true);

  await page.getByRole("button", { name: "إلغاء الشحنة" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("السبب").fill("كتبها التاجر مرتين");
  await dialog.getByRole("button", { name: "إلغاء الشحنة" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("كتبها التاجر مرتين")).toBeVisible();
  await expect(page.getByRole("button", { name: "إلغاء الشحنة" })).toHaveCount(0);
});
