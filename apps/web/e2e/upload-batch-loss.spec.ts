import { expect, type Page, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
const detail = "**/api/shipment-uploads/633";
const path = "/shipments/files/633";
async function setup(page: Page) {
  const file = {
    id: 633,
    merchantId: 32,
    name: "دفعات.csv",
    merchantName: "تاجر تجريبي",
    created: 0,
    ready: 2,
    doubtful: 1,
    reviewVersion: "b".repeat(64),
    doubtfulRows: [{ line: 4, name: null, phone: null, text: "يشبه طلباً سابقاً", values: [] }],
    readyAmount: 30000,
    rows: 3,
    refused: 0,
    issues: [],
    missing: [],
    columns: [],
    withoutArea: 0,
  };
  await page.route(detail, (r) => r.fulfill({ json: file }));
  await page.route(`${detail}/lines?*`, (r) =>
    r.fulfill({ json: { items: [], nextCursor: null } }),
  );
  return file;
}
test("ضياع جواب المتشابهة يحدّث الملف قبل المتابعة ولا يعيد الموافقة", async ({ page }) => {
  const file = await setup(page);
  const calls: { expectedUserId: string; withDoubtful: boolean }[] = [];
  await page.route(`${detail}/create`, (r) => {
    calls.push(r.request().postDataJSON());
    if (calls.length === 1) {
      Object.assign(file, { created: 1, ready: 1, readyAmount: 15000 });
      return r.abort();
    }
    Object.assign(file, { created: 2, ready: 0, readyAmount: 0 });
    return r.fulfill({ json: { created: 2, left: 0 } });
  });
  await page.goto(path);
  await page.getByRole("button", { name: "أنشئها مع المتشابهة" }).click();
  await page.getByRole("button", { name: "أؤكد الإنشاء" }).click();
  await expect(page.getByText(/راجع حالة الأسطر/)).toBeVisible();
  expect(calls).toHaveLength(1);
  await page.getByRole("button", { name: /^أنشئ شحنة/ }).click();
  await expect(page.getByRole("button", { name: /^أنشئ المتشابهة/ })).toBeVisible();
  expect(calls.map((b) => b.withDoubtful)).toEqual([true, false]);
  expect(calls[0]?.expectedUserId).toBeTruthy();
  expect(calls[1]?.expectedUserId).toBe(calls[0]?.expectedUserId);
});
test("توقف الدفعة بلا تقدم لا يدخل حلقة ولا يكرر موافقة المتشابهة", async ({ page }) => {
  await setup(page);
  const calls: boolean[] = [];
  await page.route(`${detail}/create`, (r) => {
    calls.push(r.request().postDataJSON().withDoubtful);
    if (calls.length > 2) return r.abort();
    return r.fulfill({ json: { created: 1, left: 2 } });
  });
  await page.goto(path);
  await page.getByRole("button", { name: "أنشئها مع المتشابهة" }).click();
  await page.getByRole("button", { name: "أؤكد الإنشاء" }).click();
  await expect(page.getByText(/لم تتقدّم الدفعة/)).toBeVisible();
  expect(calls).toEqual([true, false]);
});
test("مغادرة الملف أثناء الطلب تمنع إرسال دفعة تالية", async ({ page }) => {
  await setup(page);
  let resolve = () => {};
  const gate = new Promise<void>((done) => {
    resolve = done;
  });
  let calls = 0;
  await page.route(`${detail}/create`, async (r) => {
    calls++;
    await gate;
    return r.fulfill({ json: { created: calls, left: calls === 1 ? 1 : 0 } });
  });
  await page.goto(path);
  try {
    await page.getByRole("button", { name: "أنشئ شحنتين" }).click();
    await expect.poll(() => calls).toBe(1);
    await page.getByRole("link", { name: "رجوع إلى الملفات" }).click();
    await expect(page.getByRole("heading", { name: "ملف جديد" })).toBeVisible();
  } finally {
    resolve();
  }
  await page.waitForLoadState("networkidle");
  expect(calls).toBe(1);
});
test("عند تبدّل الحساب يغلق الملف دون تحديث بياناته بالجلسة الجديدة", async ({ page }) => {
  await setup(page);
  await page.route(`${detail}/create`, (r) =>
    r.fulfill({ status: 409, json: { code: "work_changed", message: "تغيّر الحساب" } }),
  );
  await page.goto(path);
  const button = page.getByRole("button", { name: "أنشئ شحنتين" });
  await expect(button).toBeVisible();
  let reads = 0;
  await page.route(detail, (r) => {
    reads++;
    return r.abort();
  });
  await button.click();
  await expect(page.getByText(/تغيّرت جلسة العمل/)).toBeVisible();
  await expect(button).toHaveCount(0);
  expect(reads).toBe(0);
});
test("فشل تحديث الملف بعد انقطاع الرد يحجب الإنشاء القديم", async ({ page }) => {
  await setup(page);
  await page.route(`${detail}/create`, (r) => r.abort());
  await page.goto(path);
  const button = page.getByRole("button", { name: "أنشئ شحنتين" });
  await expect(button).toBeVisible();
  await page.route(detail, (r) => r.abort());
  await button.click();
  await expect(button).toHaveCount(0);
});
