import type { CaseDetail, Me } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { caseMoneyQueries } from "../src/features/cases/case-money-queries.ts";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
const when = (minutes: number) => new Date(Date.now() + minutes * 60000).toISOString();
const path = "/cases/8601";
async function setup(page: Page, closed = false) {
  await page.clock.install();
  const me: Me = await (await page.request.get("/api/auth/me")).json();
  const file: CaseDetail = {
    id: 8601,
    kind: "road_closed",
    stage: "investigating",
    level: 1,
    ownerName: me.user.fullName,
    isMine: true,
    dueAt: when(26),
    waitingFor: null,
    number: null,
    merchantName: null,
    closingId: null,
    transferId: null,
    boxCheckId: null,
    branchName: "الكرادة",
    heldByName: "سارة علي",
    value: 0,
    note: "الطريق المؤدي إلى منطقة التسليم مغلق. نحتاج تأكيد المسار البديل مع المندوب قبل إعادة التوزيع.",
    openedByName: "زهراء كريم",
    openedAt: when(-120),
    closedAt: null,
    outcome: null,
    decisionNote: null,
    decisions: [],
    shipment: null,
    events: [
      { id: 861, at: when(-120), kind: "opened", actorName: "زهراء كريم", note: null },
      {
        id: 862,
        at: when(-60),
        kind: "assigned",
        actorName: me.user.fullName,
        note: "بانتظار جواب المندوب عن الطريق البديل.",
      },
    ],
    photos: [],
    packed: [],
    compensations: [],
    steps: ["close", "note"],
    canPropose: false,
    charge: null,
    chargeable: null,
    lateCash: null,
    goodsId: null,
  };
  function close(note: string, outcome: CaseDetail["outcome"]) {
    file.stage = "closed";
    file.closedAt = when(1);
    file.outcome = outcome;
    file.decisionNote = note;
    file.steps = ["reopen"];
    file.events.push({
      id: 864,
      at: file.closedAt,
      kind: "closed",
      actorName: me.user.fullName,
      note,
    });
  }
  if (closed) close("عاد المندوب إلى المسار المعتاد.", "solved");
  const sent: unknown[] = [];
  await page.route(`**/api${path}`, (route) => {
    expect(route.request().headers()["x-expected-user-id"]).toBe(me.user.id);
    return route.fulfill({ json: file });
  });
  await page.route(`**/api${path}/steps`, (route) => {
    const body = route.request().postDataJSON();
    sent.push(body);
    if (body.step === "close") close(body.note, body.outcome);
    else if (body.step === "reopen") {
      file.stage = "investigating";
      file.closedAt = null;
      file.outcome = null;
      file.decisionNote = null;
      file.steps = ["close", "note"];
      file.events.push({
        id: 865,
        at: when(2),
        kind: "reopen",
        actorName: me.user.fullName,
        note: body.note,
      });
    }
    return route.fulfill({ json: { ok: true } });
  });
  await page.goto(path);
  const poll = async () => {
    const updated = page.waitForResponse(`**/api${path}`);
    await page.clock.fastForward(31_000);
    await updated;
  };
  return { file, dialog: page.getByRole("dialog"), sent, poll, userId: me.user.id };
}

for (const width of [1440, 360]) {
  test(`إغلاق القضية يحتفظ بالنتيجة والمسودة عند وصول ملاحظة جديدة ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 960 });
    const { file, dialog, sent, poll, userId } = await setup(page);
    await page.getByRole("button", { name: "أغلقها" }).click();
    const outcome = dialog.getByLabel("كيف انتهت؟");
    const field = dialog.getByLabel("ماذا فعلنا؟");
    const save = dialog.getByRole("button", { name: "أغلقها", exact: true });
    const note = "تأكدنا من عبور المندوب الطريق البديل واستئناف التوزيع.";
    await outcome.selectOption({ label: "حُلّت" });
    await field.fill(note);
    await expect(save).toBeEnabled();
    const update = "فتح الطريق البديل للمركبات الصغيرة فقط.";
    file.events.push({ id: 863, at: when(0), kind: "note", actorName: "سارة علي", note: update });
    await poll();
    const review = dialog.getByRole("button", { name: "راجعت التحديث", exact: true });
    await expect(review).toBeVisible();
    await expect(dialog).toContainText(update);
    await expect(save).toBeDisabled();
    await expect(outcome).toHaveValue("solved");
    await expect(field).toHaveValue(note);
    await review.scrollIntoViewIfNeeded();
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    if (process.env.PREVIEW86)
      await page.screenshot({
        path: `${process.env.PREVIEW86}/${width === 360 ? "phone" : "desktop"}86.png`,
      });
    await review.click();
    await expect(save).toBeEnabled();
    await expect(outcome).toHaveValue("solved");
    await expect(field).toHaveValue(note);
    expect(sent).toHaveLength(0);
    await save.click();
    await expect(dialog).toHaveCount(0);
    const reopen = page.getByRole("button", { name: "افتحها من جديد" });
    await expect(reopen).toBeVisible();
    const actor = { expectedUserId: userId, expectedIsMine: true };
    const close = { step: "close", outcome: "solved", note, ...actor, expectedEventId: 863 };
    expect(sent).toEqual([close]);
    await reopen.click();
    await expect(dialog.getByText("سبب الإغلاق السابق")).toBeVisible();
    await expect(dialog).toContainText(note);
    await expect(dialog).toContainText("تنتهي مهلة");
    const reason = "أُغلق الطريق البديل مجدداً بعد مرور المركبة الأولى.";
    await dialog.getByLabel("ما الجديد؟").fill(reason);
    await dialog.getByRole("button", { name: "احفظ", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("button", { name: "أغلقها" })).toBeVisible();
    expect(sent).toEqual([close, { step: "reopen", note: reason, ...actor, expectedEventId: 864 }]);
  });
}

test("انتهاء مهلة إعادة الفتح يسقط النافذة دون إرسال", async ({ page }) => {
  const { file, dialog, poll, sent } = await setup(page, true);
  const reopen = page.getByRole("button", { name: "افتحها من جديد" });
  await reopen.click();
  await dialog.getByLabel("ما الجديد؟").fill("عاد إغلاق الطريق أمام المركبات الثقيلة.");
  file.steps = [];
  await poll();
  await expect(dialog).toHaveCount(0);
  await expect(reopen).toHaveCount(0);
  await expect(page.getByText(/^حُلّت/)).toBeVisible();
  expect(sent).toHaveLength(0);
});

test("تتحدث السلفة لكل قضية شحنة ولا تتحدث قوائم الفريق", () => {
  for (const action of ["close", "report", "reopen"] as const) {
    const select = caseMoneyQueries("duplicate_order", true, action);
    expect(select?.({ queryKey: ["merchant", 1, "advance"] })).toBe(true);
    expect(select?.({ queryKey: ["merchant", 1, "team"] })).toBe(false);
    expect(select?.({ queryKey: ["payable", 1] })).toBe(false);
    expect(
      caseMoneyQueries(
        "merchant_fraud",
        false,
        action,
      )?.({ queryKey: ["merchant", 1, "early-pay"] }),
    ).toBe(true);
    expect(caseMoneyQueries("road_closed", false, action)).toBeUndefined();
    const holds = caseMoneyQueries("denied_delivery", true, action);
    expect(holds?.({ queryKey: ["merchant", 1, "balance"] })).toBe(action !== "reopen");
    expect(holds?.({ queryKey: ["merchants/1/dues", {}] })).toBe(action !== "reopen");
  }
});
