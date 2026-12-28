/** تطبيق التاجر على هاتف: الجلسة تبقى بعد إغلاقه، والكاميرا تقرأ، والملصق يخرج إلى تطبيقات الهاتف */
import type { TrainingMessage } from "@dahab/shared";
import { expect, test } from "@playwright/test";
import { API } from "../office.ts";
import { OWNER, PASSWORD } from "../phone.ts";
import { AndroidPhone } from "./device.ts";

test.describe.configure({ mode: "serial" });

const phone = new AndroidPhone("com.dahabexpress.merchant.training");
test.afterEach(({ browserName: _ }, { status, expectedStatus }) => {
  if (status !== expectedStatus) phone.shot("merchant-failed");
});

/** رموز نسخة التدريب يقرأها من يتدرب من الشريط */
async function lastCode(): Promise<string> {
  const messages: TrainingMessage[] = await (await fetch(`${API}/training/messages`)).json();
  return messages.find(({ to }) => to === OWNER)?.text.match(/\d{6}/)?.[0] ?? "";
}

test("يدخل برمز، ويبقى داخلاً بعد إغلاق التطبيق", async () => {
  phone.forget();
  phone.setOnline(true);
  phone.open();
  await phone.sees("تدريب. كل ما هنا وهمي", 90_000);
  phone.shot("merchant-1-sign-in");
  await phone.write(1, OWNER);
  await phone.write(2, PASSWORD);
  await phone.tap("دخول");
  await phone.sees(/هذا الجهاز جديد على حسابك/);
  await expect.poll(lastCode).toMatch(/^\d{6}$/);
  await phone.write(1, await lastCode());
  await phone.sees(/أين شحناتك الآن/);
  phone.shot("merchant-2-home");
  phone.kill();
  phone.open();
  await phone.sees(/أين شحناتك الآن/, 60_000);
});

test("كاميرا المسح تعمل، وملف شحناته يخرج إلى تطبيقات الهاتف", async () => {
  await phone.tap("شحناتي");
  await phone.tap(/^امسح/);
  await phone.allows();
  await phone.sees("امسح شحنة");
  await new Promise((done) => setTimeout(done, 3000));
  phone.shot("merchant-3-scan");
  expect(phone.isShowing(/لم تعمل الكاميرا|الكاميرا ممنوعة/)).toBe(false);
  phone.back();
  await phone.tap("تنزيل");
  await phone.tap(/^Excel/);
  await phone.sees(/شحناتي.*\.xlsx/);
  phone.shot("merchant-4-share");
});
