import type { CourierAppDay } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import {
  createShipment,
  MANAGER,
  openSection,
  phoneOf,
  shot,
  WAITING_COURIER_PHONE,
} from "./helpers.ts";

test.use({ storageState: MANAGER.session });

/** جهاز المسح يكتب الرقم بسرعة ثم Enter، كأنه لوحة مفاتيح */
async function scan(page: Page, code: string): Promise<void> {
  await page.keyboard.type(code);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toContainText(code);
}

/** أرقام ما لم يُمسح بعد في العمل المفتوح */
async function waitingNumbers(page: Page): Promise<string[]> {
  await page.getByRole("button", { name: /^الباقي/ }).click();
  const numbers = page.getByRole("dialog").locator("bdi");
  await expect(numbers.first()).toBeVisible();
  const found = await numbers.allTextContents();
  await page.keyboard.press("Escape");
  // قد يبقى التركيز على زر «الباقي» إلى أن تُغلق نافذته، فيعيد Enter فتحها.
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByLabel("الماسح")).toBeFocused();
  return found;
}

test("التاجر يجلب شحنته، فيُدخلها المخزن بالمسح، والرقم الغريب يُرفض", async ({ page }) => {
  const number = await createShipment(page);
  await openSection(page, "العمليات");
  await page.getByRole("button", { name: /أدخل ما وصل من التجار/ }).click();
  await expect(page.getByText("امسح أول شحنة")).toBeVisible();

  await scan(page, "999999");
  await expect(page.getByRole("status")).toContainText("ليست من شحنات هذا النظام");
  await shot(page, "scan-refused");
  await scan(page, number);
  await shot(page, "scan-accepted");
  // إعادة المسح لا تزيد العدد
  const counter = page.locator("footer .figure");
  await expect(counter).toHaveText(/^1/);
  await page.keyboard.type(number);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toContainText("مُسحت");
  await expect(counter).toHaveText(/^1/);

  await page.getByRole("button", { name: "إنهاء" }).click();
  await expect(page).toHaveURL(/\/store$/);
  await page.goto(`/shipments/${number}`);
  await expect(page.getByText("في المخزن").first()).toBeVisible();
});

test("المتصفح البطيء لا يحوّل المسحة إلى كتابة باليد، والكتابة تحتاج سبباً", async ({ page }) => {
  const number = await createShipment(page);
  await openSection(page, "العمليات");
  await page.getByRole("button", { name: /أدخل ما وصل من التجار/ }).click();
  const scanner = page.getByLabel("الماسح");
  await expect(scanner).toBeFocused();

  await page.keyboard.type(number, { delay: 60 });
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("رقم الشحنة أو الكيس")).toHaveValue(number);
  await expect(dialog.getByLabel("لماذا لم يُمسح؟")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(scanner).toBeFocused();

  // ضغطات الماسح تفصلها ٥ مللي ثانية، لكن الجهاز يعالج كل ضغطة بعد ٦٠
  await page.evaluate(() => {
    let time = 1000;
    window.addEventListener(
      "keydown",
      (event) => {
        time += 5;
        Object.defineProperty(event, "timeStamp", { value: time });
      },
      { capture: true },
    );
  });
  await page.keyboard.type(number, { delay: 60 });
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toContainText(number);
  await expect(page.locator("footer .figure")).toHaveText(/^1/);
  await page.getByRole("button", { name: "إنهاء" }).click();
  await expect(page).toHaveURL(/\/store$/);
});

test("انقطع الاتصال وأُغلقت الصفحة: المسحة محفوظة في الجهاز وتُرسل عند الرجوع", async ({ page }) => {
  const number = await createShipment(page);
  await openSection(page, "العمليات");
  await page.getByRole("button", { name: /أدخل ما وصل من التجار/ }).click();
  await expect(page.getByText("امسح أول شحنة")).toBeVisible();
  const counter = page.locator("footer .figure");
  const before = Number.parseInt((await counter.textContent()) ?? "", 10);

  const sending = "**/api/scan-sessions/*/scans";
  await page.route(sending, (route) => route.abort());
  await page.keyboard.type(number);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert").filter({ hasText: "انقطع الاتصال" })).toContainText("1");
  await shot(page, "scan-offline");
  await page.unroute(sending);
  await page.reload();
  await expect(page.getByRole("status")).toContainText(number);
  await expect(counter).toHaveText(new RegExp(`^${before + 1}`));
});

test("رحلة جديدة تُحمّل بالمسح ثم تنطلق", async ({ page }) => {
  await page.goto("/store");
  await page
    .getByRole("button", { name: /^حمّل إلى فرع .*لم تُفتح لها رحلة/ })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  // ما تحمله حافلة أو شركة نقل يُسأل فيه عمن يسلّمها لها
  await dialog.getByLabel(/السائق|من يسلّمها/).selectOption({ index: 1 });
  await dialog.getByLabel("متى تصل؟").fill("2030-01-01T10:00");
  await shot(page, "trip-new");
  await dialog.getByRole("button", { name: "افتحها وابدأ التحميل" }).click();

  // المسح يبدأ فوراً، والعودة منه إلى الرحلة
  await expect(page).toHaveURL(/\/scan\/\d+/);
  const [first = ""] = await waitingNumbers(page);
  await scan(page, first);
  await page.getByRole("button", { name: "إنهاء" }).click();
  await expect(page).toHaveURL(/\/trips\/\d+$/);
  await expect(page.locator("tbody")).toContainText(first);
  await page.getByRole("button", { name: "انطلقت، ومعها 1" }).click();
  await expect(page.getByText("وصلت من شحنة واحدة")).toBeVisible();
  await expect(page.getByRole("button", { name: /التحميل/ })).toHaveCount(0);
  await shot(page, "trip");
});

