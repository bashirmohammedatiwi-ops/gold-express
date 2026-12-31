import { expect, test } from "@playwright/test";
import { createShipment, MANAGER, whatHappened } from "./helpers.ts";

test.use({ storageState: MANAGER.session });

test("مشكلة أخرى من صفحة الشحنة تُسجل على رقمها وتظهر عند الرجوع إليها", async ({ page }) => {
  const number = await createShipment(page);
  await whatHappened(page, "بلّغ عن مشكلة");
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("ما المشكلة؟").selectOption({ label: "مشكلة أخرى" });
  const fixed = dialog.getByLabel("رقم الشحنة");
  await expect(fixed).toHaveValue(number);
  await expect(fixed).not.toBeEditable();
  await expect(dialog.getByLabel(/^القيمة/)).toHaveCount(0);
  await dialog.getByLabel("ماذا حدث؟").fill("قال التاجر إن القطع غير بضاعته");
  const response = page.waitForResponse(
    (r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/api/cases",
  );
  await dialog.getByRole("button", { name: "أرسل البلاغ" }).click();
  const result = await response;
  expect(result.request().postDataJSON()).toMatchObject({
    number,
    kind: "other",
    courierId: null,
    merchantId: null,
    branchId: null,
    value: 0,
  });
  expect(result.status()).toBe(201);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("مشكلة أخرى");
  await page.goto(`/shipments/${number}`);
  await expect(page.getByRole("link", { name: /مشكلة أخرى/ })).toBeVisible();
});
