import type { ShipmentList } from "@dahab/shared";
import { expect, test } from "@playwright/test";
import { MANAGER, shotAll, whatHappened } from "./helpers.ts";

test.use({ storageState: MANAGER.session });

test("أرجع الزبون قطعة بعد تسليمها: خطوة واحدة، ثم ملصقها", async ({ page }) => {
  await page.goto("/shipments");
  // ما دُفع لتاجرها لا يرجع منه شيء، فتُختار أول شحنة يسمح السيرفر بها
  const { items }: ShipmentList = await (
    await page.request.get("/api/shipments?view=all&status=delivered&pageSize=50")
  ).json();
  let number: string | undefined;
  for (const item of items) {
    const offer = await page.request.get(`/api/shipments/${item.number}/take-back`);
    if (!offer.ok()) continue;
    const { stopped, isPrepaid } = await offer.json();
    if (stopped === null && !isPrepaid) {
      number = item.number;
      break;
    }
  }
  if (!number) throw new Error("no delivered shipment to take a piece from");

  await page.goto(`/shipments/${number}`);
  await whatHappened(page, "أرجع الزبون قطعة");
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("ما الذي رجع؟").fill("قميص أزرق");
  await dialog.getByLabel("ما يعود للزبون (د.ع)").fill("5000");
  await dialog
    .getByLabel("لماذا رجعت، ومن وافق عند التاجر؟")
    .fill("المقاس صغير، ووافق صاحب المتجر");
  await shotAll(page, "take-back");
  await dialog.getByRole("button", { name: "سجّل رجوعها" }).click();
  await expect(page.getByRole("heading", { name: "رجعت القطعة" })).toBeVisible();
  await expect(dialog.getByRole("link", { name: "اطبع ملصقها" })).toBeVisible();
  await shotAll(page, "take-back-done");
  await page.keyboard.press("Escape");
  await expect(page.getByText(/رجع منها: قميص أزرق/)).toBeVisible();
  await page.getByRole("button", { name: "ماذا حدث؟" }).click();
  await expect(page.getByRole("dialog").getByText("أرجع الزبون قطعة")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await shotAll(page, "take-back-after");
});
