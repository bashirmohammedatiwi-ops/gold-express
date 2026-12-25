import { expect, test } from "@playwright/test";
import { createShipment, MANAGER, openSection, shot } from "./helpers.ts";

test.use({ storageState: MANAGER.session });

test("شحنة من الإنشاء إلى الإلغاء، ورقم الزبون لا يظهر إلا بطلب", async ({ page }) => {
  await page.goto("/");
  await openSection(page, "الشحنات");
  await expect(page.locator("tbody tr").first()).toBeVisible();
  await shot(page, "shipments");

  await expect(page.getByRole("link", { name: "شحنة جديدة" })).toBeVisible();
  await createShipment(page);
  await expect(page.getByText("07705551234")).toHaveCount(0);
  await page.getByRole("button", { name: "كشف الرقم" }).click();
  await expect(page.getByText("07705551234")).toBeVisible();
  await shot(page, "shipment", true);

  await page.getByRole("button", { name: "إلغاء الشحنة" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("السبب").fill("كتبها التاجر مرتين");
  await dialog.getByRole("button", { name: "إلغاء الشحنة" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("كتبها التاجر مرتين")).toBeVisible();
  await expect(page.getByRole("button", { name: "إلغاء الشحنة" })).toHaveCount(0);
});
