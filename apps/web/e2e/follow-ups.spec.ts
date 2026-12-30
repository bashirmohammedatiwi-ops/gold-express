import type { CourierRow, CourierStop } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import {
  createShipment,
  enterPassword,
  MANAGER,
  openSection,
  phoneOf,
  SUPPORT_PHONE,
  shot,
  WAITING_COURIER_PHONE,
  whatHappened,
} from "./helpers.ts";

// المدير يفتح ما بقي في القائمة بعد أن أعادها الموظف
test.describe.configure({ mode: "serial" });

const say = (page: Page, answer: string) => page.getByRole("button", { name: answer }).click();
/** معه شحنات مشاهد التجربة في كل ساعة */
const CARRIER = "جعفر ستار الزيدي";

/** أدخلها المخزن وخرجت مع مندوب، بلا شاشات المسح */
async function sendOut(page: Page, number: string, courierName: string): Promise<void> {
  const headers = { origin: new URL(page.url()).origin };
  const read = async (path: string) => (await page.request.get(`/api${path}`)).json();
  const { user } = await read("/auth/me");
  const couriers: CourierRow[] = await read(`/couriers?branchId=${user.branchId}`);
  const courierId = couriers.find((row) => row.courierName === courierName)?.courierId;
  for (const step of [{ operation: "warehouse_in" }, { operation: "go_out", courierId }]) {
    const data = { requestId: crypto.randomUUID(), ...step };
    const sent = await page.request.post(`/api/shipments/${number}/operations`, { headers, data });
    expect(sent.ok(), await sent.text()).toBe(true);
  }
}
async function callNow(page: Page) {
  const call = page.getByRole("link", { name: /^اتصل/ }).first();
  await expect(call).toHaveAttribute("href", /^tel:/);
  // أبقِ النقرة داخل الاختبار حتى لا يسحب تطبيق الهاتف التركيز من الأزرار التالية
  await call.evaluate((link) =>
    link.addEventListener("click", (event) => event.preventDefault(), { once: true }),
  );
  await call.click();
}

test("المتابعة: المندوب الواقف أولاً، وكل نتيجة تفتح المهمة التالية", async ({ page }) => {
  await enterPassword(page, SUPPORT_PHONE);
  await expect(page).toHaveURL(/follow-ups\/task$/);
  await shot(page, "follow-start");
  await say(page, "خذ المهمة التالية");
  const title = page.getByRole("heading", { level: 1 });
  await expect(title).toHaveText("المندوب ينتظر عند الزبون");
  await expect(page.getByText("ماذا قال؟")).toHaveCount(0);

  await callNow(page);
  await shot(page, "follow-called");
  await say(page, "ثبّت موعداً");
  // الأسماء تتغير مع ساعة الجهاز، فنختار من الأيام التي أتاحها الخادم لهذه الشحنة
  const dates = page.getByRole("group", { name: "أي يوم؟" });
  await dates.getByRole("button").last().click();
  await expect(page.getByRole("status")).toContainText("حُفظ: ثبّت موعداً");
  await expect(title).not.toHaveText("المندوب ينتظر عند الزبون");

  // السعر غير المتفق عليه يقرره التاجر، والمهمة تبقى مع الموظف نفسه
  await callNow(page);
  await say(page, "رفض");
  await shot(page, "follow-refused");
  await say(page, "السبب منا أو من التاجر");
  await expect(page.getByText("القرار للتاجر")).toBeVisible();
  await callNow(page);
  await say(page, "يريدها راجعة");
  await shot(page, "follow-return");
  await say(page, "أكّد أنها راجعة إلى التاجر");
  await expect(page.getByText("القرار للتاجر")).toHaveCount(0);

  await expect(page.getByText("الشحنة والاتصالات السابقة")).toBeVisible();
  await shot(page, "follow-details", true);
  // عميل محدّث مع خادم أقدم يؤكّد الإرجاع دون إعادة حالة القائمة.
  await page.route(
    "**/api/follow-ups/release",
    async (route) => {
      const response = await route.fetch();
      expect(response.ok()).toBeTruthy();
      await route.fulfill({ response, json: { ok: true } });
    },
    { times: 1 },
  );
  const mine = "**/api/follow-ups/mine";
  await page.route(mine, (route) => route.abort("connectionreset"));
  await say(page, "أعدها إلى القائمة");
  await expect(page.getByRole("button", { name: "أعد تحديث القائمة" })).toBeVisible();
  await expect(page.getByRole("link", { name: /^اتصل/ })).toHaveCount(0);
  await page.unroute(mine);
  await say(page, "أعد تحديث القائمة");
  await expect(page.getByRole("button", { name: "خذ المهمة التالية" })).toBeVisible();
});

