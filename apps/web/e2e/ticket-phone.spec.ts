import { type Me, maskPhone, type TicketDetail } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
const phone = "07700007000";
const path = "/tickets/7070";

async function ticketPage(page: Page, audit = false) {
  const ticket: TicketDetail = {
    id: 7070,
    topic: "pickup",
    priority: "normal",
    status: "open",
    channel: "phone",
    asker: "merchant",
    askerName: "متجر الربيع",
    merchantName: "متجر الربيع",
    branchName: "الكرادة",
    number: null,
    text: "هل يمكن تأكيد موعد استلام الطلبات من المتجر اليوم؟",
    ownerName: "فاطمة حسن",
    isMine: false,
    dueAt: new Date(Date.now() + 35 * 60_000).toISOString(),
    openedAt: new Date().toISOString(),
    closedAt: null,
    caseId: null,
    rating: null,
    about: null,
    openedByName: "علي حيدر",
    opensCase: false,
    payoutId: null,
    outcome: null,
    phone: maskPhone(phone),
    shipment: null,
    events: [],
    photos: [],
    steps: ["note"],
  };
  const me: Me = await (await page.request.get("/api/auth/me")).json();
  if (audit) me.user.permissions = ["dashboard.use", "audit.read"];
  await page.route("**/api/auth/me", (r) => r.fulfill({ json: me }));
  await page.route(`**/api${path}`, (r) => r.fulfill({ json: ticket }));
  await page.route(`**/api${path}/reading`, (r) => r.fulfill({ json: { reading: null } }));
  await page.goto(path);
  await expect(page.getByText(/تأكيد موعد استلام الطلبات/).first()).toBeVisible();
  const reveal = page.getByRole("button", { name: /أظهر رقمه/ });
  const call = page.getByRole("link", { name: /اتصل/ });
  return { reveal, call, userId: me.user.id, ticket };
}

for (const width of [1440, 360]) {
  test(`رقم التذكرة مخفي ويختفي يدوياً وبانتهاء الدقيقة ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.clock.install();
    const requests: unknown[] = [];
    await page.route(`**/api${path}/phone`, (route) => {
      requests.push(route.request().postDataJSON());
      return route.fulfill({ json: { phone } });
    });
    const { reveal, call, userId } = await ticketPage(page);
    await expect(reveal).toContainText(maskPhone(phone));
    await expect(call).toHaveCount(0);
    expect(requests).toHaveLength(0);
    await reveal.scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    if (process.env.PREVIEW70)
      await page.screenshot({
        path: `${process.env.PREVIEW70}/${width === 360 ? "phone" : "desktop"}70.png`,
      });
    await reveal.click();
    await expect(call).toHaveAttribute("href", `tel:${phone}`);
    expect(requests).toEqual([{ expectedUserId: userId, expectedIsMine: false }]);
    await page.getByRole("button", { name: "إخفاء الرقم" }).click();
    await expect(call).toHaveCount(0);
    await reveal.click();
    await expect(call).toBeVisible();
    await page.clock.fastForward(61_000);
    await expect(reveal).toBeVisible();
    await expect(call).toHaveCount(0);
    expect(requests).toHaveLength(2);
  });
}

test("الضغط المزدوج ومغادرة الصفحة أثناء الطلب لا يكشفان الرقم لاحقاً", async ({ page }) => {
  let resume = () => {};
  const held = new Promise<void>((resolve) => {
    resume = resolve;
  });
  let requests = 0;
  await page.route(`**/api${path}/phone`, async (route) => {
    requests++;
    if (requests === 1) await held;
    await route.fulfill({ json: { phone } });
  });
  const { reveal, call } = await ticketPage(page);
  await reveal.evaluate((el: HTMLButtonElement) => {
    el.click();
    el.click();
  });
  await expect.poll(() => requests).toBe(1);
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  resume();
  await expect(reveal).toBeEnabled();
  await expect(call).toHaveCount(0);
  await reveal.click();
  await expect(call).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(call).toHaveCount(0);
  expect(requests).toBe(2);
});

test("قراءة التدقيق وحدها لا تسمح بإظهار الهاتف حتى لو بقيت خطوات", async ({ page }) => {
  const extra: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes(`/api${path}/`)) extra.push(r.url());
  });
  const { reveal, call } = await ticketPage(page, true);
  await expect(page.getByRole("button", { name: "ملاحظة داخلية" })).toHaveCount(0);
  expect(extra).toEqual([]);
  await expect(reveal).toHaveCount(0);
  await expect(call).toHaveCount(0);
});

test("اختفاء الهاتف عند انتقال التذكرة ولو تشابه الاسمان", async ({ page }) => {
  await page.clock.install();
  await page.route(`**/api${path}/phone`, (route) => route.fulfill({ json: { phone } }));
  const { reveal, call, ticket } = await ticketPage(page);
  await reveal.click();
  await expect(call).toBeVisible();
  ticket.events.push({
    id: 7001,
    at: new Date().toISOString(),
    actorName: "سارة",
    kind: "assigned",
    note: null,
  });
  const updated = page.waitForResponse(`**/api${path}`);
  await page.clock.fastForward(31_000);
  await updated;
  await expect(reveal).toBeVisible();
  await expect(call).toHaveCount(0);
});

test("رفض تحديث التذكرة يزيل النص والهاتف فوراً", async ({ page }) => {
  await page.clock.install();
  await page.route(`**/api${path}/phone`, (route) => route.fulfill({ json: { phone } }));
  const { reveal, call, ticket } = await ticketPage(page);
  await reveal.click();
  await expect(call).toBeVisible();
  await page.route(`**/api${path}`, (route) =>
    route.fulfill({ status: 403, json: { error: "forbidden" } }),
  );
  const updated = page.waitForResponse(`**/api${path}`);
  await page.clock.fastForward(31_000);
  expect((await updated).status()).toBe(403);
  await expect(call).toHaveCount(0);
  await expect(page.getByText(ticket.text)).toHaveCount(0);
  await expect(reveal).toHaveCount(0);
});
