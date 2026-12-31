import { expect, test } from "@playwright/test";
import { ADMIN, shot } from "./helpers.ts";

test.use({ storageState: ADMIN.session });

test("تضيف الإدارة رسماً وترى ما يبقى من أجور الشهر، ثم تحذفه", async ({ page }) => {
  await page.goto("/official-fees");
  const total = page.getByText(/^يبقى لنا من أجور/).locator("..");
  const before = await total.textContent();
  await page.getByRole("button", { name: "أضف رسماً" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("اسم الرسم").fill("رسم التجربة");
  await dialog.getByLabel("كيف يُحسب").selectOption({ label: "نسبة من أجور التسليم" });
  await dialog.getByLabel("النسبة من مئة").fill("10");
  await dialog.getByLabel("من يوم").fill("2026-01-01");
  await shot(page, "official-fee-new");
  await dialog.getByRole("button", { name: "أضف الرسم" }).click();
  await expect(page.getByText("رسم التجربة: 10% من أجور التسليم")).toBeVisible();
  await expect(total).not.toHaveText(before ?? "");
  await shot(page, "official-fees");

  await page.getByRole("button", { name: "تغيير رسم التجربة" }).click();
  await dialog.getByText("كُتب خطأ؟").click();
  await shot(page, "official-fee-end");
  await dialog.getByRole("button", { name: "احذف الرسم" }).click();
  await expect(page.getByText("رسم التجربة")).toHaveCount(0);
  await expect(total).toHaveText(before ?? "");
});
