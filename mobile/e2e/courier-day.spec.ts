import type { CourierAppDay, Handover } from "@dahab/shared";
import { expect } from "@playwright/test";
import { test } from "./fresh.ts";
import {
  addressChanges,
  approvalByPhone,
  cashierCountsShort,
  managerApproves,
  merchantAgrees,
  storeReceives,
  supervisorAnswers,
  supervisorCloses,
} from "./office.ts";
import { COURIER, deliveryCode, HERE, OLD_COURIER, Phone } from "./phone.ts";

const COURIER_APP = "http://localhost:3100/";
/** لمحة «سلّمت» تغطي الزبون التالي لحظة، ولا يُسجل عليه شيء في ثانيته الأولى */
const settle = (phone: Phone) => phone.page.waitForTimeout(1400);

/** عند عودة الاتصال قد تُرسم الوقفة من جديد أثناء الضغطة. نعيد فتح القائمة وحدها. */
async function openRoad(phone: Phone) {
  const road = /\/day\/road(?:[?#]|$)/;
  await expect(async () => {
    if (!road.test(phone.page.url())) await phone.tap(/^درب اليوم/);
    await expect(phone.page).toHaveURL(road, { timeout: 2000 });
  }).toPass({ timeout: 10_000 });
  await phone.sees(/^لم أصلها/);
}

const readyAt = async (phone: Phone, id: number): Promise<Handover["left"]> =>
  (await (await phone.page.request.get(`${COURIER_APP}api/handovers/${id}`)).json()).left;

/** رقم الشحنة في عنوان شاشتها */
const numberIn = async (phone: Phone): Promise<string> => {
  await phone.page.waitForURL(/\d{10}/);
  return /\d{10}/.exec(phone.page.url())?.[0] ?? "";
};

const dayOf = async (phone: Phone): Promise<CourierAppDay> =>
  (await phone.page.request.get(`${COURIER_APP}api/courier-app/day`)).json();

// كل واحد يكمل يوم المندوب نفسه
test.describe.configure({ mode: "serial" });

test("يوم المندوب: يوافق، ويسلّم ويتراجع، ويكمل بلا إنترنت، ثم يصل كل شيء مرة واحدة", async ({
  browser,
}) => {
  // ينتظر مهلة التراجع مرات
  test.setTimeout(120_000);
  const courier = await Phone.open(browser, COURIER, COURIER_APP);
  await courier.sees("قائمة يومك، زبوناً بعد زبون.");
  await courier.shot("courier-sign-in");
  await courier.enter();
  await courier.sees("عندك اليوم");
  await courier.shot("courier-morning");
  await courier.tap("معي 8 شحنات");
  await courier.sees("بقي 8 من 8");
  await settle(courier);
  await courier.shot("courier-stop");
  await openRoad(courier);
  await courier.sees(/^لم أصلها 8/);
  await courier.shot("courier-list");
  await courier.back();
  // لمسة على السحب لا تسجل، ومن يسحبه يسجل
  const slide = await courier.slideOf(/^استلمت|^سلّمتها/);
  await slide.touch();
  await expect(courier.page.getByText("تراجع")).toHaveCount(0);
  await slide.drag();
  await courier.sees("تراجع");
  await courier.sees(/^سلّمت زهراء/);
  await courier.shot("courier-done");
  await settle(courier);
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
  await courier.sees("لماذا لم تُسلَّم؟");
  await courier.shot("courier-fail");
  await courier.tap("لا يرد أو غير موجود");
  await courier.tap(/^لا يرد$/);
  await courier.shot("courier-fail-none");
  await courier.tap("سجّلها، والتالي");
  await expect(courier.page.getByLabel(/^لا يرد، /)).toBeVisible();
  await courier.page.context().setOffline(false);
  const response = await sent;
  const where = { lat: HERE.latitude, lng: HERE.longitude };
  expect(response.request().postDataJSON().results[0]).toMatchObject(where);
  const answers = await response.json();
  expect(answers[0]).toMatchObject({ outcome: "saved" });
  await expect(courier.page.getByText(/سلّمت 1، ولم تُسلَّم 1/)).toBeVisible();
  await expect(courier.page.getByText("تراجع")).toHaveCount(0, { timeout: 15_000 });
  await courier.shot("courier-after");

  await openRoad(courier);
  await courier.tap(/رسل عباس/);
  await settle(courier);
  await courier.shot("courier-needs-photo");
  await courier.choosesPhoto("صوّر التسليم أولاً", "box.jpg");
  await courier.sees("أعدها");
  await courier.shot("courier-photo-ready");
  const photo = courier.page.waitForResponse(/courier-app\/photos/, { timeout: 20_000 });
  await courier.tap("سلّمتها، بلا نقد");
  expect((await photo).status()).toBe(200);
  await settle(courier);

  await openRoad(courier);
  await courier.tap(/^حي الجامعة/);
  await courier.tap(/مصطفى عادل/);
  await settle(courier);
  await courier.shot("courier-needs-code");
  await courier.tap("أرسل الرمز إلى هاتفه");
  await courier.sees("لم يصل الرمز");
  await courier.shot("courier-code-sent");
  await courier.writeToNext("رمز الزبون", deliveryCode());
  await expect(courier.page.getByRole("button", { name: "استلمت 1,250,000" })).toBeEnabled();
  await courier.shot("courier-code-right");
  await courier.tap("استلمت 1,250,000");
  await settle(courier);
  await courier.sees(/سلّمت 3،/);

  await courier.tap("نقدي");
  // وصل كل شيء السيرفر
  await expect(courier.page.getByText("تراجع")).toHaveCount(0, { timeout: 15_000 });
});

test("شيء مختلف: قسم منها بموافقة التاجر، ثم تالفة بصورها", async ({ browser }) => {
  const courier = await Phone.open(browser, COURIER, COURIER_APP);
  await courier.enter();
  await courier.sees(/^بقي /);
  await settle(courier);
  await courier.tap("شيء مختلف");
  const number = await numberIn(courier);
  await courier.shot("courier-diff");
  await courier.tap("تبديل");
  await courier.shot("courier-swap");
  await courier.back();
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
  await courier.shot("courier-partial-after");

  await courier.tap("شيء مختلف");
  await courier.tap("تالفة أو ناقصة");
  await courier.choosesPhoto("صوّر العلبة", "box.jpg");
  await courier.choosesPhoto("صوّر المحتوى", "piece.jpg");
  await courier.shot("courier-flaw");
  await courier.choosesPhoto("صوّر الملصق", "label.jpg");
  const flawed = courier.page.waitForResponse(/courier-app\/results/, { timeout: 20_000 });
  await courier.tap("سجّلها وأكمل غيرها");
  await settle(courier);
  await courier.sees(/ولم تُسلَّم 2$/);
  // الاختبار التالي يقرأ اليوم من الخادم في هاتف جديد
  expect(await (await flawed).json()).toMatchObject([{ outcome: "saved" }]);
});

test("تغيير يجيب عنه، ثم موافقة على السعر يأخذ رمزها من الفرع وهو بلا إنترنت", async ({
  browser,
}) => {
  const courier = await Phone.open(browser, COURIER, COURIER_APP);
  await courier.enter();
  await courier.sees(/^بقي /);
  await courier.tap("شيء مختلف");
  const number = await numberIn(courier);
  await settle(courier);
  await courier.back();
  await courier.sees(/^بقي /);
  await addressChanges(number, "قرب الصيدلية المركزية، الباب الأخضر");
  await courier.page.reload();
  await courier.sees("تغيّر العنوان");
  await courier.tap("تعذر عليّ");
  await courier.sees("الشحنة ليست معي");
  await courier.shot("courier-change-trouble");
  await courier.page.reload();
  await courier.tap("شاهدته");
  await settle(courier);

  await courier.page.context().setOffline(true);
  await courier.tap("شيء مختلف");
  await courier.tap("يريد سعراً آخر");
  for (const name of ["2", "0", "000"]) {
    await courier.page.getByRole("button", { name, exact: true }).click();
  }
  await courier.tap("لا يملك المبلغ");
  await courier.tap("أرسل للتاجر وأكمل غيرها");
  await courier.sees("بلا إنترنت؟ اسأل التاجر عن طريق الفرع");
  await courier.shot("courier-price-offline");
  await courier.writeToNext("رمز الموافقة من الفرع", await approvalByPhone(number, 20_000));
  await courier.sees("وافق التاجر على 20,000");
  await settle(courier);
  await courier.shot("courier-price-heard");
  const sent = courier.page.waitForResponse(/courier-app\/results/, { timeout: 30_000 });
  await courier.tap("استلمت 20,000");
  await courier.page.context().setOffline(false);
  expect(await (await sent).json()).toMatchObject([{ outcome: "saved" }]);
});

test("عند تاجر طلب مندوباً: يمسح ما يأخذه، ويصوّر الضعيفة والغالية، ثم يستلمها المخزن", async ({
  browser,
}) => {
  const courier = await Phone.open(browser, COURIER, COURIER_APP, { hasCamera: true });
  await courier.enter();
  await courier.tap(/التجار/);
  await courier.sees("استلام: 1");
  await courier.sees("تستلم منهم");
  await courier.shot("courier-merchants");
  await courier.tap(/جاهزة/);
  await courier.sees("الباب الخلفي");
  await courier.shot("courier-pickup-asked");
  await courier.tap("لم أستلم");
  await courier.shot("courier-pickup-no");
  await courier.back();
  await courier.tap("وصلت، ابدأ المسح");
  await courier.sees(/من \d+ مسحتها/);

  const id = Number(courier.page.url().split("/").at(-1));
  const taken: string[] = [];
  const ready = await readyAt(courier, id);
  for (const { number, recipientName } of ready.slice(0, 2)) {
    await courier.seesLabel(number);
    const scanned = courier.page.getByRole("group", { name: new RegExp(`^${recipientName}، `) });
    await expect(scanned.getByRole("button", { name: "تغليف ضعيف؟" })).toBeVisible();
    taken.push(number);
  }
  await courier.shot("courier-pickup-count");

  await courier.choosesPhoto("تغليف ضعيف؟", "box.jpg");
  await courier.sees("تغليف ضعيف");
  await courier.shot("courier-pickup-weak");
  await courier.tap("التاجر لا يستعمل التطبيق");
  await courier.write("اسم من وافق", "أبو ليث");
  await courier.tap("وافق أن تُرسل كما هي");
  await courier.sees(/^اكتفِ بـ2/);

  const dear = ready.at(-1)?.number ?? "";
  await courier.seesLabel(dear);
  await courier.sees("قيمتها 1,350,000");
  await courier.choosesPhoto("صوّرها", "piece.jpg");
  await courier.write("رقم الختم على الكيس", "004813");
  await courier.shot("courier-pickup-value");
  await courier.tap("أرسلها للمدير");
  await courier.sees(/ننتظر موافقة المدير، لا تأخذها قبلها$/);
  await courier.shot("courier-pickup-value-waits");
  await managerApproves(dear);
  taken.push(dear);
  await courier.tap(/^اكتفِ بـ3/);
  await courier.sees("ننتظر تأكيد التاجر");
  await courier.shot("courier-pickup-waits");
  await courier.tap("التاجر لا يستعمل التطبيق");
  await courier.write("اسم من عدّ معك", "أبو ليث");
  await courier.shot("courier-pickup-name");
  await courier.tap("عدّ معي ووافق");
  await courier.sees(/^3 صارت بعهدتك/);
  await courier.shot("courier-pickup-done");
  await courier.tap("رجوع إلى دربي");
  await courier.tap(/^التجار/);
  await courier.sees(/^معك 3/);
  await courier.shot("courier-merchants-taken");
  await storeReceives(taken);
});

test("المساعدة: بلاغ خطر بموقعه، ورد المشرف في هاتفه، وشحنات زميل تعطلت مركبته", async ({
  browser,
}) => {
  const courier = await Phone.open(browser, COURIER, COURIER_APP);
  await courier.enter();
  await courier.tap("المساعدة");
  await courier.shot("courier-help");
  await courier.tap("حادث أو خطر عليّ");
  await courier.shot("courier-help-danger");
  await courier.tap("أرسل موقعي للفرع الآن");
  await courier.sees(/ومعه موقعك/);
  await courier.shot("courier-help-sent");
  await supervisorAnswers("حسين كاظم الجبوري", "أنا قادم إليك، ابقَ في مكانك");
  await courier.back();
  await courier.tap("دربي");
  // يقرأ الهاتف كل عشر ثوانٍ وهو ينتظر
  await expect(courier.page.getByText(/أنا قادم إليك/).first()).toBeVisible({ timeout: 20_000 });
  await courier.shot("courier-help-answered");
  await courier.tap("المساعدة");
  await courier.tap("فقدت نقداً");
  await courier.shot("courier-help-cash");
  await courier.back();
  await courier.tap("المركبة تعطلت");
  await courier.shot("courier-help-vehicle");
  await courier.back();
  await courier.tap("فقدت شحنة");
  await courier.shot("courier-help-lost");
  await courier.back();
  await courier.shot("courier-help-reports");
  await courier.tap("آخذ شحنات زميل");
  await courier.sees(/أخذتها منه/);
  await courier.shot("courier-help-take");
});

test("إنهاء اليوم: يمسح ما يبقى معه بالكاميرا، ويؤكده المشرف", async ({ browser }) => {
  const courier = await Phone.open(browser, COURIER, COURIER_APP, { hasCamera: true });
  await courier.enter();
  await courier.tap("نقدي");
  await courier.tap("أنهِ يومك");
  await courier.sees(/بلا نتيجة اليوم$/);
  await courier.shot("courier-end-unanswered");
  await courier.tap(/^لم أصل إل/);
  const scan = courier.page.getByRole("button", { name: /^امسح \(0 من/ });
  await expect(scan).toBeVisible({ timeout: 25_000 });
  await courier.shot("courier-end");

  await courier.tap("لا أجد واحدة");
  await courier.shot("courier-end-lost");
  await courier.back();
  await scan.click();
  for (const { number, recipientName } of (await dayOf(courier)).stops.filter(
    ({ needs }) => needs === "scan",
  )) {
    await courier.seesLabel(number);
    await courier.sees(`${recipientName} تبقى معك`);
  }
  await courier.shot("courier-scan");
  await courier.tap("تم، أكمل إنهاء يومك");
  await courier.sees(/^\d+ تبقى معك/);
  await courier.shot("courier-end-shown");

  await supervisorCloses((await dayOf(courier)).courierId);
  await expect(courier.page.getByText("سلّم للمحاسب")).toBeVisible({ timeout: 20_000 });
});

test("بعد إنهاء اليوم: عُدّ نقده ناقصاً، فيجيب عن الفرق ثم يعترض عليه", async ({ browser }) => {
  const courier = await Phone.open(browser, COURIER, COURIER_APP);
  await courier.enter();
  await courier.sees("سلّم نقدك للمحاسب");
  await courier.shot("courier-day-closed-owing");
  await courier.tap(/^سلّم نقدك/);
  await courier.sees("سلّم للمحاسب");
  await courier.shot("courier-cash-before");
  const { courierId, cash, commission } = await dayOf(courier);
  await cashierCountsShort(courierId, cash - commission, 10_000);
  await expect(courier.page.getByText("ناقص")).toBeVisible({ timeout: 20_000 });
  await courier.shot("courier-cash");
  await courier.tap(/^العدّ صحيح، /);
  await courier.sees("انتهى يومك");
  await courier.shot("courier-cash-closed");

  await courier.back();
  await courier.sees(/ناقص [\d,]+$/);
  await courier.tap(/ناقص [\d,]+$/);
  await courier.shot("courier-account-short");
  await courier.tap("أعترض");
  await courier.write("ماذا حدث؟", "سلّمتها كاملة، وعُدّت مرتين أمامي");
  await courier.shot("courier-objection");
  await courier.tap("أرسل الاعتراض");
  await courier.sees(/^وصل اعتراضك/);
  await courier.shot("courier-objected");
});

test("سند العدّ ليوم انتهى، من حسابه", async ({ browser }) => {
  const courier = await Phone.open(browser, COURIER, COURIER_APP);
  await courier.enter();
  await courier.tap("نقدي");
  await courier.tap(/ناقص [\d,]+$/);
  await courier.tap("سند العدّ");
  const file = courier.page.waitForEvent("download");
  await courier.tap(/^PDF/);
  expect((await file).suggestedFilename()).toMatch(/^استلام.نقد.*\.pdf$/);
});

test("حسابي: أيام مندوب يعمل منذ مدة", async ({ browser }) => {
  const courier = await Phone.open(browser, OLD_COURIER, COURIER_APP);
  await courier.enter();
  await courier.tap("نقدي");
  // أول الشهر أيامه كلها في الشهر الماضي
  const older = courier.page.getByRole("button", { name: "عرض الأقدم" });
  const day = courier.page.getByRole("button", { name: /عمولة/ });
  await expect(older.or(day).first()).toBeVisible();
  if (await older.isVisible()) await courier.tap("عرض الأقدم");
  await expect(day.first()).toBeVisible();
  await courier.shot("courier-account");
  await courier.tap("حسابي");
  await courier.shot("courier-me");
});
