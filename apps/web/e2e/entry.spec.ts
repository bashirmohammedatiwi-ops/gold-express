import { expect, test } from "@playwright/test";
import { MANAGER, shotAll } from "./helpers.ts";

test.describe("مدير الفرع", () => {
  test.use({ storageState: MANAGER.session });

  test("يدخل وصلاً بعد وصل بلوحة المفاتيح وحدها، ويتراجع عن آخرها فتعود حقوله", async ({ page }) => {
    const mark = String(Date.now()).slice(-7);
    const keys = page.keyboard;
    const receipt = page.getByLabel("رقم الوصل", { exact: true });
    await page.goto("/shipments/entry");
    await expect(page.getByRole("heading", { level: 1, name: "إدخال متتابع" })).toBeVisible();
    const count = page.locator("header").getByRole("link", { name: /^\d+$/ });
    const before = Number(await count.textContent());

    // التاجر أول ما يُكتب، وEnter يختار أول من وُجد
    await expect(page.getByLabel("التاجر", { exact: true })).toBeFocused();
    await keys.type("عطور الشرق");
    await expect(page.getByRole("button", { name: "عطور الشرق النجف" })).toBeVisible();
    await keys.press("Enter");
    await expect(receipt).toBeFocused();
    await page.getByLabel("محافظة كل وصل").selectOption("najaf");
    await receipt.focus();

    await keys.type(`${mark}-1`);
    await keys.press("Enter");
    await expect(page.getByLabel("هاتف الزبون", { exact: true })).toBeFocused();
    await keys.type(`0773${mark}`);
    await keys.press("Enter");
    // المحافظة مثبتة، فلا يتوقف عندها
    const area = page.getByLabel("المنطقة", { exact: true });
    await expect(area).toBeFocused();
    await area.selectOption({ label: "حي السلام" });
    await area.press("Enter");
    await expect(page.getByLabel("العنوان وأقرب نقطة دالة")).toBeFocused();
    await keys.type("قرب المدرسة");
    await keys.press("Enter");
    await keys.type("45000");
    await shotAll(page, "entry-writing");
    await keys.press("Enter");

    await expect(count).toHaveText(String(before + 1));
    await expect(page.getByText(`وصل ${mark}-1`)).toBeVisible();
    await expect(receipt).toBeFocused();
    await expect(receipt).toHaveValue("");
    await expect(page.getByLabel("المحافظة", { exact: true })).toHaveValue("najaf");

    // أخطأ: يتراجع من لوحة المفاتيح، ويصحح في مكانه، ويحفظ بالرقم نفسه
    await keys.press("Shift+Tab");
    await expect(page.getByRole("button", { name: "تراجع عنها" })).toBeFocused();
    await keys.press("Enter");
    await expect(page.getByText("ورقم وصلها صالح من جديد")).toBeVisible();
    await expect(count).toHaveText(String(before));
    await expect(receipt).toHaveValue(`${mark}-1`);
    await expect(area.locator("option:checked")).toHaveText("حي السلام");
    await shotAll(page, "entry-undone");
    const amount = page.getByLabel("المبلغ من الزبون، مع الأجرة (د.ع)");
    await expect(amount).toHaveValue("45000");
    await amount.fill("40000");
    await amount.press("Enter");
    await expect(count).toHaveText(String(before + 1));

    // الوصل نفسه يُعرف قبل أن يُكتب باقيه
    await expect(receipt).toHaveValue("");
    await keys.type(`${mark}-1`);
    await keys.press("Enter");
    await expect(page.getByText("مسجل من قبل في")).toBeVisible();
    await shotAll(page, "entry-again");

    // العدد يفتح ما عدّه
    await receipt.fill("");
    await count.click();
    const leave = page.getByRole("button", { name: "اخرج بلا حفظ" });
    if (await leave.isVisible()) await leave.click();
    await expect(page.getByText("أدخلتها بيدك")).toBeVisible();
    await expect(page.locator("tbody tr").first()).toContainText("40,000");
    await shotAll(page, "entry-mine");
  });
});
