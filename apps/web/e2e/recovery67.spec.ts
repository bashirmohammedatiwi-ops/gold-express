import { shipmentNumber } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
const courierId = "aaea5d45-7064-47f2-8140-4511ec367304";
const day = "2031-01-01";
const url = `/dispatch/scan?courierId=${courierId}&day=${day}`;
const courierName = "حسن علي";
const numbers = [shipmentNumber(670), shipmentNumber(671)];

async function interrupted(page: Page, partial: boolean, skipped = false) {
  const writes: Record<string, unknown>[] = [];
  const checks: Record<string, unknown>[] = [];
  await page.route("**/api/dispatch/available?*", (r) =>
    r.fulfill({ json: [{ courierId, courierName, assigned: 2, load: 30 }] }),
  );
  await page.route("**/api/dispatch/pick", (r) =>
    r.fulfill({
      json: {
        number: r.request().postDataJSON().code,
        answer: "picked",
        message: null,
        name: null,
      },
    }),
  );
  await page.route("**/api/shipments/bulk/preview", (r) =>
    r.fulfill({
      json: {
        items: numbers.map((number, i) =>
          skipped && i === 1
            ? { number, outcome: "waits", message: "تنتظر موافقة", code: "over_load" }
            : { number, outcome: "changes", message: null, code: null },
        ),
        courier: { courierId, courierName, before: 2, after: 4, load: 30 },
      },
    }),
  );
  await page.route("**/api/shipments/bulk", (r) => {
    writes.push(r.request().postDataJSON());
    return r.fulfill({ status: 503, json: { code: "offline", message: "تعذّر الحصول على الجواب" } });
  });
  await page.route("**/api/dispatch/pick-status", (r) => {
    checks.push(r.request().postDataJSON());
    return r.fulfill({ json: { confirmed: partial || skipped ? numbers.slice(0, 1) : numbers } });
  });
  await page.goto(url);
  const scanner = page.getByLabel("الماسح", { exact: true });
  for (const number of numbers) {
    await scanner.fill(number);
    await scanner.press("Enter");
    await expect(page.getByRole("status")).toContainText(number);
  }
  await page.getByRole("button", { name: "أسندها إليه: 2" }).click();
  await page.getByRole("button", { name: /^نفّذ على/ }).click();
  await expect(page.getByText(/لم نتأكد من نتيجة التنفيذ/)).toBeVisible();
  await expect(page.getByRole("button", { name: "إعادة إرسال نفس الطلب" })).toHaveCount(0);
  if (partial) await page.getByRole("button", { name: "افتح شاشة الاستعادة" }).click();
  else await page.reload();
  await expect(page.getByRole("heading", { name: "استعادة دفعة الإسناد" })).toBeVisible();
  await expect(scanner).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /أسندها إليه|اكتب الرقم|المرفوض|القائمة/ }),
  ).toHaveCount(0);
  expect(writes).toHaveLength(1);
  expect(checks).toHaveLength(0);
  await page.getByRole("button", { name: "تحقّق من الإسناد" }).click();
  await expect(page.getByText("تأكّد إسنادها", { exact: true })).toBeVisible();
  expect(checks).toHaveLength(1);
  expect(checks[0]).toMatchObject({
    courierId,
    day,
    items: writes[0]?.items,
    expectedUserId: writes[0]?.expectedUserId,
  });
  return { checks, writes, scanner };
}
for (const width of [1440, 360]) {
  const partial = width === 360;
  test(`استعادة نتيجة الإسناد دون تكرار التنفيذ ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: partial ? 780 : 960 });
    const { checks, writes, scanner } = await interrupted(page, partial);
    const finish = page.getByRole("button", {
      name: partial ? "راجع غير المؤكد" : "إنهاء الاستعادة",
    });
    await expect(finish).toBeInViewport({ ratio: 1 });
    await expect(page.locator("dd")).toHaveText(partial ? ["1", "1"] : ["2", "0"]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    if (process.env.PREVIEW67)
      await page.screenshot({
        path: `${process.env.PREVIEW67}/${partial ? "phone" : "desktop"}67.png`,
      });
    if (partial) {
      await page.getByRole("button", { name: "تحقّق مجدداً" }).click();
      await expect.poll(() => checks.length).toBe(2);
      expect(checks[1]).toEqual(checks[0]);
    }
    await finish.click();
    await expect(scanner).toBeFocused();
    const approve = page.getByRole("button", {
      name: partial ? "أسندها إليه: 1" : "أسندها إليه: 0",
    });
    await expect(approve).toBeVisible();
    if (partial) {
      await page.getByRole("button", { name: "القائمة 1" }).click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toContainText(shipmentNumber(671));
      await expect(dialog).not.toContainText(shipmentNumber(670));
      await page.keyboard.press("Escape");
    } else await expect(approve).toBeDisabled();
    await page.reload();
    await expect(approve).toBeVisible();
    expect(writes).toHaveLength(1);
  });
}

test("فشل إعادة التحقق أو تبدل الجلسة لا يسقط القائمة ولا يعيد التنفيذ", async ({ page }) => {
  const { writes, scanner } = await interrupted(page, true);
  let calls = 0;
  await page.route("**/api/dispatch/pick-status", (r) => {
    calls++;
    if (calls === 1) return r.fulfill({ json: { confirmed: ["unknown"] } });
    return r.fulfill({ status: 409, json: { code: "work_changed", message: "تغيّر العمل" } });
  });
  await page.getByRole("button", { name: "تحقّق مجدداً" }).click();
  await expect(page.getByText(/تعذّر التحقق من الإسناد/)).toBeVisible();
  await expect(page.getByRole("button", { name: "راجع غير المؤكد" })).toHaveCount(0);
  await page.getByRole("button", { name: "تحقّق من الإسناد" }).click();
  await expect(page.getByText(/تغيّرت جلسة العمل/)).toBeVisible();
  await expect(page.getByText(courierName)).toHaveCount(0);
  await expect(scanner).toHaveCount(0);
  expect(writes).toHaveLength(1);
  await page.reload();
  await expect(page.getByRole("heading", { name: "استعادة دفعة الإسناد" })).toBeVisible();
  expect(calls).toBe(2);
});
test("مراجعة الدفعة العالقة تخص يومها وحده ولا تستأنف التنفيذ عند الرجوع", async ({ page }) => {
  const { writes, checks, scanner } = await interrupted(page, true);
  await page.goto(url.replace(day, "2031-01-02"));
  await expect(scanner).toHaveCount(1);
  await expect(page.getByRole("button", { name: "أسندها إليه: 0" })).toBeDisabled();
  await page.goto(url);
  await expect(page.getByRole("heading", { name: "استعادة دفعة الإسناد" })).toBeVisible();
  expect(writes).toHaveLength(1);
  expect(checks).toHaveLength(1);
});

test("استعادة جميع الشحنات المرسلة تبقي المستبعدة من المعاينة في قائمة المسح", async ({ page }) => {
  const { writes, checks } = await interrupted(page, false, true);
  expect(writes[0]?.items).toEqual([expect.objectContaining({ number: numbers[0] })]);
  expect(checks[0]?.items).toEqual(writes[0]?.items);
  await expect(page.getByText("تأكّد إسناد كل الشحنات المرسلة")).toBeVisible();
  await page.getByRole("button", { name: "إنهاء الاستعادة" }).click();
  await page.reload();
  await page.getByRole("button", { name: "القائمة 1" }).click();
  const list = page.getByRole("dialog");
  await expect(list).toContainText(shipmentNumber(671));
  await expect(list).not.toContainText(shipmentNumber(670));
  expect(writes).toHaveLength(1);
});
