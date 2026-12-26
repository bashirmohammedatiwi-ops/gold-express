import { expect, test } from "@playwright/test";
import { COURIER, Phone } from "./phone.ts";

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
  await courier.tap(/^استلمت|^سلّمتها/);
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
  await expect(courier.page.getByText(/^سُلّمت \d+، لم تُسلَّم [1-9]/)).toBeVisible();
  await expect(courier.page.getByText("تراجع")).toHaveCount(0, { timeout: 15_000 });
  await courier.shot("courier-after");
  await courier.tap("حسابي");
  await courier.shot("courier-account");
});
