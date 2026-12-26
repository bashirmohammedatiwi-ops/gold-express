import type { CourierAppDay } from "@dahab/shared";
import { expect, test } from "@playwright/test";
import { cashierCountsShort, merchantAgrees, supervisorCloses } from "./office.ts";
import { COURIER, deliveryCode, Phone } from "./phone.ts";

const COURIER_APP = "http://localhost:3100/";
/** الزر الجديد لا يعمل في ثانيته الأولى */
const settle = (phone: Phone) => phone.page.waitForTimeout(1100);

// كل واحد يكمل يوم المندوب نفسه
test.describe.configure({ mode: "serial" });

test("يوم المندوب: يوافق، ويسلّم ويتراجع، ويكمل بلا إنترنت، ثم يصل كل شيء مرة واحدة", async ({
  browser,
}) => {
  const courier = await Phone.open(browser, COURIER, COURIER_APP);
  await courier.sees("أهلاً بك");
  await courier.shot("courier-sign-in");
  await courier.enter();
  await courier.sees("8 جديدة");
  await courier.shot("courier-morning");
  await courier.tap("موافق على 8");
  await courier.sees("لم تصلها بعد");
  await courier.shot("courier-list");

  await courier.tap(/^التالي/);
  await settle(courier);
  await courier.shot("courier-stop");
  await courier.tap(/^استلمت|^سلّمتها/);
  await courier.sees("تراجع");
  await courier.shot("courier-undo");
  await courier.tap("تراجع");
  await settle(courier);
  await expect(courier.page.getByRole("button", { name: "تراجع" })).toHaveCount(0);

  await courier.page.context().setOffline(true);
  const sent = courier.page.waitForResponse(/courier-app\/results/, { timeout: 20_000 });
  // قد تتأخر الشاشة بعد التراجع، فتسقط ضغطة في ثانيتها الأولى كما يجب
  await expect(async () => {
    await courier.tap(/^استلمت|^سلّمتها/);
    await expect(courier.page.getByText("تراجع")).toBeVisible({ timeout: 1000 });
  }).toPass();
  await settle(courier);
  await courier.tap("لم تُسلَّم");
  await courier.tap("لا يرد أو غير موجود");
  await courier.shot("courier-fail");
  await courier.tap(/^لا يرد$/);
  await expect(courier.page.getByLabel(/^لا يرد، /)).toBeVisible();
  await courier.page.context().setOffline(false);
  const answers = await (await sent).json();
  expect(answers[0]).toMatchObject({ outcome: "saved" });
  await courier.back();
  await expect(courier.page.getByText(/^سُلّمت 1، لم تُسلَّم 1/)).toBeVisible();
  await expect(courier.page.getByText("تراجع")).toHaveCount(0, { timeout: 15_000 });
  await courier.shot("courier-after");

  await courier.tap(/رسل عباس/);
  await settle(courier);
  await courier.shot("courier-needs-photo");
  await courier.choosesPhoto("صوّر التسليم أولاً", "box.jpg");
  await courier.sees("أعدها");
  await courier.shot("courier-photo-ready");
  const photo = courier.page.waitForResponse(/courier-app\/photos/, { timeout: 20_000 });
  await courier.tap("سلّمتها، بلا نقد");
  expect((await photo).status()).toBe(200);
  await courier.back();

  await courier.tap(/^حي الجامعة/);
  await courier.tap(/مصطفى عادل/);
  await settle(courier);
  await courier.shot("courier-needs-code");
  await courier.tap("أرسل الرمز إلى هاتفه");
  await courier.sees("أُرسل إلى الرقم");
  await courier.write("اكتب الرمز الذي وصله", deliveryCode());
  await expect(courier.page.getByRole("button", { name: "استلمت 1,250,000" })).toBeEnabled();
  await courier.shot("courier-code-right");
  await courier.tap("استلمت 1,250,000");
  await settle(courier);
  await courier.back();
  await courier.sees(/^سُلّمت 3/);

  await courier.tap("حسابي");
  await courier.shot("courier-account");
  // وصل كل شيء السيرفر
  await expect(courier.page.getByText("تراجع")).toHaveCount(0, { timeout: 15_000 });
});

