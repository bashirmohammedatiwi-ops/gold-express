import type { CaseDetail, Me } from "@dahab/shared";
import { expect, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
const note =
  "أُغلق الطريق المؤدي إلى فرع الكرادة صباح اليوم. أبلغ المندوب عن كلفة إضافية لنقل الطرود عبر الطريق البديل.";
const value = 25000;
for (const width of [1440, 360]) {
  test(`إعادة البلاغ نفسه بعد فقدان تأكيد تسجيل القضية ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 960 });
    const { user }: Me = await (await page.request.get("/api/auth/me")).json();
    const openedAt = new Date().toISOString();
    const item: CaseDetail = {
      id: 8401,
      kind: "road_closed",
      stage: "open",
      level: 3,
      ownerName: "علي حسين",
      isMine: false,
      dueAt: new Date(Date.now() + 60 * 60_000).toISOString(),
      waitingFor: null,
      number: null,
      merchantName: null,
      closingId: null,
      transferId: null,
      boxCheckId: null,
      branchName: "الكرادة",
      heldByName: null,
      value,
      note,
      openedByName: user.fullName,
      openedAt,
      closedAt: null,
      outcome: null,
      decisionNote: null,
      decisions: [],
      shipment: null,
      events: [{ id: 841, at: openedAt, kind: "opened", actorName: user.fullName, note }],
      photos: [],
      packed: [],
      compensations: [],
      steps: [],
      canPropose: false,
      charge: null,
      chargeable: null,
      lateCash: null,
      goodsId: null,
    };
    const writes: unknown[] = [];
    await page.route("**/api/case-counts*", (r) =>
      r.fulfill({
        json: {
          views: { mine: 0, working: 0, waiting: 0, deciding: 0, closed: 0 },
          late: 0,
          repeated: [],
        },
      }),
    );
    await page.route("**/api/cases/8401", (r) => r.fulfill({ json: item }));
    await page.route(/\/api\/cases(?:\?.*)?$/, (r) => {
      const request = r.request();
      if (request.method() === "GET") return r.fulfill({ json: { items: [], nextCursor: null } });
      expect(request.method()).toBe("POST");
      writes.push(request.postDataJSON());
      if (writes.length === 1)
        return r.fulfill({
          status: 503,
          json: { code: "unavailable", message: "تعذّر تأكيد تسجيل البلاغ." },
        });
      return r.fulfill({ json: { id: item.id } });
    });
    await page.goto("/cases");
    await page.getByRole("button", { name: "بلّغ عن مشكلة" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("ما المشكلة؟").selectOption("road_closed");
    await dialog.getByLabel(/^القيمة/).fill(String(value));
    await dialog.getByLabel("ماذا حدث؟").fill(note);
    await dialog.getByRole("button", { name: "أرسل البلاغ", exact: true }).click();
    const retry = dialog.getByRole("button", { name: "أعد إرسال البلاغ نفسه" });
    await expect(retry).toBeEnabled();
    await expect(
      dialog.locator(
        "select:enabled, input:enabled:not([readonly]), textarea:enabled:not([readonly])",
      ),
    ).toHaveCount(0);
    await expect(
      dialog.getByRole("button", { name: "أرسل البلاغ", exact: true, disabled: false }),
    ).toHaveCount(0);
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({
      requestId: expect.stringMatching(
        /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i,
      ),
      expectedUserId: user.id,
      kind: item.kind,
      note,
      value,
      number: null,
      courierId: null,
      merchantId: null,
      branchId: null,
    });
    await retry.scrollIntoViewIfNeeded();
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    if (process.env.PREVIEW84)
      await page.screenshot({
        path: `${process.env.PREVIEW84}/${width === 360 ? "phone" : "desktop"}84.png`,
      });
    await retry.click();
    await expect(page).toHaveURL(/\/cases\/8401$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("إغلاق فرع أو طريق");
    await expect(page.getByText(note, { exact: true })).toBeVisible();
    expect(writes).toHaveLength(2);
    expect(writes[1]).toEqual(writes[0]);
  });
}

test("يستلم الفرع رقم البلاغ الخاص ولا يطلب تفاصيل ملف لا يحق له فتحه", async ({ page }) => {
  const reads: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (/^\/api\/cases\/\d+$/.test(path)) reads.push(path);
  });
  await page.goto("/cases");
  await page.getByRole("button", { name: "بلّغ عن مشكلة" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("ما المشكلة؟").selectOption("account_breach");
  await dialog.getByLabel("ماذا حدث؟").fill("تمرين محلي على إيصال بلاغ خاص دون كشف بيانات");
  const response = page.waitForResponse(
    (r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/api/cases",
  );
  await dialog.getByRole("button", { name: "أرسل البلاغ" }).click();
  const receipt = await response;
  expect(receipt.status()).toBe(201);
  const result = await receipt.json();
  expect(result.restricted).toBe(true);
  await expect(dialog.getByRole("heading", { name: "سُجّل البلاغ" })).toBeVisible();
  await expect(dialog).toContainText(String(result.id));
  await dialog.getByRole("button", { name: "تم", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/\/cases(\?.*)?$/);
  expect(reads).not.toContain(`/api/cases/${result.id}`);
});

test("خطأ الحقول المؤكد بعد الانقطاع يسمح بالتصحيح مع بقاء الوصف", async ({ page }) => {
  let attempts = 0;
  await page.route("**/api/cases", (r) => {
    if (r.request().method() !== "POST") return r.continue();
    attempts++;
    return attempts === 1
      ? r.fulfill({ status: 503, json: { code: "unavailable", message: "انقطع الرد" } })
      : r.fulfill({
          status: 422,
          json: { code: "invalid", message: "راجع البيانات", fields: { note: "أضف وقت الإغلاق" } },
        });
  });
  await page.goto("/cases");
  await page.getByRole("button", { name: "بلّغ عن مشكلة" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("ما المشكلة؟").selectOption("road_closed");
  const input = dialog.getByLabel("ماذا حدث؟");
  await input.fill(note);
  await dialog.getByRole("button", { name: "أرسل البلاغ", exact: true }).click();
  await dialog.getByRole("button", { name: "أعد إرسال البلاغ نفسه" }).click();
  await expect(input).toBeEditable();
  await expect(input).toHaveValue(note);
  await expect(dialog.getByText("أضف وقت الإغلاق")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "أرسل البلاغ", exact: true })).toBeEnabled();
  expect(attempts).toBe(2);
});
