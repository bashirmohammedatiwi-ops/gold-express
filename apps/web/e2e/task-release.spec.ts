import type { FollowUpTask, Me, NextFollowUp } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
async function setup(page: Page, withRead = false) {
  await page.clock.install();
  const me: Me = await (await page.request.get("/api/auth/me")).json();
  me.user.permissions = [
    "dashboard.use",
    "shipments.follow_up",
    ...(withRead ? ["shipments.read" as const] : []),
  ];
  await page.route("**/api/auth/me", (r) => r.fulfill({ json: me }));
  const now = new Date().toISOString();
  const first: FollowUpTask = {
    id: 721,
    number: "2600000721",
    kind: "high_value",
    branchName: "فرع النجف",
    merchantName: "متجر التجربة",
    recipientName: "سالم حسن",
    areaName: "حي السلام",
    address: "قرب المدرسة",
    party: "customer",
    phones: ["07705550121"],
    unanswered: 0,
    nextAt: now,
    openedAt: now,
    heldUntil: new Date(Date.now() + 15_000).toISOString(),
    note: null,
    status: "out_for_delivery",
    courierName: null,
    attempts: 0,
    failureReason: null,
    reasonText: null,
    failedAt: null,
    codAmount: 500_000,
    calls: [],
    dateFrom: now.slice(0, 10),
    dateUntil: null,
    canConfirmReturn: false,
  };

  const state: NextFollowUp = {
    task: { ...first, kind: "courier_waiting" },
    waiting: 3,
    later: 0,
    nextAt: null,
    doneToday: 5,
  };
  let reads = 0;
  const extra: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes(`/api/shipments/${first.number}/`)) extra.push(r.url());
  });
  await page.route("**/api/follow-ups/mine", (r) => {
    reads++;
    expect(r.request().headers()["x-expected-user-id"]).toBe(me.user.id);
    return r.fulfill({ json: state });
  });
  await page.goto("/follow-ups/task");
  const phone = page.getByRole("link", { name: /^اتصل/ }).first();
  await expect(phone).toHaveAttribute("href", `tel:${first.phones[0]}`);
  return { phone, state, me, first, reads: () => reads, extra };
}
for (const width of [1440, 360]) {
  test(`تنتهي المكالمة المحجوزة ويُحجب الهاتف بعرض ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 940 });
    const { first, phone, extra, reads } = await setup(page);
    const timer = page.getByRole("timer", { name: "الوقت المتبقي للحجز" });
    await expect(timer).toBeVisible();
    await expect(page.getByText(/null/)).toHaveCount(0);
    await expect(page.locator(`a[href="/shipments/${first.number}"]`)).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    if (process.env.PREVIEW72)
      await page.screenshot({
        path: `${process.env.PREVIEW72}/${width === 360 ? "phone" : "desktop"}72.png`,
      });
    const refreshed = page.waitForResponse("**/api/follow-ups/mine");
    await page.clock.fastForward(16_000);
    await refreshed;
    await expect(phone).toHaveCount(0);
    await expect(page.getByText("انتهت مهلة الحجز.")).toBeVisible();
    await expect(page.getByRole("button", { name: "أعدها إلى القائمة" })).toHaveCount(0);
    expect(reads()).toBe(2);
    expect(extra).toEqual([]);
  });
}
test("إرجاع الحجز يحدّث الدور في رد واحد", async ({ page }) => {
  const { first, phone, reads, state, me } = await setup(page);
  let sent: unknown;
  await page.route("**/api/follow-ups/release", (r) => {
    sent = r.request().postDataJSON();
    return r.fulfill({ json: { ok: true, state: { ...state, task: null } } });
  });
  await page.getByRole("button", { name: "أعدها إلى القائمة" }).click();
  await expect(page.getByRole("button", { name: "خذ المهمة التالية" })).toBeVisible();
  await expect(phone).toHaveCount(0);
  expect(sent).toEqual({
    expectedTaskId: first.id,
    expectedHeldUntil: first.heldUntil,
    expectedUserId: me.user.id,
    includeState: true,
  });
  expect(reads()).toBe(1);
});
test("عند رفض التحرير لا يبقى الهاتف أو زر الاتصال", async ({ page }) => {
  const { phone } = await setup(page);
  await page.route("**/api/follow-ups/release", (r) =>
    r.fulfill({ status: 409, json: { code: "task_changed", message: "تغيّر الحجز" } }),
  );
  await page.getByRole("button", { name: "أعدها إلى القائمة" }).click();
  await expect(page.getByRole("button", { name: "تحديث المهمة" })).toBeVisible();
  await expect(phone).toHaveCount(0);
});

test("لا يمكن سحب مهمة أثناء انتظار تأكيد الإرجاع", async ({ page }) => {
  const { state, reads } = await setup(page);
  let done!: () => void;
  const wait = new Promise<void>((resolve) => {
    done = resolve;
  });
  await page.route("**/api/follow-ups/release", async (route) => {
    state.task = null;
    await wait;
    return route.fulfill({ json: { ok: true, state } });
  });
  const sent = page.waitForRequest("**/api/follow-ups/release");
  await page.getByRole("button", { name: "أعدها إلى القائمة" }).click();
  await sent;
  await expect(page.getByRole("button", { name: "أعدها إلى القائمة" })).toBeDisabled();
  await page.clock.fastForward(31_000);
  const take = page.getByRole("button", { name: "خذ المهمة التالية" });
  await expect(take).toHaveCount(0);
  expect(reads()).toBe(1);
  done();
  await expect(take).toBeVisible();
});
