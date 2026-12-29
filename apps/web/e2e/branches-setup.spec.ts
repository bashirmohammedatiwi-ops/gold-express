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

test.describe("المشرف", () => {
  test.use({ storageState: MANAGER.session });

  test("يرتب مندوبي الأطراف وحدها", async ({ page }) => {
    await page.goto("/dispatch/areas");
    await page.getByLabel("الموقع").selectOption({ label: "أطراف المحافظة" });
    await expect(page).toHaveURL(/zone=outskirts/);
    await shotAll(page, "dispatch-areas-outskirts");
  });
});
