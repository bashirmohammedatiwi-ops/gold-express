import type { Phones, Shipment, ShipmentList } from "@dahab/shared";
import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import { MANAGER, shot } from "./helpers.ts";

test.use({ storageState: MANAGER.session });

const NAJAF = { latitude: 32.0102, longitude: 44.3301, accuracy: 14 };

/** شحنة من بيانات التجربة، ورابط صفحتها، وآخر هاتف صاحبها */
async function pick(page: Page, status: string, suits: (shipment: Shipment) => boolean) {
  const list = await page.request.get(`/api/shipments?status=${status}`);
  const { items }: ShipmentList = await list.json();
  for (const { number } of items) {
    const shipment: Shipment = await (await page.request.get(`/api/shipments/${number}`)).json();
    if (!suits(shipment)) continue;
    const revealed = await page.request.post(`/api/shipments/${number}/phones`, {
      headers: { origin: new URL(page.url()).origin },
    });
    const { phone }: Phones = await revealed.json();
    return { number, link: `/t/${shipment.trackingToken}`, digits: phone.slice(-4) };
  }
  throw new Error(`no ${status} shipment suits`);
}
const isWide = () => document.documentElement.scrollWidth > document.documentElement.clientWidth;

/** هاتف الزبون: بلا دخول */
const phoneIn = (over: object = {}) => ({
  ...{ viewport: { width: 390, height: 844 }, storageState: { cookies: [], origins: [] } },
  ...{ geolocation: NAJAF, permissions: ["geolocation"], ...over },
});

test("في الطريق: يرى موعده ومبلغه، ويرسل موقعه، ويغيّر يومه", async ({ page, browser }) => {
  await page.goto("/shipments");
  // شحنة في أول خروج لها، لا شحنة سجّل المندوب تعذّر تسليمها أو أجّلها.
  const mine = await pick(
    page,
    "out_for_delivery",
    (s) =>
      (s.codAmount ?? 0) > 0 &&
      !s.postponedTo &&
      !s.failureReason &&
      s.attempts === 1 &&
      s.direction === "forward",
  );
  const context = await browser.newContext(phoneIn());
  const phone = await context.newPage();
  await phone.goto(mine.link);
  await expect(phone.getByRole("heading", { name: "يصلك اليوم" })).toBeVisible();
  await expect(phone.getByText("جهّز نقداً")).toBeVisible();
  await shot(phone, "track");
  await variants(context, phone);

  await phone.getByRole("button", { name: "أرسل موقعي للمندوب" }).click();
  await expect(phone.getByText("وصل موقعك للمندوب")).toBeVisible();
  await phone.getByRole("button", { name: /لا يناسبني|غيّر الموعد/ }).click();
  await expect(phone.getByRole("heading", { name: "أي يوم يناسبك؟" })).toBeVisible();
  await shot(phone, "track-days");
  await phone
    .getByRole("button", { name: /^\S+ \d+ / })
    .first()
    .click();
  await expect(phone.getByRole("heading", { name: "يصلك اليوم" })).toBeHidden();
  await expect(phone.getByRole("heading", { name: /^يصلك/ })).toBeVisible();
  await expect(phone.getByRole("button", { name: "غيّر الموعد" })).toBeVisible();
  await shot(phone, "track-moved");
  await context.close();
});

