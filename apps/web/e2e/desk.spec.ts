import { expect, test } from "@playwright/test";
import { ADMIN, CASHIER, MANAGER } from "./helpers.ts";

test.describe("شاشات العمل اليومية", () => {
  test.use({ storageState: MANAGER.session });
  test("البحث في المخزن ثم استعادة الأعمال بلا بدء عملية", async ({ page }) => {
    await page.goto("/store");
    const field = page.getByLabel("ابحث عن فرع أو مندوب أو تاجر");
    await field.fill("لا وجود لهذا الاسم");
    await expect(page.getByText("لا توجد أعمال مسح تطابق البحث والتصفية.")).toBeVisible();
    await page.getByRole("button", { name: "اعرض كل الأعمال" }).click();
    await expect(field).toHaveValue("");
    const incoming = page.getByRole("button", { name: /^وارد/ });
    await incoming.click();
    await expect(incoming).toHaveAttribute("aria-pressed", "true");
  });
});
test.describe("مفضلة الإدارة", () => {
  test.use({ storageState: ADMIN.session });
  test("يحفظ الشاشة ويعيد ترتيب النتائج ويزيلها", async ({ page }) => {
    await page.goto("/");
    const open = page.getByRole("button", { name: /اذهب إلى شاشة/ }).first();
    await open.click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("اسم الشاشة").fill("الشحنات");
    const name = await dialog.getByRole("option").first().locator("b").innerText();
    await dialog
      .getByRole("button", { name: /إلى المفضلة/ })
      .first()
      .click();
    await page.reload();
    await open.click();
    await expect(dialog.getByRole("option").first().locator("b")).toHaveText(name);
    await dialog.getByRole("button", { name: /من المفضلة/ }).click();
    await expect(dialog.getByRole("button", { name: /إلى المفضلة/ }).first()).toBeVisible();
  });
});
test.describe("عمل المحاسب", () => {
  test.use({ storageState: CASHIER.session });
  test("يبحث في المندوبين ثم يعود إلى القائمة", async ({ page }) => {
    await page.goto("/cash");
    const field = page.getByLabel("اسم المندوب أو مندوبه الرئيسي");
    await field.fill("مندوب لا وجود له");
    await expect(page.getByText("لا مندوب يطابق الاختيار.")).toBeVisible();
    await field.fill("");
    await expect(page.getByRole("list", { name: "المندوبون", exact: true })).toBeVisible();
  });
});
