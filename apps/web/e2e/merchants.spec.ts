import { expect, test } from "@playwright/test";
import { ADMIN, shotAll } from "./helpers.ts";

test.use({ storageState: ADMIN.session });

test("تاجر نثق به وأُعفي من المتابعة: السبب في ملفه وفي القائمة", async ({ page }) => {
  await page.goto("/merchants/32");
  await page.getByRole("button", { name: "تعديل", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("الحالة").selectOption({ label: "موثوق" });
  await dialog.getByLabel("لماذا نثق به؟").fill("معنا منذ سنتين بلا مشكلة");
  await dialog.getByLabel("شحناته المتعثرة").selectOption({ label: "لا يتصل بها أحد" });
  await dialog.getByLabel("سبب الإعفاء من المتابعة").fill("طلب ألا نتصل بزبائنه");
  await shotAll(page, "merchant-standing");
  await dialog.getByRole("button", { name: "حفظ التعديل" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("معفى: طلب ألا نتصل بزبائنه")).toBeVisible();
  await page.goto("/merchants");
  await page.getByRole("button", { name: "الموثوقون" }).click();
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody tr")).toContainText("بلا متابعة: طلب ألا نتصل بزبائنه");
  await shotAll(page, "merchants-trusted");
});
