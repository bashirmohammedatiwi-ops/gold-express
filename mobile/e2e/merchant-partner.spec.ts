import { expect, test } from "@playwright/test";
import { ASKED_BY_PARTNER, Phone } from "./phone.ts";

test("منصة تطلب العمل باسم تاجر: يوافق برمز من رئيسيته، ثم يخرج منها", async ({ browser }) => {
  const owner = await Phone.open(browser, ASKED_BY_PARTNER);
  await owner.signUp();
  await owner.sees("منصة سوق دجلة يريد أن يعمل باسمك");
  await owner.shot("partner-ask");
  await owner.tap("أوافق");
  await owner.write("الرمز الذي وصل هاتفك الآن", await owner.nextCode());
  await owner.shot("partner-code");
  await owner.tap("أوافق");
  await expect(owner.page.getByText("يريد أن يعمل باسمك")).toHaveCount(0);

  await owner.tap("حسابي");
  await owner.tap(/الربط مع أنظمتك/);
  await owner.tap(/منصة سوق دجلة/);
  await owner.shot("partner-screen");
  await owner.tap("اخرج منه");
  await owner.sees("تخرج من منصة سوق دجلة؟");
  await owner.shot("partner-leave");
  await owner.page.getByRole("button", { name: "اخرج منه" }).last().click();
  await owner.sees("متجر الموقع");
  await expect(owner.page.getByRole("button", { name: /منصة سوق دجلة/ })).toHaveCount(0);
});
