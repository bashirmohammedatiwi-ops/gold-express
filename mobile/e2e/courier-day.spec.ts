import { expect, test } from "@playwright/test";
import { COURIER, deliveryCode, Phone } from "./phone.ts";

const COURIER_APP = "http://localhost:3100/";
/** الزر الجديد لا يعمل في ثانيته الأولى */
const settle = (phone: Phone) => phone.page.waitForTimeout(1100);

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
  await courier.tap("حسابي");
  await courier.shot("courier-account");
});
