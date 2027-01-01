/** الملفان الحقيقيان أمام سيرفر في يومه الأول: لا شريط تدريب، ولا رمز. راجع real-server.sh */
import { readFileSync } from "node:fs";
import { test } from "@playwright/test";
import { firstDay } from "../first-day.ts";
import { AndroidPhone } from "./device.ts";

test.describe.configure({ mode: "serial" });

const { ADMIN_PHONE = "", ADMIN_FILE = "" } = process.env;
const OWN_PASSWORD = "own-word-2027";
const courierPhone = new AndroidPhone("com.dahabexpress.courier");
const ownerPhone = new AndroidPhone("com.dahabexpress.merchant");
test.afterEach(({ browserName: _ }, { status, expectedStatus }) => {
  if (status !== expectedStatus) courierPhone.shot("real-failed");
});

let company: Awaited<ReturnType<typeof firstDay>>;
test.beforeAll(async () => {
  const temporary = readFileSync(ADMIN_FILE, "utf8").trim();
  company = await firstDay({ phone: ADMIN_PHONE, temporary });
});

async function signsIn(phone: AndroidPhone, who: { phone: string; temporary: string }) {
  phone.forget();
  phone.setOnline(true);
  phone.open();
  await phone.sees("دخول", 90_000);
  phone.lacks(/تدريب|وهمي/);
  await phone.write(1, who.phone);
  await phone.write(2, who.temporary);
  await phone.tap("دخول");
}

test("المندوب: يوافق مديره على هاتفه، ويختار كلمته، ويبقى داخلاً", async () => {
  const { courier } = company;
  await signsIn(courierPhone, courier);
  await courierPhone.sees("هاتفك الجديد ينتظر موافقة مدير فرعك");
  courierPhone.shot("real-courier-1-waits");
  await company.approvesPhone();
  await courierPhone.sees("اختر كلمة سر لك");
  await courierPhone.write(1, courier.temporary);
  await courierPhone.write(2, OWN_PASSWORD);
  await courierPhone.tap("احفظ وابدأ");
  await courierPhone.sees("المساعدة");
  courierPhone.shot("real-courier-2-home");
  courierPhone.kill();
  courierPhone.open();
  await courierPhone.sees("المساعدة", 60_000);
});

test("صاحب الحساب: كلمته المؤقتة ثم كلمته، ويدخل بلا رمز", async () => {
  await signsIn(ownerPhone, company.owner);
  await ownerPhone.sees("اختر كلمة سر لك");
  await ownerPhone.write(1, OWN_PASSWORD);
  await ownerPhone.write(2, OWN_PASSWORD);
  ownerPhone.shot("real-merchant-1-password");
  await ownerPhone.tap("احفظ وادخل");
  await ownerPhone.sees("حسابك ينتظر موافقة الإدارة");
  ownerPhone.lacks(/رمز|المصادقة/);
  ownerPhone.shot("real-merchant-2-home");
  ownerPhone.kill();
  ownerPhone.open();
  await ownerPhone.sees("حسابك ينتظر موافقة الإدارة", 60_000);
});
