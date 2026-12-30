import { expect, test } from "@playwright/test";
import { createShipment, MANAGER, openSection, shot, whatHappened } from "./helpers.ts";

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

test("زبونة سبق أن اشترت: درجتها، ثم عنوانها بعد الموافقة، ورقم آخر يمسح ما امتلأ", async ({
  page,
}) => {
  await page.goto("/shipments/new");
  await page.getByLabel("التاجر", { exact: true }).fill("أزياء ليان");
  await page.getByRole("button", { name: "أزياء ليان النجف" }).click();
  const phone = page.getByLabel("هاتف الزبون");
  const name = page.getByLabel("اسم الزبون (اختياري)");
  await phone.fill("0770 555 0121");
  await expect(page.getByText("8 طلبات سابقة")).toBeVisible();
  await expect(name).toHaveValue("");
  await shot(page, "customer-score", true);
  await page.getByRole("button", { name: "استعمل بياناته" }).click();
  await page.getByRole("radio").first().check();
  await expect(name).toHaveValue("مريم حسن");
  await expect(page.getByLabel("المنطقة")).not.toHaveValue("");
  await shot(page, "customer-filled", true);

  await page.getByLabel("العنوان وأقرب نقطة دالة").fill("الباب الأزرق");
  await phone.fill("0770 555 0122");
  await expect(page.getByText("زبون مسجل عندنا")).toBeVisible();
  await expect(name).toHaveValue("");
  await expect(page.getByLabel("العنوان وأقرب نقطة دالة")).toHaveValue("");

  // الزبونة نفسها مرة ثانية: بحث جديد، فرقم الأول استُعمل
  await phone.fill("0770 555 0121");
  await page.getByRole("button", { name: "استعمل بياناته" }).click();
  await page.getByRole("radio").first().check();
  await expect(name).toHaveValue("مريم حسن");
});

test("شحنة من الإنشاء إلى الإلغاء، ورقم الزبون لا يظهر إلا بطلب", async ({ page }) => {
  await page.goto("/");
  await openSection(page, "إدارة الطلبات");
  await expect(page.locator("tbody tr").first()).toBeVisible();
  await shot(page, "shipments");

  await expect(page.getByRole("link", { name: "شحنة جديدة" })).toBeVisible();
  await createShipment(page);
  await expect(page.getByText("07705551234")).toHaveCount(0);
  await page.getByRole("button", { name: "كشف الرقم" }).click();
  await expect(page.getByText("07705551234")).toBeVisible();
  await shot(page, "shipment", true);

  await whatHappened(page, "إلغاء الشحنة");
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("السبب").fill("كتبها التاجر مرتين");
  await dialog.getByRole("button", { name: "إلغاء الشحنة" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("كتبها التاجر مرتين")).toBeVisible();
  // ما لم يعد ممكناً يختفي من الزر
  await page.getByRole("button", { name: "ماذا حدث؟" }).click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "إلغاء الشحنة" })).toHaveCount(0);
});

test("البحث أثناء الكتابة: خطأ السيرفر يُقال، والمحاولة الثانية تأتي بالنتائج", async ({ page }) => {
  await page.goto("/pickups");
  const failing = "**/api/shipments?q=*";
  await page.route(failing, (route) => route.fulfill({ status: 500, json: { message: "تعطل" } }));
  await page.getByLabel("البحث عن شحنة").fill("أزياء ليان النجف");
  const results = page.getByRole("region", { name: "أول النتائج" });
  await expect(results.getByRole("alert")).toBeVisible();
  await page.unroute(failing);
  await results.getByRole("button", { name: "حاول مرة ثانية" }).click();
  await expect(results.getByRole("link", { name: /^أزياء ليان النجف/ }).first()).toBeVisible();
  await expect(results.getByRole("link", { name: "افتحها" })).toBeVisible();
});
