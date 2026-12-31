import { MOST_BULK, shipmentNumber } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { createShipment, fitsPhone, MANAGER, storeShipment } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
const first = shipmentNumber(10701);
const second = shipmentNumber(10702);
const outside = shipmentNumber(10703);
const unavailable = shipmentNumber(10704);
const lookup = /\/api\/shipments\/selection(\?|$)/;
const toArabic = (s: string, base: number) =>
  s.replace(/[0-9]/g, (d) => String.fromCharCode(base + Number(d)));
const link = "/shipments?columns=merchant&status=at_warehouse";
async function list(page: Page) {
  await page.route(/\/api\/shipments(\?|$)/, (route) => {
    const more = new URL(route.request().url()).searchParams.has("cursor");
    const rows = more ? [shipmentNumber(10705)] : [first, second];
    return route.fulfill({
      json: {
        items: rows.map((number) => ({
          number,
          merchantName: "متجر النخيل",
          recipientName: "طلب تجريبي",
          status: "at_warehouse",
          direction: "forward",
        })),
        nextCursor: more ? null : 2,
      },
    });
  });
  await page.route(/\/api\/shipments\/totals(\?|$)/, (r) =>
    r.fulfill({ json: { count: 6, isMore: false, amount: null, hidden: 0 } }),
  );
  await page.goto(link);
  await page.getByRole("button", { name: "حدد", exact: true }).click();
  await page.getByRole("checkbox", { name: `تحديد ${first}` }).check();
  await page.getByRole("button", { name: "الصق أرقام الشحنات" }).click();
  return page.getByRole("dialog", { name: "تحديد بالأرقام" });
}

