import type { CourierRow } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { createShipment, MANAGER, shotAll } from "./helpers.ts";

test.use({ storageState: MANAGER.session });

/** لا نعتمد على ما تركته الاختبارات السابقة في أول صفحة من شحنات الفرع */
async function storeShipment(page: Page) {
  const number = await createShipment(page);
  const stored = await page.request.post(`/api/shipments/${number}/operations`, {
    headers: { origin: new URL(page.url()).origin },
    data: { requestId: crypto.randomUUID(), operation: "warehouse_in" },
  });
  expect(stored.ok(), await stored.text()).toBe(true);
  return number;
}

test("يحدد شحنات، ويرى ما سيتغير وما لا ولماذا، ثم يسندها مرة واحدة", async ({ page }) => {
  const ready = await storeShipment(page);
  const assigned = await storeShipment(page);
  const { user } = await (await page.request.get("/api/auth/me")).json();
  const couriers: CourierRow[] = await (
    await page.request.get(`/api/couriers?branchId=${user.branchId}`)
  ).json();
  const courier = couriers.find((row) => row.isActive && !row.onLeave);
  if (!courier) throw new Error("لا يوجد مندوب يعمل في الفرع اليوم");

  // تبقى الثانية محددة بعد التنفيذ لأنها موزعة عليه من قبل
  const given = await page.request.post("/api/shipments/bulk", {
    headers: { origin: new URL(page.url()).origin },
    data: {
      action: "assign",
      courierId: courier.courierId,
      accepted: ["cash_full", "over_load"],
      items: [{ number: assigned, requestId: crypto.randomUUID() }],
    },
  });
  expect(await given.json()).toMatchObject({ items: [{ number: assigned, outcome: "changes" }] });

  await page.goto(`/shipments?status=at_warehouse&toBranchId=${user.branchId}`);
  await page.getByRole("button", { name: "حدد", exact: true }).click();
  const choose = (number: string) => page.getByRole("checkbox", { name: `تحديد ${number}` });
  await expect(choose(ready)).toBeVisible();
  await page.getByRole("button", { name: /^حدد شحنات المخزن/ }).click();
  await expect(choose(ready)).toBeChecked();
  await expect(choose(assigned)).toBeChecked();
  // نتحقق من الاختيار السريع دون تنفيذ أي تغيير على شحنات الاختبارات الأخرى.
  await page.getByRole("button", { name: "ألغِ التحديد", exact: true }).click();
  await page.getByRole("button", { name: "حدد", exact: true }).click();
  await choose(ready).check();
  await choose(assigned).check();
  await expect(page.getByRole("status").filter({ hasText: /^حددت/ })).toBeVisible();
  await shotAll(page, "bulk-bar");
  await page.getByRole("button", { name: "أسندها إلى مندوب" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("المندوب").selectOption(courier.courierId);
  await expect(dialog.getByText(/^لا تتغير/)).toBeVisible();
  await expect(dialog.getByText(/موزعة عليه من قبل/)).toBeVisible();
  // قد تظهر موافقة الحمولة بعد قبول حد النقد، فننتظر المعاينة التالية لكل قرار
  for (const reason of [/وصل المندوب حد نقده/, /فوق حمولة المندوب/]) {
    const question = dialog.getByRole("checkbox", { name: reason });
    if (await question.isVisible()) {
      const preview = page.waitForResponse("**/api/shipments/bulk/preview");
      await question.check();
      await preview;
      await expect(question).toHaveCount(0);
    }
  }
  await expect(dialog.getByText(/^تتغير/)).toBeVisible();
  await expect(dialog.getByRole("region", { name: "ملخص المعاينة" })).toContainText("جاهز للتنفيذ");
  const details = dialog.getByText("أرقام الشحنات الجاهزة");
  await details.click();
  await expect(dialog.getByRole("link", { name: ready })).toBeVisible();
  await details.click();
  await shotAll(page, "bulk-preview");
  const saved = page.waitForResponse("**/api/shipments/bulk");
  await dialog.getByRole("button", { name: /^نفّذ على/ }).click();
  const response = await saved;
  expect((await response.json()).items).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ number: ready, outcome: "changes" }),
      expect.objectContaining({ number: assigned, outcome: "refused", code: "already_his" }),
    ]),
  );
  await expect(dialog.getByText(/^تغيرت/)).toBeVisible();
  await shotAll(page, "bulk-done");
  await expect(dialog.getByRole("region", { name: "حصيلة التنفيذ" })).toContainText("تم التنفيذ");
  await expect(dialog.getByRole("button", { name: "انسخ أرقام الباقي" })).toBeVisible();
  const retry = page.waitForRequest("**/api/shipments/bulk/preview");
  await dialog.getByRole("button", { name: /^أعد المحاولة على الباقي/ }).click();
  const original = response.request().postDataJSON().items;
  expect((await retry).postDataJSON()).toMatchObject({
    items: [original.find((item: { number: string }) => item.number === assigned)],
    accepted: [],
  });
  await expect(dialog.getByText(/موزعة عليه من قبل/)).toBeVisible();
  await expect(dialog.getByRole("button", { name: /^نفّذ على/ })).toHaveCount(0);
  await dialog.getByRole("button", { name: "رجوع", exact: true }).click();
  await expect(choose(assigned)).toBeChecked();
  await expect(choose(ready)).not.toBeChecked();
});
