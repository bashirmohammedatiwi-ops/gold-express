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
    events: [],
    photos: [],
    steps: ["solve"],
  };
  const other: TicketDetail = {
    ...ticket,
    id: 7102,
    topic: "approval",
    priority: "urgent",
    askerName: "مكتبة النخيل",
    merchantName: "مكتبة النخيل",
    text: "هل وصل طلب الموافقة؟",
    steps: ["note"],
  };
  let next = ticket;
  let calls = 0;
  const writes: unknown[] = [];
  await page.route("**/api/tickets/next", (route) => {
    calls++;
    return route.fulfill({ json: { ticket: next, mine: 2, doneToday: 3 } });
  });
  await page.route("**/api/tickets/7101", (route) => route.fulfill({ json: ticket }));
  await page.route("**/api/tickets/*/reading", (route) =>
    route.fulfill({ json: { reading: null } }),
  );
  await page.route("**/api/tickets/*/steps", (route) => {
    const request = route.request();
    writes.push({ path: new URL(request.url()).pathname, body: request.postDataJSON() });
    return route.fulfill({ json: { ok: true } });
  });
  await page.goto("/support");
  const reply = page.getByLabel(/^جوابك له/);
  const solve = page.getByRole("button", { name: "أجبته", exact: true });
  await reply.fill(note);
  await expect(page.getByText(/مسودة على هذا الجهاز/).first()).toBeVisible();
  const before = calls;
  next = other;
  const poll = async () => {
    const current = page.waitForResponse("**/api/tickets/7101");
    await page.clock.fastForward(31_000);
    await current;
  };
  await poll();
  await expect(reply).toHaveValue(note);
  await expect(solve).toBeEnabled();
  await expect(page.getByText(ticket.askerName, { exact: true }).first()).toBeVisible();
  await expect(page.getByText(other.askerName, { exact: true })).toHaveCount(0);
  expect(calls).toBe(before);
  expect(writes).toHaveLength(0);
  return { ticket, other, reply, solve, poll, writes, userId: user.id };
}

for (const width of [1440, 360]) {
  test(`مسودة الدعم تبقى على التذكرة الأصلية حتى الإرسال ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 980 });
    const { reply, solve, writes, other, userId } = await start(page);
    await reply.scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    if (process.env.PREVIEW71)
      await page.screenshot({
        path: `${process.env.PREVIEW71}/${width === 360 ? "phone" : "desktop"}71.png`,
      });
    await solve.click();
    await expect(page.getByText(other.askerName, { exact: true }).first()).toBeVisible();
    await expect(page.getByText(/مسودة على هذا الجهاز/)).toHaveCount(0);
    expect(writes).toEqual([
      {
        path: "/api/tickets/7101/steps",
        body: { step: "solve", note, expectedUserId: userId, expectedIsMine: true },
      },
    ]);
  });
}

test("نقل التذكرة إلى موظف آخر يسقط المسودة حتى لو بقيت خطوة الجواب متاحة", async ({ page }) => {
  const { ticket, poll, writes } = await start(page);
  ticket.isMine = false;
  ticket.ownerName = "سهى حسن";
  await poll();
  await expect(page.getByText(/مسودة على هذا الجهاز/)).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "أجبته", exact: true, disabled: false }),
  ).toHaveCount(0);
  await expect
    .poll(() =>
      page
        .locator("textarea")
        .evaluateAll((fields) =>
          fields.map((field) => (field instanceof HTMLTextAreaElement ? field.value : "")),
        ),
    )
    .not.toContain(note);
  expect(writes).toHaveLength(0);
});

test("ترك المسودة يمحوها ولو عاد الدور إلى التذكرة نفسها", async ({ page }) => {
  const { ticket, reply, writes } = await start(page);
  await page.route("**/api/tickets/next", (route) =>
    route.fulfill({ json: { ticket, mine: 1, doneToday: 3 } }),
  );
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "ترك المسودة" }).click();
  await expect(page.getByText(/مسودة على هذا الجهاز/)).toHaveCount(0);
  await expect(reply).toBeVisible();
  await expect(reply).not.toHaveValue(note);
  expect(writes).toHaveLength(0);
});

test("تعود المسودة عند نجاح التحقق بعد انقطاع مؤقت", async ({ page }) => {
  const { poll, reply, writes } = await start(page);
  await page.route(
    "**/api/tickets/7101",
    (route) =>
      route.fulfill({ status: 503, json: { code: "unavailable", message: "انقطاع مؤقت" } }),
    { times: 1 },
  );
  await poll();
  await expect(reply).toHaveCount(0);
  await page.getByRole("button", { name: "إعادة التحقق", exact: true }).click();
  await expect(reply).toHaveValue(note);
  expect(writes).toHaveLength(0);
});
