import { expect, type Page, test } from "@playwright/test";
import { createShipment, MANAGER, openSection } from "./helpers.ts";

test.use({ storageState: MANAGER.session });

async function start(page: Page) {
  const number = await createShipment(page);
  await openSection(page, "العمليات");
  await page.getByRole("button", { name: /أدخل ما وصل من التجار/ }).click();
  await expect(page.getByLabel("الماسح")).toBeFocused();
  return number;
}

test("لا يمكن إنهاء جلسة من نافذة ثانية ومسحة معلقة في ذاكرة الأولى", async ({ page, context }) => {
  const number = await start(page);
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith("scans:")) throw new DOMException("full", "QuotaExceededError");
      write.call(this, key, value);
    };
  });
  const path = "**/api/scan-sessions/*/scans";
  await page.route(path, (r) => r.abort("internetdisconnected"));
  await page.keyboard.type(number);
  await page.keyboard.press("Enter");
  await expect(page.getByText("تعذّر حفظ المسحات على هذا الجهاز")).toBeVisible();
  const other = await context.newPage();
  try {
    await other.goto(page.url());
    await expect(
      other
        .getByRole("button", { name: "إنهاء" })
        .or(other.getByRole("main").getByRole("alert"))
        .first(),
    ).toBeVisible();
    await expect(other.getByRole("button", { name: "إنهاء", disabled: false })).toHaveCount(0);
    await expect(other.getByLabel("الماسح")).toHaveCount(0);
    await expect(other.getByRole("main").getByRole("alert")).toContainText("نافذة أخرى");
  } finally {
    await other.close();
  }
  await page.unroute(path);
  await expect(page.getByRole("status")).toContainText(number, { timeout: 15000 });
  await page.getByRole("button", { name: "إنهاء" }).click();
  await expect(page).toHaveURL(/\/store$/);
});

test("تستعيد النافذة الثانية المسحة المحفوظة بعد إغلاق الأولى فقط وبنفس معرّف الطلب", async ({
  page,
  context,
}) => {
  const number = await start(page);
  const other = await context.newPage();
  await other.setViewportSize({ width: 360, height: 780 });
  const path = "**/api/scan-sessions/*/scans";
  const sent: { requestId: string; expectedUserId: string; code: string }[] = [];
  await page.route(path, (r) => {
    sent.push(r.request().postDataJSON());
    return r.abort("internetdisconnected");
  });
  await page.keyboard.type(number);
  await page.keyboard.press("Enter");
  await expect(page.getByText(/محفوظة في هذا الجهاز/)).toBeVisible();
  const received: unknown[] = [];
  await other.route(path, (r) => {
    received.push(r.request().postDataJSON());
    return r.continue();
  });
  await other.goto(page.url());
  await expect(other.getByRole("main").getByRole("alert")).toContainText("نافذة أخرى");
  expect(received).toEqual([]);
  expect(
    await other.evaluate(() => document.documentElement.scrollWidth - innerWidth),
  ).toBeLessThanOrEqual(0);
  if (process.env.PREVIEW109)
    await other.screenshot({ path: `${process.env.PREVIEW109}/scanner-mobile.png` });
  await page.close();
  await other.getByRole("button", { name: "أعد فتح الجلسة" }).click();
  await expect(other.getByRole("status")).toContainText(number);
  expect(sent[0]).toMatchObject({
    code: number,
    requestId: expect.any(String),
    expectedUserId: expect.any(String),
  });
  expect(received).toEqual([sent[0]]);
  await other.getByRole("button", { name: "إنهاء" }).click();
  await expect(other).toHaveURL(/\/store$/);
});
