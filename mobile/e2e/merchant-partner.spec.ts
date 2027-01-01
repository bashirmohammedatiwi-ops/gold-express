import { expect } from "@playwright/test";
import { test } from "./fresh.ts";
import { ASKED_BY_PARTNER, Phone } from "./phone.ts";

test("منصة تطلب العمل باسم تاجر: يوافق برمز من رئيسيته، ثم يخرج منها", async ({ browser }) => {
  const owner = await Phone.open(browser, ASKED_BY_PARTNER);
  await owner.signUp();
  // زر «كلها» يظهر حين لا تتسع الرئيسية للأوامر، وعددها من ساعة التشغيل
  await owner.sees("أين طلباتك الآن");
  await owner.page.goto("/#/home/needs");
  await owner.sees("شريك يطلب العمل باسمك");
  await owner.shot("partner-ask");
  await owner.tap("أوافق");
  await owner.shot("partner-code");
  await owner.writeToNext("رمز التأكيد", await owner.nextCode());
  await expect(owner.page.getByText("شريك يطلب العمل باسمك")).toHaveCount(0);

  await owner.page.goto("/");
  await owner.tap("المزيد");
  await owner.tap(/ربط متجرك/);
  await owner.tap(/منصة سوق دجلة/);
  await owner.shot("partner-screen");
  await owner.tap("اخرج منه");
  await owner.sees("تخرج من منصة سوق دجلة؟");
  await owner.shot("partner-leave");
  await owner.page.getByRole("button", { name: "اخرج منه" }).last().click();
  await owner.sees("متجر الموقع");
  await expect(owner.page.getByRole("button", { name: /منصة سوق دجلة/ })).toHaveCount(0);
});
