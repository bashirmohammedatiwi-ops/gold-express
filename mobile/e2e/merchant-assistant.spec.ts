import { expect } from "@playwright/test";
import { test } from "./fresh.ts";
import { OWNER, Phone } from "./phone.ts";

test("يكتب للمساعد من ملف الشحنة، ويؤكد ما جهزه، ثم يطلب موظفاً", async ({ browser }) => {
  const owner = await Phone.signedIn(browser, OWNER);
  await owner.openStoredOrder("هدى قاسم");
  await owner.tap(/^غيّر العنوان أو الموعد/);
  await owner.tap(/^شيء آخر/);
  await owner.shot("assistant-empty");
  await owner.write("اكتب ما تريده", "أجل الشحنة الى باجر");
  await owner.tap("أرسل");
  await owner.sees("راجع التغيير، ثم أكده.");
  await owner.shot("assistant-card");
  await owner.tap("أكد");
  await owner.sees("أرسلنا التغيير");
  await expect(owner.page.getByRole("button", { name: "أكد", exact: true })).toHaveCount(0);
  await owner.shot("assistant-sent");
  await owner.write("اكتب ما تريده", "وصلت علبة مكسور غطاؤها");
  await owner.tap("أرسل");
  await owner.sees("رسالتك عند موظف");
  await owner.shot("assistant-employee");
});
