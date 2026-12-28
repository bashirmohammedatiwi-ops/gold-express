/** ما لا يثبته المتصفح: القاعدة المشفرة بعد إغلاق التطبيق، والكاميرا، والموقع، والإنترنت المقطوع */
import type { CourierAppDay } from "@dahab/shared";
import { expect, test } from "@playwright/test";
import { Desk, supervisorAnswers } from "../office.ts";
import { COURIER, HERE, PASSWORD } from "../phone.ts";
import { AndroidPhone, wait } from "./device.ts";

test.describe.configure({ mode: "serial" });

const phone = new AndroidPhone("com.dahabexpress.courier.training");
test.beforeAll(() => phone.readiesCamera());
test.afterEach(({ browserName: _ }, { status, expectedStatus }) => {
  if (status !== expectedStatus) phone.shot("courier-failed");
});
/** لا تُسجل ضغطة في الثانية الأولى من شاشة الزبون */
const settle = () => wait(1500);
/** كم سُلّمت عند السيرفر، لا في الهاتف */
const delivered = async () =>
  (await (await Desk.of(COURIER)).get<CourierAppDay>("/courier-app/day")).delivered;

test("يدخل، ويسمح بالموقع، ويوافق على قائمته", async () => {
  phone.forget();
  phone.setOnline(true);
  phone.standsAt(HERE.latitude, HERE.longitude);
  phone.open();
  await phone.sees("تدريب. كل ما هنا وهمي", 90_000);
  phone.shot("courier-1-sign-in");
  await phone.write(1, COURIER);
  await phone.write(2, PASSWORD);
  phone.shot("courier-2-keyboard");
  await phone.tap("دخول");
  await phone.sees(/عندك اليوم/);
  phone.shot("courier-3-morning");
  await phone.slide(/^معي 8 /);
  await phone.allows();
  await phone.sees(/بقي 8 من 8/);
  phone.shot("courier-4-stop");
});

test("يسلّم بلا إنترنت، ويُغلق التطبيق، ثم تصل وحدها", async () => {
  phone.setOnline(false);
  await settle();
  await phone.slide(/^استلمت 50,000/);
  await phone.sees(/بقي 7 من 8/);
  phone.shot("courier-5-offline");
  phone.kill();
  phone.open();
  await phone.sees(/بقي 7 من 8/, 60_000);
  phone.shot("courier-6-opened-again");
  expect(await delivered()).toBe(0);
  phone.setOnline(true);
  await expect.poll(delivered, { timeout: 90_000 }).toBe(1);
});

test("يصوّر التسليم بكاميرا الهاتف، وتصل الصورة", async () => {
  await phone.tap("درب اليوم");
  await phone.tap(/رسل عباس/);
  await settle();
  await phone.tap("صوّر التسليم أولاً");
  await phone.allows();
  await phone.takesPhoto();
  await phone.sees("صورة التسليم");
  phone.shot("courier-7-photo");
  await phone.slide(/^سلّمتها/);
  await expect.poll(delivered, { timeout: 60_000 }).toBe(2);
});

test("كاميرا المسح تعمل، وبلاغ الخطر يصل بمكانه", async () => {
  await phone.tap(/^امسح/);
  await phone.sees(/زبون في دربك/);
  await phone.seesThroughCamera();
  phone.shot("courier-8-scan");
  phone.back();
  await phone.tap("المساعدة");
  await phone.tap("حادث أو خطر عليّ");
  await phone.tap("أرسل موقعي للفرع الآن");
  await phone.sees(/ومعه موقعك/);
  phone.shot("courier-9-danger");
  await supervisorAnswers("حسين كاظم الجبوري", "أنا قادم إليك");
  await phone.sees(/أنا قادم إليك/, 40_000);
});
