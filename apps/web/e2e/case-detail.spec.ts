import type { CaseDetail, Me } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
const when = (minutes: number) => new Date(Date.now() + minutes * 60000).toISOString();
const path = "/cases/7401";
async function setup(page: Page, reader = false) {
  await page.clock.install();
  const me: Me = await (await page.request.get("/api/auth/me")).json();
  if (reader) me.user.permissions = ["dashboard.use", "shipments.read"];
  const file: CaseDetail = {
    id: 7401,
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
    value: null,
    note: "الطريق المؤدي إلى منطقة التسليم مغلق. نحتاج تأكيد المسار البديل مع المندوب قبل إعادة التوزيع.",
    openedByName: "زهراء كريم",
    openedAt: when(-120),
    closedAt: null,
    outcome: null,
    decisionNote: null,
    decisions: [],
    shipment: null,
    events: [
      { id: 741, at: when(-120), kind: "opened", actorName: "زهراء كريم", note: null },
      {
        id: 742,
        at: when(-60),
        kind: "assigned",
        actorName: "أحمد حسن",
        note: "بانتظار جواب المندوب عن الطريق البديل.",
      },
    ],
    photos: [],
    packed: [],
    compensations: [],
    steps: ["take", "note"],
    canPropose: false,
    charge: null,
    chargeable: null,
    lateCash: null,
    goodsId: null,
  };
  const reads: string[] = [];
  page.on("request", (r) => reads.push(new URL(r.url()).pathname));
  await page.route("**/api/auth/me", (r) => r.fulfill({ json: me }));
  await page.route(`**/api${path}`, (r) => {
    expect(r.request().headers()["x-expected-user-id"]).toBe(me.user.id);
    return r.fulfill({ json: file });
  });
  await page.goto(path);
  await expect(page.getByText(file.note)).toBeVisible();
  const note = page.getByRole("button", { name: "ملاحظة", exact: true });
  const take = page.getByRole("button", { name: "أنا أعمل عليها", exact: true });
  const poll = async () => {
    const response = page.waitForResponse(`**/api${path}`);
    await page.clock.fastForward(31000);
    await response;
  };
  return { me, file, reads, take, note, poll };
}
for (const width of [1440, 360])
  test(`ملخص القضية والتحقق من آخر حدث عند الاستلام ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 920 });
    const { file, me, take, reads } = await setup(page);
    const summary = page.getByRole("region", { name: "حالة القضية ومسؤولها" });
    await expect(summary).toContainText("تأخرت");
    await expect(summary.locator("time")).toHaveAttribute("datetime", file.dueAt ?? "");
    await expect(take).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
    ).toBeTruthy();
    if (process.env.PREVIEW74)
      await page.screenshot({
        path: `${process.env.PREVIEW74}/${width === 360 ? "phone" : "desktop"}74.png`,
      });
    let body: unknown;
    await page.route(`**/api${path}/steps`, (r) => {
      body = r.request().postDataJSON();
      file.steps = ["note"];
      file.isMine = true;
      return r.fulfill({ json: { ok: true } });
    });
    await take.click();
    await expect(summary).toContainText("عندك");
    expect(body).toEqual({
      step: "take",
      expectedUserId: me.user.id,
      expectedIsMine: false,
      expectedEventId: 742,
    });
    expect(reads).not.toContain("/api/courier-reports");
  });
test("قراءة الشحنات وحدها لا تعطي إجراءات القضية", async ({ page }) => {
  const { note, take } = await setup(page, true);
  await expect(note).toHaveCount(0);
  await expect(take).toHaveCount(0);
});
test("تغيير الإسناد يغلق نافذة الملاحظة القديمة", async ({ page }) => {
  const { note, file, poll } = await setup(page);
  await note.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  file.ownerName = "بشير علي";
  file.events.push({ id: 743, at: when(0), kind: "assigned", actorName: "بشير علي", note: null });
  await poll();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("عند بشير علي")).toBeVisible();
});
test("رفض تحديث القضية يزيل الملخص والتنزيل والحوار", async ({ page }) => {
  const { note, file, poll } = await setup(page);
  await note.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.route(`**/api${path}`, (r) =>
    r.fulfill({ status: 403, json: { code: "forbidden", message: "تغيّر النطاق" } }),
  );
  await poll();
  await expect(page.getByText(file.note)).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "تنزيل Excel أو PDF" })).toHaveCount(0);
});
