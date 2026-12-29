import { expect, test } from "@playwright/test";
import { ADMIN } from "./helpers.ts";

test.use({ storageState: ADMIN.session });

test("تظهر تبعات الصلاحيات قبل الحفظ وتختفي عند التراجع", async ({ page }) => {
  await page.goto("/settings/roles?role=accountant");
  await expect(page.getByRole("heading", { level: 2, name: "محاسب", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "تعديل", exact: true }).click();
  const editor = page.getByRole("dialog");
  const prices = editor.getByRole("checkbox", { name: "رؤية الأسعار", exact: true });
  const changes = editor.getByRole("heading", { name: "ما سيتغير عند الحفظ" });
  await expect(prices).toBeChecked();
  await prices.uncheck();
  await expect(changes).toBeVisible();
  await expect(editor.getByText(/صلاحيات مسحوبة/)).toBeVisible();
  await prices.check();
  await expect(changes).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "أغلق بلا حفظ" }).click();
  await expect(editor).toHaveCount(0);
  await page.getByRole("button", { name: "دور جديد" }).click();
  await editor.getByRole("checkbox", { name: "رؤية الشحنات", exact: true }).check();
  await expect(editor.getByText(/قد تظهر مبالغ الشحنات/)).toBeVisible();
  await expect(editor.getByText(/للاطلاع فقط/)).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "أغلق بلا حفظ" }).click();
});
