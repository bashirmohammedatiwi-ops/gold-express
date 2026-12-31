import type { CaseDetail, Me } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
const when = (minutes: number) => new Date(Date.now() + minutes * 60000).toISOString();
const path = "/cases/8301";
async function setup(page: Page) {
  await page.clock.install();
  const me: Me = await (await page.request.get("/api/auth/me")).json();
  const file: CaseDetail = {
    id: 8301,
    kind: "road_closed",
    stage: "investigating",
    level: 1,
    ownerName: "أحمد حسن",
    isMine: false,
    dueAt: when(-12),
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
      { id: 831, at: when(-120), kind: "opened", actorName: "زهراء كريم", note: null },
      {
        id: 832,
        at: when(-60),
        kind: "assigned",
        actorName: "أحمد حسن",
        note: "بانتظار جواب المندوب عن الطريق البديل.",
      },
    ],
    photos: [],
    packed: [],
    compensations: [],
    steps: ["assign", "note"],
    canPropose: false,
    charge: null,
    chargeable: null,
    lateCash: null,
    goodsId: null,
  };
  const first = {
    id: "94c83681-fc94-4d52-b026-93cfd458c8c2",
    name: "سالم علي",
    role: "مشرف التوزيع",
  };
  const next = {
    id: "40d9dc95-ad67-4d38-987e-3513a7b432cb",
    name: "رائد عباس",
    role: "مشرف التوزيع",
  };
  const initial = Array.from({ length: 31 }, (_, i) => ({
    id: `529d8184-2c4e-4906-bb58-${String(i + 1).padStart(12, "0")}`,
    name: `أحمد علي ${i + 1}`,
    role: "دعم ومتابعة",
  }));
  const query = "مشرف التوزيع";
  let available = first;
  const colleagues = /\/api\/cases\/8301\/colleagues(?:\?.*)?$/;
  const sent: unknown[] = [];
  const searches: string[] = [];
  await page.route(`**/api${path}`, (route) => route.fulfill({ json: file }));
  await page.route(colleagues, (route) => {
    const request = route.request();
    expect(request.method()).toBe("GET");
    expect(request.headers()["x-expected-user-id"]).toBe(me.user.id);
    const params = new URL(request.url()).searchParams;
    const q = params.get("q") ?? "";
    searches.push(q);
    return route.fulfill({ json: q === query ? [available] : q ? [] : initial });
  });
  await page.route(`**/api${path}/steps`, (route) => {
    sent.push(route.request().postDataJSON());
    file.ownerName = next.name;
    file.steps = ["note"];
    file.events.push({
      id: 834,
      at: when(1.1),
      kind: "assigned",
      actorName: me.user.fullName,
      note: null,
    });
    return route.fulfill({ json: { ok: true } });
  });
  await page.goto(path);
  await page.getByRole("button", { name: "حوّلها", exact: true }).click();
  const dialog = page.getByRole("dialog");
  const search = dialog.getByRole("searchbox", { name: "بحث بالاسم أو الدور" });
  const select = dialog.getByRole("combobox", { name: "إلى من؟", exact: true });
  const field = dialog.getByLabel("لماذا هو؟");
  const submit = dialog.getByRole("button", { name: "حوّلها", exact: true });
  const options = select.locator('option:not([value=""])');
  await expect(options).toHaveCount(30);
  const note = "يتابع مسارات التوزيع في الكرادة ويستطيع التحقق من الطريق البديل.";
  await field.fill(note);
  await expect(submit).toBeDisabled();
  await search.fill(`  ${query}  `);
  await expect(options).toHaveCount(1);
  await expect(options.first()).toContainText(first.name);
  await expect(select).toHaveValue("");
  await expect(submit).toBeDisabled();
  await select.selectOption(first.id);
  await expect(submit).toBeEnabled();
  expect(searches).toEqual(["", query]);

  // تبدّل الشخص المؤهل بينما بقي عدد الخيارات واحداً.
  available = next;
  const refresh = page.waitForResponse(colleagues);
  await page.clock.fastForward(31_000);
  const params = new URL((await refresh).url()).searchParams;
  expect(params.get("selectedId")).toBe(first.id);
  expect(params.get("q")).toBe(query);
  await expect(options.first()).toContainText(next.name);
  await expect(options).toHaveCount(1);
  await expect(select).toHaveValue("");
  await expect(submit).toBeDisabled();
  await expect(field).toHaveValue(note);
  await select.selectOption(next.id);
  await expect(submit).toBeEnabled();
  expect(sent).toHaveLength(0);
  return { searches, sent, dialog, submit, note, next, userId: me.user.id, file, select, field };
}
for (const width of [1440, 360]) {
  test(`تحويل القضية يتطلب اختياراً جديداً بعد تغيّر صلاحية الزميل ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 960 });
    const { searches, dialog, submit, note, next, userId, sent, file, select, field } =
      await setup(page);
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    if (process.env.PREVIEW83)
      await page.screenshot({
        path: `${process.env.PREVIEW83}/${width === 360 ? "phone" : "desktop"}83.png`,
      });
    file.events.push({
      id: 833,
      at: when(1),
      kind: "note",
      actorName: "سارة علي",
      note: "تأكّد المندوب من فتح الطريق البديل للمركبات الصغيرة.",
    });
    const changed = page.waitForResponse(`**/api${path}`);
    await page.clock.fastForward(31_000);
    await changed;
    const review = dialog.getByRole("button", { name: "راجعت التحديث", exact: true });
    await expect(review).toBeVisible();
    await expect(submit).toBeDisabled();
    await expect(select).toHaveValue(next.id);
    await expect(field).toHaveValue(note);
    await review.click();
    await expect(submit).toBeEnabled();
    await expect(select).toHaveValue(next.id);
    await expect(field).toHaveValue(note);
    expect(sent).toHaveLength(0);
    const beforeSubmit = searches.length;
    await submit.click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("region", { name: "حالة القضية ومسؤولها" })).toContainText(
      next.name,
    );
    expect(searches).toHaveLength(beforeSubmit);
    expect(sent).toEqual([
      {
        step: "assign",
        ownerId: next.id,
        note,
        expectedUserId: userId,
        expectedIsMine: false,
        expectedEventId: 833,
      },
    ]);
  });
}
