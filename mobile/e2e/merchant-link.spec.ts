import { expect } from "@playwright/test";
import { test } from "./fresh.ts";
import { Phone, UNLINKED_OWNER } from "./phone.ts";

test("صاحب الحساب يربط متجره: مفتاح تجريبي، وتجربة، ثم مفتاح حقيقي برمز", async ({ browser }) => {
  const owner = await Phone.open(browser, UNLINKED_OWNER);
  await owner.signUp();
  await owner.tap("حسابي");
  await owner.tap(/ربط متجرك/);
  await owner.sees("كيف تبدأ؟");
  await owner.shot("link-empty");
  await owner.tap("مفتاح جديد");
  await owner.write("اسمه", "متجر الموقع");
  await owner.shot("link-new");
  await owner.tap("أنشئ المفتاح");
  await owner.sees(/_test_/);
  await owner.shot("link-secret");
  await owner.tap("حفظته");
  await owner.tap("جرّب الآن");
  await owner.sees(/سُلّمت الشحنة التجريبية/);
  await owner.shot("link-key");

  await owner.tap(/أضف عنوان الإشعارات/);
  await owner.write("العنوان من مبرمجك", "http://10.0.0.1/hook");
  await owner.tap("احفظ");
  await owner.sees(/https/);
  await owner.shot("link-address");
  await owner.write("العنوان من مبرمجك", "https://shop.example/dahab");
  await owner.tap("احفظ");
  await owner.sees(/^whsec_/);
  await owner.shot("link-webhook-secret");
  await owner.tap("حفظته");
  await owner.sees("جرّب الوصول");
  await owner.shot("link-webhook");
  await owner.back();
  await owner.tap("جرّب الآن");
  await owner.tap("افتح السجل");
  await expect(owner.page.getByText(/وصلت الفرع الذي يوصلها/).first()).toBeVisible({
    timeout: 12_000,
  });
  await owner.shot("link-log");
  await owner.back();
  await owner.tap(/بدّل المفتاح/);
  await owner.sees("لماذا تبدّل المفتاح؟");
  await owner.shot("link-replace");
  await owner.tap(/عرفه غيري/);
  await owner.sees(/_test_/);
  await owner.tap("حفظته");
  await owner.back();

  await owner.tap("مفتاح جديد");
  await owner.write("اسمه", "نظام المخزن");
  await owner.tap("حقيقي");
  await owner.tap("إعدادات أخرى");
  await owner.shot("link-live");
  await owner.tap("أنشئ المفتاح");
  await owner.writeToNext("رمز التأكيد", await owner.nextCode());
  await owner.sees(/_live_/);
  await owner.tap("حفظته");
  await expect(owner.page.getByText("جرّب الآن")).toHaveCount(0);
  await owner.back();
  await owner.sees(/نظام المخزن/);
  await owner.shot("link-keys");
});