for (const width of [1440, 360]) {
  test(`مراجعة الأرقام من جميع الصفحات دون تغيير التحديد قبل التأكيد · ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: width === 360 ? 800 : 960 });
    const { user } = await (await page.request.get("/api/auth/me")).json();
    const calls: unknown[] = [];
    const actions: string[] = [];
    page.on("request", (r) => {
      if (r.url().includes("/api/shipments/bulk")) actions.push(r.url());
    });
    await page.route(lookup, (r) => {
      calls.push({
        method: r.request().method(),
        filter: new URL(r.request().url()).search,
        body: r.request().postDataJSON(),
      });
      return r.fulfill({ json: { numbers: [second, outside] } });
    });
    const dialog = await list(page);
    const field = dialog.getByLabel("أرقام الشحنات");
    await field.fill(
      [
        first,
        `${toArabic(second, 0x660)}، ${second}`,
        toArabic(outside, 0x6f0),
        unavailable,
        "1234",
      ].join("\n"),
    );
    await expect(dialog.getByText("تكرارات متجاهلة (1)")).toBeVisible();
    await expect(dialog.getByText("غير صالحة (1)")).toBeVisible();
    await expect(dialog.getByText("محددة مسبقاً (1)")).toBeVisible();
    expect(calls).toHaveLength(0);
    await field.press("Control+Enter");
    const add = dialog.getByRole("button", { name: "أضف إلى التحديد (2)" });
    await expect(add).toBeEnabled();
    await expect(dialog.getByText("غير متاحة ضمن النتائج (1)")).toBeVisible();
    await expect(dialog.getByText(/منها خارج المعروض: 1/)).toBeVisible();
    expect(calls).toEqual([
      {
        method: "POST",
        filter: "?status=at_warehouse",
        body: { numbers: [second, outside, unavailable], expectedUserId: user.id },
      },
    ]);
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    if (process.env.PREVIEW107) {
      await page.evaluate(() => document.fonts.ready.then(() => true));
      await page.screenshot({
        path: `${process.env.PREVIEW107}/bulk${width === 360 ? "-mobile" : ""}.png`,
      });
    }
    await add.click();
    await expect(page.getByRole("checkbox", { name: `تحديد ${first}` })).toBeChecked();
    await expect(page.getByRole("checkbox", { name: `تحديد ${second}` })).toBeChecked();
    const labels = page.getByRole("link", { name: "الملصقات", exact: true });
    await expect(labels).toHaveAttribute(
      "href",
      new RegExp(`numbers=${first},${second},${outside}&`),
    );
    await expect(page.getByText(/المعروض 2/)).toBeVisible();
    await page.getByText(/^محددة خارج المعروض/).click();
    await page.getByRole("button", { name: `أزل ${outside} من التحديد` }).click();
    await expect(labels).toHaveAttribute("href", new RegExp(`numbers=${first},${second}&`));
    expect(actions).toEqual([]);
  });
}

test("يمنع تجاوز الحد ولا يطبّق فحصاً قديماً بعد تحرير الأرقام", async ({ page }) => {
  const many = Array.from({ length: MOST_BULK + 1 }, (_, i) => shipmentNumber(10800 + i));
  let calls = 0;
  await page.route(lookup, (r) => {
    calls++;
    return r.fulfill({ json: { numbers: r.request().postDataJSON().numbers } });
  });
  const dialog = await list(page);
  const field = dialog.getByLabel("أرقام الشحنات");
  await field.fill(many.join(";"));
  const check = dialog.getByRole("button", { name: "افحص الأرقام" });
  await expect(check).toBeDisabled();
  expect(calls).toBe(0);
  await field.fill(many.slice(1).join("\t"));
  await check.click();
  await expect(dialog.getByRole("alert")).toContainText("المجموع 101");
  await expect(dialog.getByRole("button", { name: /أضف إلى التحديد/ })).toBeDisabled();
  await field.fill(second);
  await expect(dialog.getByRole("button", { name: /أضف إلى التحديد/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("checkbox", { name: `تحديد ${first}` })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: `تحديد ${second}` })).not.toBeChecked();
});

test("يوقف العمل عند فشل التحقق من خارج الصفحة ويحذف ما خرج من النتائج", async ({ page }) => {
  let calls = 0;
  await page.route(lookup, (r) => {
    calls++;
    if (calls === 2)
      return r.fulfill({ status: 503, json: { message: "تعذّر التحديث", code: "retry" } });
    return r.fulfill({ json: { numbers: calls === 1 ? [outside] : [] } });
  });
  const dialog = await list(page);
  await dialog.getByLabel("أرقام الشحنات").fill(outside);
  await dialog.getByRole("button", { name: "افحص الأرقام" }).click();
  await dialog.getByRole("button", { name: "أضف إلى التحديد (1)" }).click();
  await page.getByRole("button", { name: "عرض المزيد", exact: true }).click();
  const retry = page.getByRole("button", { name: "أعد التحقق", exact: true });
  await expect(retry).toBeVisible();
  const labels = page.getByRole("link", { name: "الملصقات", exact: true });
  await expect(labels).toHaveCount(0);
  await retry.click();
  await expect(page.getByText(/خرجت شحنات من النتائج/)).toBeVisible();
  await expect(labels).toHaveAttribute("href", new RegExp(`numbers=${first}&`));
  expect(calls).toBe(3);
});

test("يستبعد الخادم شحنة لم تدخل المخزن عند اللصق في نتائج المخزن", async ({ page }) => {
  const stored = await storeShipment(page);
  const fresh = await createShipment(page);
  await page.goto(link);
  await page.getByRole("button", { name: "حدد", exact: true }).click();
  await page.getByRole("button", { name: "الصق أرقام الشحنات" }).click();
  const dialog = page.getByRole("dialog", { name: "تحديد بالأرقام" });
  await dialog.getByLabel("أرقام الشحنات").fill([stored, fresh].join("،"));
  await dialog.getByRole("button", { name: "افحص الأرقام" }).click();
  await expect(
    dialog.locator("details").filter({ hasText: "غير متاحة ضمن النتائج" }),
  ).toContainText(fresh);
  await dialog.getByRole("button", { name: "أضف إلى التحديد (1)" }).click();
  await expect(page.getByRole("checkbox", { name: `تحديد ${stored}` })).toBeChecked();
  await expect(page.getByRole("link", { name: "الملصقات", exact: true })).toHaveAttribute(
    "href",
    new RegExp(`numbers=${stored}&`),
  );
});

test("عمود الأرقام من ملف Excel أو CSV: يُقرأ في الجهاز، وبالحد نفسه، وما لا يُفتح يُقال", async ({
  page,
}) => {
  const stored = await storeShipment(page);
  // ملفنا نحن: عنوان الكشف فوق الجدول، والأرقام في عمود من أعمدة كثيرة
  const sheet = await page.request.get(`/api/exports/shipments?format=xlsx&q=${stored}`);
  expect(sheet.ok(), await sheet.text()).toBe(true);
  await page.goto(link);
  await page.getByRole("button", { name: "حدد", exact: true }).click();
  await page.getByRole("button", { name: "الصق أرقام الشحنات" }).click();
  const dialog = page.getByRole("dialog", { name: "تحديد بالأرقام" });
  const field = dialog.getByLabel("أرقام الشحنات");
  const pick = (name: string, buffer: Buffer) =>
    dialog.getByLabel("ملف الأرقام").setInputFiles({ name, mimeType: "", buffer });
  const uploads: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET") uploads.push(new URL(request.url()).pathname);
  });

  await pick("شحناتنا.xlsx", await sheet.body());
  await expect(field).toHaveValue(new RegExp(`^${stored}(\\n|$)`));
  await expect(dialog.getByText(/أخذنا عمود الأرقام من «شحناتنا.xlsx»/)).toBeVisible();
  await fitsPhone(page, "numbers-from-file");
  expect(uploads).toEqual([]);

  // يُسحب إلى النافذة. فيه عمود هواتف وعمود مبالغ، ورقم كتبه أحد ناقصاً
  const csv = `الزبون;الهاتف;رقم الشحنة\nأم حسين;07701234567;${stored}\nعلي;07701234568;12345\n`;
  await dialog.getByText("خذها من ملف").evaluate((button, text) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([text], "كشف.csv"));
    button.dispatchEvent(new DragEvent("drop", { dataTransfer, bubbles: true, cancelable: true }));
  }, csv);
  await expect(field).toHaveValue(`${stored}\n12345`);
  await expect(dialog.getByText("غير صالحة (1)")).toBeVisible();

  // فوق الحد، وبلا أرقام، وتالف: السبب مكتوب، وما في الحقل باقٍ
  const many = Array.from({ length: MOST_BULK + 1 }, (_, i) => shipmentNumber(10800 + i));
  await pick("كثير.csv", Buffer.from(many.join("\n")));
  await expect(dialog.getByRole("alert")).toContainText(`افحص حتى ${MOST_BULK}`);
  // كشف سنة كاملة، والرقم في آخره
  await pick("سنة.csv", Buffer.from(`${"مدفوع\n".repeat(150_000)}${stored}\n`));
  await expect(field).toHaveValue(stored);
  await field.fill(`${stored}\n12345`);
  await pick("هواتف.csv", Buffer.from("الهاتف\n07701234567\n"));
  await expect(dialog.getByRole("alert")).toContainText("لا أرقام شحنات في هذا الملف");
  await pick("تالف.xlsx", Buffer.from("PK\u0003\u0004 not a sheet"));
  await expect(dialog.getByRole("alert")).toContainText("لم نستطع فتح الملف");
  await fitsPhone(page, "numbers-file-refused");
  await expect(field).toHaveValue(`${stored}\n12345`);

  await dialog.getByRole("button", { name: "افحص الأرقام" }).click();
  await dialog.getByRole("button", { name: "أضف إلى التحديد (1)" }).click();
  await expect(page.getByRole("checkbox", { name: `تحديد ${stored}` })).toBeChecked();
});

test("إذا تأخر الفحص ثم تغيّر النص فلا تدخل الأرقام السابقة في التحديد", async ({ page }) => {
  const delay = Promise.withResolvers<void>();
  let calls = 0;
  await page.route(lookup, async (r) => {
    if (++calls === 1) await delay.promise;
    return r.fulfill({ json: { numbers: r.request().postDataJSON().numbers } });
  });
  const dialog = await list(page);
  const field = dialog.getByLabel("أرقام الشحنات");
  await field.fill(outside);
  const check = dialog.getByRole("button", { name: "افحص الأرقام" });
  const started = page.waitForRequest(lookup);
  await check.click();
  await started;
  await field.fill(second);
  await check.click();
  const add = dialog.getByRole("button", { name: "أضف إلى التحديد (1)" });
  await expect(add).toBeEnabled();
  delay.resolve();
  await add.click();
  await expect(page.getByRole("checkbox", { name: `تحديد ${second}` })).toBeChecked();
  await expect(page.getByRole("link", { name: "الملصقات", exact: true })).toHaveAttribute(
    "href",
    new RegExp(`numbers=${first},${second}&`),
  );
});
