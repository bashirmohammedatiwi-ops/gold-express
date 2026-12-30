import { type Me, maskPhone, type TicketDetail } from "@dahab/shared";
import { expect, type Page, type Route, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
const note = "سيمر المندوب لاستلام الطرود بين الثالثة والرابعة اليوم.";

async function start(page: Page) {
  await page.clock.install();
  const { user }: Me = await (await page.request.get("/api/auth/me")).json();
  const ticket: TicketDetail = {
    id: 7901,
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
      {
        id: 71,
        kind: "note",
        actorName: "سالم حسن",
        note: "استلمنا طلب المتجر.",
        at: new Date().toISOString(),
      },
    ],
    photos: [],
    steps: ["solve"],
  };
  const writes: unknown[] = [];
  const reads: string[] = [];
  const read = (route: Route, json: unknown) => {
    const request = route.request();
    expect(request.method()).toBe("GET");
    expect(request.headers()["x-expected-user-id"]).toBe(user.id);
    reads.push(new URL(request.url()).pathname);
    return route.fulfill({ json });
  };
  await page.route("**/api/modules", (route) =>
    route.fulfill({ json: [{ name: "assistant", isOn: true }] }),
  );
  await page.route("**/api/tickets/next", (route) =>
    read(route, {
      ticket: writes.length === 0 ? ticket : null,
      mine: writes.length === 0 ? 1 : 0,
      doneToday: 3 + writes.length,
    }),
  );
  await page.route("**/api/tickets/7901", (route) => read(route, ticket));
  await page.route("**/api/tickets/7901/reading", (route) => read(route, { reading: null }));
  await page.route("**/api/tickets/*/steps", (route) => {
    const req = route.request();
    writes.push({ path: new URL(req.url()).pathname, body: req.postDataJSON() });
    return route.fulfill({ json: { ok: true } });
  });
  await page.goto("/support");
  const reply = page.getByLabel(/^جوابك له/);
  const solve = page.getByRole("button", { name: "أجبته", exact: true });
  await expect.poll(() => reads).toContain("/api/tickets/7901/reading");
  await reply.fill(note);
  await expect(page.getByText(/مسودة على هذا الجهاز/)).toBeVisible();
  await expect(solve).toBeEnabled();
  const update = "طلب المتجر تأجيل الاستلام إلى الخامسة مساءً.";
  ticket.events.push({
    id: 72,
    kind: "note",
    note: update,
    actorName: "سارة محمود",
    at: new Date().toISOString(),
  });
  const refreshed = page.waitForResponse("**/api/tickets/7901");
  await page.clock.fastForward(31_000);
  await refreshed;
  const review = page.getByRole("button", { name: "راجعت التحديث" });
  await expect(review).toBeVisible();
  await expect(reply).toHaveValue(note);
  await expect(solve).toBeDisabled();
  await expect(page.getByText(update).first()).toBeVisible();
  expect(reads.filter((path) => path === "/api/tickets/next")).toHaveLength(1);
  expect(writes).toHaveLength(0);
  return { userId: user.id, review, reply, solve, writes };
}

for (const width of [1440, 360]) {
  test(`مراجعة التحديث قبل إرسال الجواب النهائي من الدور ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 960 });
    const { userId, review, reply, solve, writes } = await start(page);
    await review.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    if (process.env.PREVIEW79)
      await page.screenshot({
        path: `${process.env.PREVIEW79}/${width === 360 ? "phone" : "desktop"}79.png`,
      });
    await review.click();
    await expect(review).toHaveCount(0);
    await expect(reply).toHaveValue(note);
    await expect(solve).toBeEnabled();
    expect(writes).toHaveLength(0);
    const revised = "سيصل المندوب عند الخامسة مساءً كما طلبتم.";
    await reply.fill(revised);
    await solve.click();
    await expect(page.getByText(/لا تذكرة تنتظرك الآن/)).toBeVisible();
    expect(writes).toEqual([
      {
        path: "/api/tickets/7901/steps",
        body: {
          step: "solve",
          note: revised,
          expectedUserId: userId,
          expectedIsMine: true,
          expectedEventId: 72,
        },
      },
    ]);
  });
}
