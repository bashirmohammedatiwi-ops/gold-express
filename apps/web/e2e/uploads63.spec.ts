import { expect, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
const file = {
  id: 630,
  merchantId: 32,
  merchantName: "دار النخيل",
  storeId: null,
  storeName: null,
  name: "طلبات الإثنين.xlsx",
  byName: "المكتب",
  createdAt: "2026-12-27T13:00:00.000Z",
  rows: 10,
  ready: 2,
  readyAmount: 72500,
  created: 5,
  doubtful: 2,
  refused: 1,
  withoutArea: 1,
  headers: [],
  columns: [],
  issues: [],
  missing: [],
  readyRows: [],
  refusedRows: [],
  reviewVersion: "a".repeat(64),
  doubtfulRows: [8, 10].map((line) => ({
    line,
    name: "علي",
    phone: null,
    text: "يشبه طلباً سابقاً",
    values: [],
  })),
  asksThousands: false,
  inThousands: false,
};
const line = {
  line: 9,
  name: "علي",
  phone: null,
  state: "refused",
  number: null,
  text: "المبلغ فارغ",
  fixed: [],
  values: { name: "علي", address: "قرب المدرسة" },
  isAreaKnown: true,
};
for (const width of [1440, 360]) {
  test(`يفصل مبلغ الجاهزة ويطلب موافقة مستقلة على المتشابهة بعرض ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 360 ? 840 : 960 });
    const calls: boolean[] = [];
    await page.route("**/api/shipment-uploads/630", (r) => r.fulfill({ json: file }));
    await page.route("**/api/shipment-uploads/630/lines?*", (r) =>
      r.fulfill({ json: { items: [line], nextCursor: null } }),
    );
    await page.route("**/api/shipment-uploads/630/create", (r) => {
      calls.push(r.request().postDataJSON().withDoubtful);
      return r.fulfill({ status: 503, json: { code: "retry", message: "توقف الاتصال" } });
    });
    await page.goto("/shipments/files/630");
    await expect(page.getByText("مبلغ الجاهزة فقط", { exact: true })).toBeVisible();
    await expect(page.getByText("72,500 د.ع", { exact: true })).toBeVisible();
    await expect(page.getByText("المبلغ فارغ")).toBeVisible();
    const both = page.getByRole("button", { name: "أنشئها مع المتشابهة" });
    await expect(page.getByRole("button", { name: "أنشئ شحنتين", exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    if (process.env.PREVIEW63)
      await page.screenshot({
        path: `${process.env.PREVIEW63}/${width === 360 ? "phone" : "desktop"}63.png`,
      });
    await both.click();
    const dialog = page.getByRole("dialog", { name: "تأكيد إنشاء المتشابهة" });
    await expect(dialog.getByText("المطلوب إنشاؤه: 4")).toBeVisible();
    await dialog.getByRole("button", { name: "رجوع" }).click();
    expect(calls).toEqual([]);
    await both.click();
    await dialog.getByRole("button", { name: "أؤكد الإنشاء" }).click();
    await expect(page.getByText(/راجع حالة الأسطر ثم أكمل/)).toBeVisible();
    expect(calls).toEqual([true]);
    await both.click();
    await expect(dialog).toBeVisible();
    expect(calls).toEqual([true]);
  });
}
