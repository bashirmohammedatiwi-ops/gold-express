/** مندوب بهاتف جديد: يقف أمام مديره، فتُفتح قائمته وحدها بعد الموافقة */
import type { DeviceRequest } from "@dahab/shared";
import { test } from "@playwright/test";
import { Desk } from "../office.ts";
import { COURIER, OLD_COURIER, Phone } from "../phone.ts";

const MANAGER = "07700000003";
const APP = "http://localhost:3100/";

test("يوافق على هاتف، ولا يوافق على آخر", async ({ browser }) => {
  const manager = await Desk.withCode(MANAGER);
  const answer = async (approve: boolean) => {
    const [request] = await manager.get<DeviceRequest[]>("/device-requests");
    await manager.post(`/device-requests/${request?.id}/decision`, { approve });
  };
  const courier = await Phone.open(browser, COURIER, APP);
  await courier.enter();
  await courier.sees("هاتفك الجديد ينتظر موافقة مدير فرعك");
  await courier.shot("device-waiting");
  await answer(true);
  await courier.sees(/المسح|نقدي|ابدأ/);

  const thief = await Phone.open(browser, OLD_COURIER, APP);
  await thief.enter();
  await thief.sees("هاتفك الجديد ينتظر موافقة مدير فرعك");
  await answer(false);
  await thief.sees("لم يوافق مدير فرعك على هذا الهاتف");
  await thief.shot("device-refused");
  await thief.page.reload();
  await thief.enter();
  await thief.sees("لم يوافق مدير فرعك على هذا الهاتف");
});
