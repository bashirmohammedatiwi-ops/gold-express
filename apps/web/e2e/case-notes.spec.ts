import type { CaseDetail, Me } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
const when = (minutes: number) => new Date(Date.now() + minutes * 60000).toISOString();
const path = "/cases/8501";
async function setup(page: Page) {
  await page.clock.install();
  const me: Me = await (await page.request.get("/api/auth/me")).json();
  const file: CaseDetail = {
    id: 8501,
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
      { id: 851, at: when(-120), kind: "opened", actorName: "زهراء كريم", note: null },
      {
        id: 852,
        at: when(-60),
        kind: "assigned",
        actorName: me.user.fullName,
        note: "بانتظار جواب المندوب عن الطريق البديل.",
      },
    ],
    photos: [],
    packed: [],
    compensations: [],
    steps: ["wait", "note"],
    canPropose: false,
    charge: null,
    chargeable: null,
    lateCash: null,
    goodsId: null,
  };
  const sent: unknown[] = [];
  await page.route(`**/api${path}`, (route) => {
    expect(route.request().headers()["x-expected-user-id"]).toBe(me.user.id);
    return route.fulfill({ json: file });
  });
  await page.route(`**/api${path}/steps`, (route) => {
    const body = route.request().postDataJSON();
    sent.push(body);
    file.stage = "waiting";
    file.waitingFor = body.waitingFor;
    file.steps = ["resume", "note"];
    file.events.push({
      id: 854,
      at: when(1),
      kind: "wait",
      actorName: me.user.fullName,
      note: body.note,
    });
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
  test(`انتظار المندوب يحتفظ بالاختيار والمسودة عند وصول ملاحظة جديدة ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 960 });
    const { file, dialog, sent, poll, userId } = await setup(page);
    await page.getByRole("button", { name: "ننتظر غيرنا" }).click();
    const who = dialog.getByLabel("من ننتظر؟");
    const field = dialog.getByLabel("ماذا ننتظر منه؟");
    const save = dialog.getByRole("button", { name: "ننتظره", exact: true });
    const note = "تأكيد إمكانية مرور سيارة التوصيل على الطريق البديل قبل عودة التوزيع.";
    await who.selectOption({ label: "المندوب" });
    await field.fill(note);
    await expect(save).toBeEnabled();
    const update = "فتح الطريق البديل للمركبات الصغيرة فقط.";
    file.events.push({ id: 853, at: when(0), kind: "note", actorName: "سارة علي", note: update });
    await poll();
    const review = dialog.getByRole("button", { name: "راجعت التحديث", exact: true });
    await expect(review).toBeVisible();
    await expect(dialog).toContainText(update);
    await expect(save).toBeDisabled();
    await expect(who).toHaveValue("courier");
    await expect(field).toHaveValue(note);
    await review.scrollIntoViewIfNeeded();
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    if (process.env.PREVIEW85)
      await page.screenshot({
        path: `${process.env.PREVIEW85}/${width === 360 ? "phone" : "desktop"}85.png`,
      });
    await review.click();
    await expect(save).toBeEnabled();
    await expect(who).toHaveValue("courier");
    await expect(field).toHaveValue(note);
    expect(sent).toHaveLength(0);
    await save.click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("region", { name: "حالة القضية ومسؤولها" })).toContainText(
      "ننتظر المندوب",
    );
    expect(sent).toEqual([
      {
        step: "wait",
        waitingFor: "courier",
        note,
        expectedUserId: userId,
        expectedIsMine: true,
        expectedEventId: 853,
      },
    ]);
  });
}

test("تسقط نافذة الملاحظة عند سحب الخطوة وحدها دون تغيير المسؤول", async ({ page }) => {
  const { file, dialog, poll, sent } = await setup(page);
  const add = page.getByRole("button", { name: "ملاحظة", exact: true });
  await add.click();
  await dialog.getByRole("textbox").fill("تواصلنا مع المشرف للتأكد من فتح الطريق.");
  file.steps = ["wait"];
  await poll();
  await expect(dialog).toHaveCount(0);
  await expect(add).toHaveCount(0);
  await expect(page.getByRole("button", { name: "ننتظر غيرنا" })).toBeVisible();
  expect(sent).toHaveLength(0);
});

for (const status of [503, 429])
  test(`فشل القراءة المؤقت ${status} يخفي المسودة حتى التحقق ثم يعرض ما تغيّر`, async ({ page }) => {
    const { file, dialog, poll, sent } = await setup(page);
    await page.getByRole("button", { name: "ننتظر غيرنا" }).click();
    const note = "عند عودة الاتصال راجع وقت وصول المندوب.";
    await dialog.getByLabel("من ننتظر؟").selectOption("courier");
    await dialog.getByLabel("ماذا ننتظر منه؟").fill(note);
    let down = true;
    await page.route(`**/api${path}`, (route) =>
      down
        ? route.fulfill({ status, json: { code: "temporary", message: "الملف غير متاح مؤقتاً" } })
        : route.fallback(),
    );
    await poll();
    await expect(dialog).toHaveCount(0);
    const retry = page.getByRole("button", { name: "حاول مرة ثانية" });
    await expect(retry).toBeVisible();
    file.events.push({
      id: 853,
      kind: "note",
      actorName: "أحمد",
      at: when(0),
      note: "اتصل المندوب",
    });
    down = false;
    await retry.click();
    await expect(dialog.getByLabel("ماذا ننتظر منه؟")).toHaveValue(note);
    await expect(dialog.getByLabel("من ننتظر؟")).toHaveValue("courier");
    await expect(dialog.getByRole("button", { name: "ننتظره", exact: true })).toBeDisabled();
    await expect(dialog).toContainText("اتصل المندوب");
    expect(sent).toHaveLength(0);
  });

test("ضياع تأكيد حفظ الملاحظة يعيد التحقق وينبّه لتطابق النص دون تكرار تلقائي", async ({ page }) => {
  const { file, dialog } = await setup(page);
  let calls = 0;
  await page.route(`**/api${path}/steps`, (r) => {
    calls++;
    file.events.push({
      id: 853,
      kind: "note",
      actorName: file.ownerName,
      at: when(0),
      note: r.request().postDataJSON().note,
    });
    return r.fulfill({ status: 503, json: { code: "temporary", message: "تعذّر التأكيد" } });
  });
  await page.getByRole("button", { name: "ملاحظة", exact: true }).click();
  await dialog.getByRole("textbox").fill("أبلغ المندوب المشرف بموعد المرور.");
  const save = dialog.getByRole("button", { name: "احفظ", exact: true });
  await save.click();
  await expect(dialog).toContainText("النص نفسه موجود");
  await expect(save).toBeDisabled();
  expect(calls).toBe(1);
});