/** الليل، وأصغر هاتف، والخط الكبير: لا يخرج شيء من عرض الشاشة */
async function variants(context: BrowserContext, phone: Page) {
  await phone.setViewportSize({ width: 320, height: 640 });
  expect(await phone.evaluate(isWide)).toBe(false);
  await shot(phone, "track-small", true);
  await phone.evaluate(() => document.documentElement.style.setProperty("font-size", "24px"));
  expect(await phone.evaluate(isWide)).toBe(false);
  await shot(phone, "track-big", true);
  await phone.setViewportSize({ width: 390, height: 844 });
  await phone.emulateMedia({ colorScheme: "dark" });
  await phone.reload();
  await expect(phone.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(phone.getByRole("heading", { name: "يصلك اليوم" })).toBeVisible();
  await shot(phone, "track-night");
  await phone.emulateMedia({ colorScheme: "light" });
  await phone.reload();
  await expect(phone.getByRole("heading", { name: "يصلك اليوم" })).toBeVisible();
  expect(context.pages()).toHaveLength(1);
}

test("بعد التسليم: يبلّغ ويتابع بلاغه، ثم تتوقف الأرقام الخاطئة ويفتحها الدعم", async ({
  page,
  browser,
}) => {
  await page.goto("/shipments");
  const mine = await pick(page, "delivered", ({ codAmount }) => (codAmount ?? 0) > 0);
  const context = await browser.newContext(phoneIn());
  const phone = await context.newPage();
  await phone.goto(mine.link);
  await expect(phone.getByRole("heading", { name: "وصلك طلبك" })).toBeVisible();
  await shot(phone, "track-done", true);

  await phone.getByRole("button", { name: "لم أستلمها" }).click();
  await expect(phone.getByRole("radio", { name: /لم أستلمها/ })).toBeChecked();
  await phone.getByLabel("اكتب ما حدث، اختياري").fill("كنت في البيت ولم يأتِ أحد");
  await phone.getByLabel("آخر 4 أرقام من هاتفك").fill(mine.digits);
  await shot(phone, "track-report", true);
  await phone.getByRole("button", { name: "أرسل: لم أستلمها" }).click();
  await expect(phone.getByRole("heading", { name: "وصل بلاغك" })).toBeVisible();
  await shot(phone, "track-sent", true);
  await phone.getByLabel("اكتب لنا").fill("واتصلوا بي بعد الخامسة");
  await phone.getByRole("button", { name: "أرسل", exact: true }).click();
  await expect(phone.getByRole("listitem").filter({ hasText: "بعد الخامسة" })).toBeVisible();
  await phone.getByRole("button", { name: "ارجع إلى شحنتك" }).click();
  await expect(phone.getByRole("button", { name: /لم أستلمها.*نتحقق/ })).toBeVisible();

  await phone.getByRole("button", { name: "نزّل إيصال التسليم" }).click();
  const digits = phone.getByLabel("آخر 4 أرقام من هاتفك");
  const get = phone.getByRole("button", { name: "نزّل الإيصال" });
  await digits.fill(mine.digits);
  await shot(phone, "track-receipt");
  const file = phone.waitForEvent("download");
  await get.click();
  expect((await file).suggestedFilename()).toMatch(/\.pdf$/);

  await digits.fill(mine.digits === "0000" ? "1111" : "0000");
  for (const left of ["بقيت 4", "بقيت 3", "محاولتان", "واحدة"]) {
    await get.click();
    await expect(phone.getByText(left)).toBeVisible();
  }
  await get.click();
  await expect(phone.getByRole("heading", { name: "توقف الإيصال على هذا الرابط" })).toBeVisible();
  await shot(phone, "track-stopped");

  await page.goto(`/shipments/${mine.number}`);
  await page.getByRole("button", { name: "تأكدت منه، افتحهما" }).scrollIntoViewIfNeeded();
  await shot(page, "shipment-link-stopped", true);
  await page.getByRole("button", { name: "تأكدت منه، افتحهما" }).click();
  await expect(page.getByRole("button", { name: "تأكدت منه، افتحهما" })).toBeHidden();
  await phone.reload();
  await digits.fill(mine.digits);
  await expect(get).toBeEnabled();
  await context.close();
});

test("رابط ناقص يقول ماذا يفعل", async ({ browser }) => {
  const context = await browser.newContext(phoneIn());
  const phone = await context.newPage();
  await phone.goto("/t/notarealtoken000");
  await expect(phone.getByRole("heading", { name: "لم نجد هذا الطلب" })).toBeVisible();
  await shot(phone, "track-unknown");
  await context.close();
});