test("شيء مختلف: قسم منها بموافقة التاجر، ثم تالفة بصورها", async ({ browser }) => {
  const courier = await Phone.open(browser, COURIER, COURIER_APP);
  await courier.enter();
  await courier.sees("لم تصلها بعد");
  await courier.tap(/^التالي/);
  await settle(courier);
  const number = /\d{10}/.exec(courier.page.url())?.[0] ?? "";
  await courier.tap("شيء مختلف");
  await courier.shot("courier-diff");
  await courier.tap("أخذ قسماً منها");
  await courier.write("ما الذي لم يأخذه؟", "قميص أزرق");
  await courier.write("الزبون يدفع", "15000");
  await courier.shot("courier-partial");
  await courier.tap("أرسل للتاجر وأكمل غيرها");
  await courier.sees(/^ننتظر رد/);
  await courier.shot("courier-partial-waiting");
  await merchantAgrees(number);
  await courier.page.reload();
  await courier.tap(/استلم 15,000/);
  await settle(courier);
  await courier.sees("قطعة واحدة: قميص أزرق");
  await courier.shot("courier-partial-agreed");
  const partial = courier.page.waitForResponse(/courier-app\/results/, { timeout: 20_000 });
  await courier.tap("استلمت 15,000");
  expect(await (await partial).json()).toMatchObject([{ outcome: "saved" }]);
  await courier.back();
  await courier.shot("courier-partial-after");

  await courier.tap(/^التالي/);
  await settle(courier);
  await courier.tap("شيء مختلف");
  await courier.tap("تالفة أو ناقصة");
  await courier.choosesPhoto("صوّر العلبة", "box.jpg");
  await courier.choosesPhoto("صوّر المحتوى", "piece.jpg");
  await courier.shot("courier-flaw");
  await courier.choosesPhoto("صوّر الملصق", "label.jpg");
  await courier.tap("سجّلها وأكمل غيرها");
  await settle(courier);
  await courier.back();
  await courier.sees(/لم تُسلَّم 2$/);
});

test("إقفال اليوم: يمسح ما يبقى معه بالكاميرا، ويؤكده المشرف، ثم يجيب عن فرق نقده", async ({
  browser,
}) => {
  const courier = await Phone.open(browser, COURIER, COURIER_APP, { hasCamera: true });
  await courier.enter();
  await courier.sees("لم تصلها بعد");
  await courier.tap("إقفال اليوم");
  await courier.sees(/بلا نتيجة اليوم$/);
  await courier.shot("courier-end-unanswered");
  await courier.tap("لم أصل إليها");
  const scan = courier.page.getByRole("button", { name: /^امسح \(0 من/ });
  await expect(scan).toBeVisible({ timeout: 25_000 });
  await courier.shot("courier-end");

  const day = async (): Promise<CourierAppDay> =>
    (await courier.page.request.get(`${COURIER_APP}api/courier-app/day`)).json();
  await scan.click();
  for (const { number, recipientName } of (await day()).stops.filter(
    ({ needs }) => needs === "scan",
  )) {
    await courier.seesLabel(number);
    await courier.sees(`${recipientName} تبقى معك`);
  }
  await courier.shot("courier-scan");
  await courier.tap("مُسحت كلها");
  await courier.sees(/تبقى معك$/);
  await courier.shot("courier-end-shown");

  const { courierId, cash } = await day();
  await supervisorCloses(courierId);
  await expect(courier.page.getByText("سلّم للمحاسب")).toBeVisible({ timeout: 20_000 });
  await courier.shot("courier-cash-before");
  await cashierCountsShort(courierId, cash, 10_000);
  await expect(courier.page.getByText("ناقص")).toBeVisible({ timeout: 20_000 });
  await courier.shot("courier-cash");
  await courier.tap("العدّ صحيح");
  await courier.sees("أُقفل يومك");
  await courier.shot("courier-cash-closed");
});