test.describe("المدير", () => {
  test.use({ storageState: MANAGER.session });

  test("يرى ما ينتظر ومن يعمل، ويطلب اتصالاً من صفحة الشحنة", async ({ page }) => {
    await page.goto("/");
    await openSection(page, "المتابعة والقضايا");
    await page.getByRole("link", { name: "مهام المتابعة" }).click();
    await expect(page.getByRole("heading", { name: "الموظفون اليوم" })).toBeVisible();
    await shot(page, "follow-board", true);

    const number = await createShipment(page);
    await sendOut(page, number, CARRIER);
    await page.reload();
    await whatHappened(page, "اطلب اتصالاً عاجلاً");
    await page.getByLabel("ماذا يحتاج المندوب؟").fill("الباب مقفل ولا يرد");
    await page.getByRole("button", { name: "اطلب الاتصال" }).click();
    await whatHappened(page, "سجّل اتصالاً");
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("ماذا قال؟").selectOption({ label: "أوضح العنوان" });
    await dialog.getByLabel("العنوان كما قاله").fill("خلف المدرسة");
    await dialog.getByRole("button", { name: "احفظ" }).click();
    await expect(page.getByText("اتصال بالزبون: أوضح العنوان")).toBeVisible();
  });
});

test.describe("المشرف", () => {
  test.use({ storageState: MANAGER.session });

  test("مندوب تعطلت مركبته: يرى مكانه ويرد عليه", async ({ page }) => {
    await page.goto("/couriers");
    const waiting = page.locator("section").filter({ hasText: "ينتظرون ردك الآن" });
    await expect(waiting).toContainText("المركبة تعطلت");
    await expect(waiting.getByRole("link", { name: "موقعه على الخريطة" })).toBeVisible();
    await shot(page, "courier-reports", true);
    const file = waiting.getByRole("link", { name: /^القضية/ });
    const path = await file.getAttribute("href");
    await waiting.getByRole("button", { name: "اكتب الرد" }).click();
    await page.getByRole("dialog").getByRole("textbox").fill("يأتيك حسين خلال نصف ساعة");
    await shot(page, "courier-report-answer");
    await page.getByRole("button", { name: "أرسل الرد" }).click();
    await expect(waiting).toHaveCount(0);
    await page.goto(String(path));
    const told = page.locator("section").filter({ hasText: "بلاغ المندوب من هاتفه" });
    await expect(told).toContainText("يأتيك حسين خلال نصف ساعة");
    await shot(page, "case-courier-report", true);
  });
});

test("الزبون لم يصله الرمز: رمز بديل في المكالمة، يكتبه المندوب في هاتفه", async ({
  page,
  playwright,
  baseURL,
}) => {
  const phone = await phoneOf(playwright, String(baseURL), WAITING_COURIER_PHONE);
  const { courierId, offer, stops } = await (await phone.get("/api/courier-app/day")).json();
  const count = offer.fresh + offer.kept;
  await phone.post(`/api/couriers/${courierId}/day/accept`, {
    data: { count, amount: offer.amount },
  });
  const { number, codAmount }: CourierStop = stops.find(
    (stop: CourierStop) => stop.proof.need === "code",
  );
  const code = `/api/courier-app/stops/${number}/code`;
  await phone.post(code, { data: { to: "customer" } });
  expect((await phone.post(`${code}/help`)).status()).toBe(200);

  await enterPassword(page, SUPPORT_PHONE);
  await say(page, "خذ المهمة التالية");
  const proof = page.locator("section").filter({ hasText: "إثبات التسليم" });
  await expect(proof).toContainText("لا تُسلَّم بلا رمز");
  await shot(page, "follow-code", true);
  await say(page, "تأكدت منه، أصدر رمزاً بديلاً");
  const substitute = proof.getByText(/^\d{4}$/);
  await expect(substitute).toBeVisible();
  await shot(page, "follow-code-issued", true);
  const typed = await phone.post(`${code}/check`, {
    data: { code: await substitute.textContent() },
  });
  expect(await typed.json()).toEqual({ need: "code", code: "substitute" });
  await page.goto(`/shipments/${number}`);
  await expect(proof).toContainText("أصدره");

  const at = new Date().toISOString();
  const result = {
    ...{ requestId: crypto.randomUUID(), number, result: "deliver", collected: codAmount },
    ...{ at, knownAt: at, photos: [crypto.randomUUID()], lat: 32.0167, lng: 44.3412 },
  };
  const data = { sentAt: at, results: [result] };
  expect(await (await phone.post("/api/courier-app/results", { data })).json()).toMatchObject([
    { outcome: "saved" },
  ]);
  await page.reload();
  await expect(proof).toContainText("أول مرة نعرف مكان هذا الزبون");
  await expect(proof.getByRole("link", { name: "مكان التسليم على الخريطة" })).toBeVisible();
  await shot(page, "shipment-proof", true);
});
