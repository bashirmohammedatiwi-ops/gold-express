import { expect, test } from "@playwright/test";
import { createShipment, MANAGER, openSection, shot } from "./helpers.ts";

test.use({ storageState: MANAGER.session });

test("رسالة الزبون تملأ الحقول، وما لم يُفهم يبقى فارغاً", async ({ page }) => {
  await page.goto("/shipments/new");
  await page
    .getByLabel("الصق رسالة الزبون (اختياري)")
    .fill("سارة علي\nالنجف حي السلام قرب جامع الرحمن\n٠٧٨٠ ٥٥٥ ٠١٦٣");
  await page.getByRole("button", { name: "رتّبها في الحقول" }).click();
  await expect(page.getByLabel("هاتف الزبون")).toHaveValue(/0?7805550163/);
  await expect(page.getByLabel("اسم الزبون (اختياري)")).toHaveValue("سارة علي");
  await expect(page.getByLabel("المحافظة")).toHaveValue("najaf");
  await expect(page.getByLabel("المنطقة").locator("option:checked")).toHaveText("حي السلام");
  await expect(page.getByLabel("العنوان وأقرب نقطة دالة")).toHaveValue("قرب جامع الرحمن");
  await expect(page.getByLabel("المبلغ من الزبون")).toHaveValue("");
  await shot(page, "shipment-message", true);
});

test("شحنة من الإنشاء إلى الإلغاء، ورقم الزبون لا يظهر إلا بطلب", async ({ page }) => {
  await page.goto("/");
  await openSection(page, "الشحنات");
  await expect(page.locator("tbody tr").first()).toBeVisible();
  await shot(page, "shipments");

  await expect(page.getByRole("link", { name: "شحنة جديدة" })).toBeVisible();
  await createShipment(page);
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
