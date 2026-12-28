import { expect } from "@playwright/test";
import { test } from "./fresh.ts";
import { OWNER, Phone, storedFor } from "./phone.ts";

test("يكتب للمساعد من ملف الشحنة، ويؤكد ما جهزه، ثم يطلب موظفاً", async ({ browser }) => {
  const owner = await Phone.signedIn(browser, OWNER);
  await owner.tap("شحناتي");
  await owner.tap(storedFor("هدى قاسم"));
  await owner.tap("عدّلها");
  await owner.tap(/^شيء آخر/);
  await owner.shot("assistant-empty");
  await owner.write("اكتب طلبك", "أجل الشحنة الى باجر");
  await owner.tap("أرسل");
  await owner.sees("راجع التغيير، ثم أكده.");
  await owner.shot("assistant-card");
  await owner.tap("أكد");
  await owner.sees("أرسلنا التغيير");
  await expect(owner.page.getByRole("button", { name: "أكد", exact: true })).toHaveCount(0);
  await owner.shot("assistant-sent");
  await owner.write("اكتب طلبك", "وصلت علبة مكسور غطاؤها");
  await owner.tap("أرسل");
  await owner.sees("طلبك عند موظف");
  await owner.shot("assistant-employee");
});
