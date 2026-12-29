import { expect, test } from "@playwright/test";
import { shotAll } from "../helpers.ts";
import { OWNER, openSection } from "./merchant.ts";

test.use({ storageState: OWNER.session });

test("إعلان الإدارة يصل تنبيهاته، ويقرؤه كله في مكانه", async ({ page }) => {
  await page.goto("/");
  await openSection(page, "التنبيهات");
  const row = page.getByRole("button", { name: /الاستلام صباح الخميس/ });
  await expect(row).toContainText("ومن يحتاج وقتاً آخر يطلب الاستلام من التطبيق.");
  await shotAll(page, "portal-announcement");
  await row.click();
  // قُرئ، ولم يخرج من شاشته
  await expect(row).toHaveCount(0);
  await expect(page.getByText("الاستلام صباح الخميس")).toBeVisible();
  await expect(page).toHaveURL(/\/notices$/);
});
