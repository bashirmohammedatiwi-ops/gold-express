import { expect, test } from "@playwright/test";
import { MANAGER, shotAll } from "./helpers.ts";

test.use({ storageState: MANAGER.session });

test("يُفتح كشف التوزيع من أي شحنة فيه، ويُطبع برقمه", async ({ page }) => {
  await page.goto("/manifests");
  const open = page.getByRole("link", { name: /^فتح الكشف/ });
  await expect(open.first()).toBeVisible();
  await shotAll(page, "manifests");
  const name = (await open.first().getAttribute("aria-label")) ?? "";
  await open.first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^كشف توزيع \d+$/);
  await shotAll(page, "manifest");
  const number = await page.locator('tbody a[href^="/shipments/"] bdi').last().innerText();
  await page.getByRole("button", { name: /^ما زالت معه/ }).click();
  await expect(page.locator("tbody tr").first()).toContainText("ما زالت معه");

  await page.goto("/manifests");
  await page.getByLabel("رقم الكشف أو أي شحنة فيه").fill(number);
  await expect(page).toHaveURL(new RegExp(`q=${number}`));
  await expect(open).toHaveCount(1);
  await expect(open).toHaveAttribute("aria-label", name);
  await page.getByRole("button", { name: "تنزيل Excel أو PDF" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
});