test("المشرف يوزع بضغطة، ثم يغيّر المندوب", async ({ page }) => {
  await page.goto("/");
  await openSection(page, "الأسطول");
  await shot(page, "dispatch", true);
  await page.getByRole("button", { name: "وزّعها حسب المناطق" }).click();
  await expect(page.getByRole("button", { name: /^غيّر توزيع/ }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "وزّعها حسب المناطق" })).toHaveCount(0);

  await page
    .getByRole("button", { name: /^غيّر توزيع/ })
    .first()
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await shot(page, "dispatch-move");
});

test("مندوب وصل حد نقده: يراه المشرف قبل أن يعطيه", async ({ page }) => {
  // الوصول إلى الحد يحتاج مئة تسليم، فيُكتب في جواب السيرفر نفسه
  await page.route("**/api/dispatch?*", async (route) => {
    const board = await (await route.fetch()).json();
    const [area] = board.areas;
    const [courier] = area.candidates;
    courier.cashFull = true;
    area.unplanned = Math.max(1, area.unplanned);
    area.count += 2;
    area.planned = [{ ...courier, count: 2, overCash: true }];
    board.unplanned = Math.max(1, board.unplanned);
    await route.fulfill({ json: board });
  });
  await page.goto("/dispatch");
  await expect(page.getByText("وصل حد نقده").first()).toBeVisible();
  await expect(page.getByText("فوق حد نقده").first()).toBeVisible();
  await shot(page, "dispatch-cash-limit");
});

test("تسليم وصل من هاتف المندوب ولم تقبله الشحنة، يحسمه المشرف بما عرفه", async ({
  page,
  playwright,
  baseURL,
}) => {
  const phone = await phoneOf(playwright, String(baseURL), WAITING_COURIER_PHONE);
  const { courierId, stops, at }: CourierAppDay = await (
    await phone.get("/api/courier-app/day")
  ).json();
  // المشرف لا يتلقى نتيجة لشحنة لم يحملها المندوب. نختار زيارة فعلية ومبلغاً غير مطابق.
  const stop = stops.find(
    ({ state, codAmount }) => (state === "to_visit" || state === "offered") && codAmount > 1000,
  );
  if (!stop) throw new Error("لم توجد شحنة تنتظر زيارة المندوب");
  const { number } = stop;
  const now = new Date().toISOString();
  const result = {
    requestId: crypto.randomUUID(),
    number,
    result: "deliver",
    collected: stop.codAmount - 1000,
  };
  const sent = await phone.post("/api/courier-app/results", {
    data: { sentAt: now, results: [{ ...result, at: now, knownAt: at }] },
  });
  expect(await sent.json()).toMatchObject([{ outcome: "supervisor" }]);

  await page.goto(`/couriers/${courierId}`);
  const waiting = page.locator("section").filter({ hasText: "وصلت من هاتفه ولم تُقبل" });
  await expect(waiting).toContainText(number);
  await shot(page, "courier-unplaced", true);
  await waiting.getByRole("button", { name: "عرفت ما حدث" }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("أخطأ في إدخال المبلغ");
  await page.getByRole("button", { name: "احسمها" }).click();
  await expect(waiting).toHaveCount(0);
});

test("يوم المندوب ينتهي بعد مسح ما يبقى معه", async ({ page }) => {
  await page.goto("/");
  await openSection(page, "رجوع المندوبين");
  await page.getByRole("button", { name: /ميثم رزاق الحسناوي/ }).click();
  await expect(page.getByText("ما معه الآن")).toBeVisible();
  await page.getByRole("button", { name: "وافق أمامي" }).click();
  await shot(page, "courier-day", true);

  const unreached = page.getByRole("button", { name: "لم يصل إليها" });
  await expect(unreached).toHaveCount(2);
  for (let left = 2; left > 0; left--) {
    await unreached.first().click();
    await page.getByRole("dialog").getByRole("button", { name: "لم يصل إليها" }).click();
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(unreached).toHaveCount(left - 1);
  }
  await page.getByRole("button", { name: /^امسح ما يبقى معه/ }).click();
  for (const number of await waitingNumbers(page)) await scan(page, number);
  await expect(page.getByRole("status")).toContainText("اكتملت");
  await page.getByRole("button", { name: "إنهاء" }).click();
  await page.getByRole("button", { name: /^أؤكد: \d+ أمامي$/ }).click();
  await expect(page.getByText(/^انتهى يوم/)).toBeVisible();
  await shot(page, "courier-closed");
});

test("كل شاشة تُنزَّل Excel وPDF كما هي", async ({ page }) => {
  await page.goto("/trips");
  for (const [label, extension] of [
    ["Excel", "xlsx"],
    ["PDF", "pdf"],
  ] as const) {
    await page.getByRole("button", { name: "تنزيل Excel أو PDF" }).click();
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: new RegExp(`^${label}`) }).click();
    expect((await download).suggestedFilename()).toMatch(new RegExp(`\\.${extension}$`));
    await expect(page.getByRole("dialog")).toBeHidden();
  }
});
