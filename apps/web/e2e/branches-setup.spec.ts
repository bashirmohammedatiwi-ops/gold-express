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

test.describe("مدير الفرع", () => {
  test.use({ storageState: MANAGER.session });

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
