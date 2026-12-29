import type { ScanResult } from "@dahab/shared";
import { expect, test } from "@playwright/test";
import { createShipment, MANAGER, openSection } from "./helpers.ts";

test.use({ storageState: MANAGER.session });

test("امتلأ تخزين الجهاز وانقطع الاتصال أثناء مسح طردين، فعادا بالترتيب بلا تكرار", async ({
  page,
}) => {
  const first = await createShipment(page);
  const second = await createShipment(page);
  expect(second).not.toBe(first);
  await openSection(page, "العمليات");
  await page.getByRole("button", { name: /أدخل ما وصل من التجار/ }).click();
  await expect(page.getByLabel("الماسح")).toBeFocused();
  const counter = page.locator("footer .figure");
  const before = Number.parseInt((await counter.textContent()) ?? "", 10);
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (this === localStorage && key.startsWith("scans:")) {
        throw new DOMException("لا توجد مساحة", "QuotaExceededError");
      }
      write.call(this, key, value);
    };
  });

  let offline = true;
  const attempts: { code: string; requestId: string }[] = [];
  const results: ScanResult[] = [];
  await page.route("**/api/scan-sessions/*/scans", async (route) => {
    attempts.push(route.request().postDataJSON());
    // يصل الطرد الأول إلى الخادم ويضيع الرد، ثم ينقطع الاتصال تماماً.
    if (offline && attempts.length > 1) return route.abort("internetdisconnected");
    const response = await route.fetch();
    results.push(await response.json());
    if (offline) return route.abort("internetdisconnected");
    await route.fulfill({ response });
  });
  for (const number of [first, second]) {
    await page.keyboard.type(number);
    await page.keyboard.press("Enter");
  }
  await expect.poll(() => results.length).toBe(1);
  const warning = page.getByText("تعذّر حفظ المسحات على هذا الجهاز", { exact: false });
  await expect(warning).toBeVisible();
  await expect(page.getByText(/محفوظة في هذا الجهاز/)).toHaveCount(0);
  const finish = page.getByRole("button", { name: "إنهاء" });
  await expect(finish).toBeDisabled();
  await expect(counter).toHaveText(new RegExp(`^${before}\\b`));
  const preview = process.env.PREVIEW37;
  if (preview) await page.screenshot({ path: `${preview}/scan37.png` });

  offline = false;
  await expect(page.getByRole("status")).toContainText(second, { timeout: 15_000 });
  await expect(warning).toBeHidden();
  await expect(finish).toBeEnabled();
  await expect(counter).toHaveText(new RegExp(`^${before + 2}\\b`));
  expect(results.map(({ scan }) => [scan.code, scan.ok])).toEqual([
    [first, true],
    [first, true],
    [second, true],
  ]);
  expect(results.map(({ counters }) => counters.scanned)).toEqual([
    before + 1,
    before + 1,
    before + 2,
  ]);
  expect(
    new Set(attempts.filter(({ code }) => code === first).map(({ requestId }) => requestId)).size,
  ).toBe(1);
  expect(new Set(attempts.map(({ requestId }) => requestId)).size).toBe(2);
  await finish.click();
  await expect(page).toHaveURL(/\/store$/);
});

test("يرفض الرقم الطويل ويوقف الإرسال عند تبدّل العمل ثم يستعيد المسحة بالمعرف نفسه", async ({
  page,
}) => {
  const number = await createShipment(page);
  await openSection(page, "العمليات");
  await page.getByRole("button", { name: /أدخل ما وصل من التجار/ }).click();
  await expect(page.getByLabel("الماسح")).toBeFocused();
  const attempts: string[] = [];
  let changed = true;
  await page.route("**/api/scan-sessions/*/scans", async (route) => {
    const body = route.request().postDataJSON();
    expect(body.expectedUserId).toBeTruthy();
    attempts.push(body.requestId);
    if (changed)
      return route.fulfill({ status: 409, json: { code: "work_changed", message: "تبدّل العمل" } });
    return route.continue();
  });
  await page.keyboard.type("1".repeat(121));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toContainText("120");
  expect(attempts).toEqual([]);
  await page.keyboard.type(number);
  await page.keyboard.press("Enter");
  await expect(page.getByText(/توقف الإرسال/)).toBeVisible();
  await expect(page.getByRole("button", { name: "إنهاء" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "اكتب الرقم" })).toBeDisabled();
  changed = false;
  await page.reload();
  await expect(page.getByRole("status")).toContainText(number);
  expect(attempts).toHaveLength(2);
  expect(attempts[0]).toBe(attempts[1]);
  await page.getByRole("button", { name: "إنهاء" }).click();
  await expect(page).toHaveURL(/\/store$/);
});

test("يعيد الحفظ قبل رجوع الشبكة ويستعيد الصف عند إعادة التحميل", async ({ page }) => {
  const number = await createShipment(page);
  await openSection(page, "العمليات");
  await page.getByRole("button", { name: /أدخل ما وصل من التجار/ }).click();
  await expect(page.getByLabel("الماسح")).toBeFocused();
  await page.setViewportSize({ width: 360, height: 780 });
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (k.startsWith("scans:")) {
        Storage.prototype.setItem = original;
        throw new DOMException("full", "QuotaExceededError");
      }
      original.call(this, k, v);
    };
  });
  const path = "**/api/scan-sessions/*/scans";
  await page.route(path, (route) => route.abort());
  await page.keyboard.type(number);
  await page.keyboard.press("Enter");
  await expect(page.getByText("تعذّر حفظ المسحات على هذا الجهاز")).toBeVisible();
  await expect(page.getByText(/محفوظة في هذا الجهاز/)).toBeVisible({ timeout: 8000 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(1);
  if (process.env.PREVIEW37)
    await page.screenshot({ path: `${process.env.PREVIEW37}/offline360.png` });
  await page.unroute(path);
  await page.reload();
  await expect(page.getByRole("status")).toContainText(number);
  await page.getByRole("button", { name: "إنهاء" }).click();
  await expect(page).toHaveURL(/\/store$/);
});
