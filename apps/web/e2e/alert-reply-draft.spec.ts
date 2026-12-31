import { type Me, maskPhone, type TicketDetail } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
const note = "سيمر المندوب لاستلام الطرود بين الثالثة والرابعة اليوم.";

async function start(page: Page) {
  await page.clock.install();
  const { user }: Me = await (await page.request.get("/api/auth/me")).json();
  const ticket: TicketDetail = {
    id: 7101,
    topic: "pickup",
    priority: "normal",
    status: "open",
    channel: "phone",
    asker: "merchant",
    askerName: "متجر الربيع",
    merchantName: "متجر الربيع",
    branchName: "الكرادة",
    number: null,
    text: "متى يصل المندوب لاستلام طرود اليوم؟",
    ownerName: user.fullName,
    isMine: true,
    dueAt: new Date(Date.now() + 45 * 60_000).toISOString(),
    openedAt: new Date().toISOString(),
    closedAt: null,
    caseId: null,
    rating: null,
    about: null,
    openedByName: "علي حيدر",
    opensCase: false,
    payoutId: null,
    outcome: null,
    phone: maskPhone("07700007100"),
    shipment: null,
    events: [
      { id: 71, kind: "note", note: "وصل الطلب", actorName: "سالم", at: new Date().toISOString() },
    ],
    photos: [],
    steps: ["reply", "note"],
  };
  let polls = 0;
  let status = 200;
  const sent: number[] = [];
  await page.route("**/api/tickets/next", (r) => {
    polls++;
    return r.fulfill({
      json: {
        ticket: polls === 1 ? ticket : { ...ticket, id: 7102, askerName: "متجر جديد" },
        mine: 2,
        doneToday: 3,
      },
    });
  });
  await page.route("**/api/tickets/7101", (r) =>
    r.fulfill({
      status,
      json: status === 200 ? ticket : { code: "error", message: "تعذر التحديث" },
    }),
  );
  await page.route("**/api/tickets/*/reading", (r) => r.fulfill({ json: { reading: null } }));
  await page.route("**/api/tickets/7101/steps", (r) => {
    const body = r.request().postDataJSON();
    expect(body.expectedUserId).toBe(user.id);
    expect(body.note).toBe(note);
    sent.push(body.expectedEventId);
    if (sent.length === 1) {
      ticket.events.push({
        id: 72,
        kind: "note",
        note: "تأجّل الاستلام إلى الخامسة بطلب التاجر.",
        actorName: "علي حيدر",
        at: new Date().toISOString(),
      });
      return r.fulfill({
        status: 409,
        json: { code: "ticket_changed", message: "تغيّر سجل التذكرة." },
      });
    }
    return r.fulfill({ json: { ok: true } });
  });
  await page.goto("/support");
  await page.getByText("أفعال أخرى").first().click();
  await page.getByRole("button", { name: "رد مؤقت" }).click();
  const dialog = page.getByRole("dialog");
  const field = dialog.getByRole("textbox");
  await field.fill(note);
  async function poll(s = 200) {
    status = s;
    const response = page.waitForResponse("**/api/tickets/7101");
    await page.clock.fastForward(31000);
    await response;
  }
  return { ticket, dialog, field, sent, poll, calls: () => polls };
}
for (const width of [1440, 360])
  test(`مسودة مؤقتة بلا حل نهائي تنتظر مراجعة تحديث زميل ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const { dialog, field, poll, sent, calls } = await start(page);
    await poll();
    await expect(field).toHaveValue(note);
    expect(calls()).toBe(1);
    const save = dialog.getByRole("button", { name: "احفظ الرد" });
    await save.click();
    await expect(save).toBeDisabled();
    await expect(dialog).toContainText("تأجّل الاستلام");
    expect(sent).toEqual([71]);
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    if (process.env.PREVIEW78)
      await page.screenshot({
        path: `${process.env.PREVIEW78}/${width === 360 ? "phone" : "desktop"}78.png`,
      });
    await dialog.getByText("راجعت التحديث").click();
    await expect(field).toHaveValue(note);
    await field.fill(note);
    await save.click();
    await expect(dialog).toHaveCount(0);
    expect(sent).toEqual([71, 72]);
  });
test("يحفظ الكتابة أثناء عطل عابر ويمحوها عند انتقال التذكرة", async ({ page }) => {
  const { ticket, poll, field, sent } = await start(page);
  await poll(503);
  await expect(page.getByText(/مسودتك باقية/)).toBeVisible();
  await expect(field).toHaveCount(0);
  await poll();
  await expect(field).toHaveValue(note);
  ticket.isMine = false;
  await poll();
  await expect(field).toHaveCount(0);
  expect(sent).toEqual([]);
});
