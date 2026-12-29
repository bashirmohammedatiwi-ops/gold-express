/** تأسيس فرع وما يتبعه: مناطقه بين المركز والأطراف، ومساراته، وأجور مندوبيه */
import { expect, test } from "@playwright/test";
import { ADMIN, MANAGER, shotAll } from "./helpers.ts";

test.describe("الإدارة العامة", () => {
  test.use({ storageState: ADMIN.session });

  test("تجعل كثيراً من المناطق أطرافاً مرة واحدة", async ({ page }) => {
    await page.goto("/settings/areas?governorate=najaf");
    await page.getByRole("button", { name: "حدد" }).click();
    await page.getByLabel("تحديد حي السلام").check();
    await page.getByLabel("تحديد حي الأمير").check();
    await expect(page.getByRole("status").filter({ hasText: "حددت منطقتين" })).toBeVisible();
    await shotAll(page, "areas-select");
    await page.getByRole("button", { name: "اجعلها الأطراف" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("أجرة الأطراف");
    await shotAll(page, "areas-zone-dialog");
    await dialog.getByRole("button", { name: "اجعلها الأطراف" }).click();
    // أجرة الأطراف في النجف أعلى، فيُرفض بأسمائها ولا يتغير شيء
    await expect(
      dialog
        .getByRole("alert")
        .or(dialog.getByText(/لم يتغير شيء/))
        .first(),
    ).toBeVisible();
  });
});

test.describe("الإدارة العامة، أرقام الشركة", () => {
  test.use({ storageState: ADMIN.session });

  test("عمولة الأطراف للشركة كلها من أرقام العمل", async ({ page }) => {
    await page.goto("/settings/work-rules");
    await page.getByRole("button", { name: "مكان بعمولة أخرى" }).click();
    await page.getByLabel("العمولة (د.ع)", { exact: true }).fill("3000");
    await page.getByText("عمولة المندوب حسب المكان").scrollIntoViewIfNeeded();
    await shotAll(page, "work-rules-rates");
  });
});

test.describe("مسارات الفروع", () => {
  test.use({ storageState: ADMIN.session });

  test("مسار جديد ذهاباً ورجوعاً، ثم يُعدّل وحده", async ({ page }) => {
    await page.goto("/branches/routes");
    await expect(page.getByRole("row").nth(1)).toBeVisible();
    await shotAll(page, "branch-routes");
    await page.getByRole("button", { name: "مسار جديد" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("من فرع").selectOption({ label: "النجف" });
    await dialog.getByLabel("إلى فرع").selectOption({ label: "أربيل" });
    await dialog.getByLabel("من يحملها؟").selectOption({ label: "حافلة" });
    await dialog.getByLabel("اسم الحافلة أو مكتبها").fill("حافلات الشمال");
    await dialog.getByLabel("شحنة المركز (د.ع)").fill("0");
    await dialog.getByLabel("شحنة الأطراف (د.ع)").fill("0");
    await dialog.getByLabel("مبلغ ثابت للرحلة (د.ع)").fill("25000");
    await dialog.getByLabel("ساعة الخروج (اختياري)").fill("20:00");
    await dialog.getByLabel("ساعات الطريق (اختياري)").fill("9");
    await dialog.getByLabel("الأحد").check();
    await dialog.getByLabel("الأربعاء").check();
    await shotAll(page, "branch-route-dialog");
    await dialog.getByRole("button", { name: "إضافة المسار" }).click();
    await expect(dialog).toBeHidden();
    await page.goto("/branches/routes?carriedBy=bus");
    await expect(page.getByRole("button", { name: "تعديل مسار من أربيل إلى النجف" })).toBeVisible();
    await page.getByRole("button", { name: "تعديل مسار من النجف إلى أربيل" }).click();
    await dialog.getByLabel("مبلغ ثابت للرحلة (د.ع)").fill("30000");
    await dialog.getByRole("button", { name: "حفظ التعديل" }).click();
    await expect(dialog).toBeHidden();
    await expect(
      page.getByRole("row").filter({ hasText: "حافلات الشمال" }).filter({ hasText: "30,000" }),
    ).toHaveCount(1);
  });

  test("كلفة النقل تفتح رحلاتها، وكلفة رحلة تُغيَّر بسبب", async ({ page }) => {
    await page.goto("/reports/transport?from=today-30&to=today");
    await expect(page.getByRole("row").nth(1)).toBeVisible();
    await shotAll(page, "transport-routes");
    await page.getByRole("button", { name: "الفروع" }).click();
    await expect(page.getByRole("columnheader", { name: /دفعه على النقل/ })).toBeVisible();
    await shotAll(page, "transport-branches");
    await page.getByRole("row").nth(1).getByRole("link").first().click();
    await expect(page).toHaveURL(/\/trips\?.*fromBranchId/);
    await expect(page.getByText(/رحلات انطلقت/)).toBeVisible();
    await shotAll(page, "trips-from-report");
    await page
      .getByRole("link", { name: /فتح الرحلة/ })
      .first()
      .click();
    await page.getByRole("button", { name: /غيّر الكلفة|اكتب كلفتها/ }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("الكلفة (د.ع)").fill("32500");
    await dialog.getByLabel("السبب").fill("استأجرنا سيارة ثانية");
    await shotAll(page, "trip-cost-dialog");
    await dialog.getByRole("button", { name: "احفظ الكلفة" }).click();
    await expect(page.getByText("كلّفت الشركة 32,500 د.ع")).toBeVisible();
    await shotAll(page, "trip-cost");
  });
});

test.describe("مدير الفرع", () => {
  test.use({ storageState: MANAGER.session });

  test("رحلة جديدة تأخذ موعدها ومن يحملها من مسارها", async ({ page }) => {
    await page.goto("/trips");
    await page.getByRole("button", { name: "رحلة جديدة" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("إلى فرع").selectOption({ label: "أربيل" });
    await expect(dialog.getByText(/تحملها حافلة حافلات الشمال/)).toBeVisible();
    await expect(dialog.getByLabel("متى تصل؟")).not.toHaveValue("");
    await shotAll(page, "trip-from-route");
  });

  test("يرتب مندوبي الأطراف وحدها", async ({ page }) => {
    await page.goto("/dispatch/areas");
    await page.getByLabel("الموقع").selectOption({ label: "أطراف المحافظة" });
    await expect(page).toHaveURL(/zone=outskirts/);
    await shotAll(page, "dispatch-areas-outskirts");
  });

  test("يحدد أجر مندوب: راتب وعمولة تختلف في الأطراف وأجر الاستلام", async ({ page }) => {
    await page.goto("/couriers");
    await page
      .getByRole("button", { name: /^تعديل / })
      .first()
      .click();
    await page.getByRole("menuitem", { name: "أجره وحد نقده" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByText("الاثنان", { exact: true }).click();
    await dialog.getByLabel("راتبه في الشهر (د.ع)").fill("600000");
    await dialog.getByLabel("عمولته عن كل تسليم (د.ع)").fill("1000");
    await dialog.getByRole("button", { name: "مكان بعمولة أخرى" }).click();
    await dialog.getByLabel("العمولة (د.ع)", { exact: true }).fill("1750");
    await dialog.getByLabel("أجره عن كل شحنة يستلمها من التاجر (د.ع)").fill("250");
    await shotAll(page, "courier-pay");
    await dialog.getByRole("button", { name: "حفظ" }).click();
    await expect(dialog).toBeHidden();
    await page
      .getByRole("button", { name: /^تعديل / })
      .first()
      .click();
    await page.getByRole("menuitem", { name: "أجره وحد نقده" }).click();
    await expect(dialog.getByLabel("راتبه في الشهر (د.ع)")).toHaveValue("600000");
    await expect(dialog.getByLabel("العمولة (د.ع)", { exact: true })).toHaveValue("1750");
    // كما كان، فبقية التجربة تعدّ نقده بعمولة الفرع
    await dialog.getByText("عن كل شحنة", { exact: true }).click();
    await dialog.getByLabel("عمولته عن كل تسليم (د.ع)").fill("");
    await dialog.getByRole("button", { name: "أزل السطر 1" }).click();
    await dialog.getByLabel("أجره عن كل شحنة يستلمها من التاجر (د.ع)").fill("");
    await dialog.getByRole("button", { name: "حفظ" }).click();
    await expect(dialog).toBeHidden();
  });
});
