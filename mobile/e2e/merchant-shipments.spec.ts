import { expect, test } from "@playwright/test";
import { ORDER_ENTRY, OWNER, Phone, STORE_MANAGER, storedFor } from "./phone.ts";

const MESSAGE =
  "السلام عليكم اريد القميص الازرق\nسارة جبار 07705550177\nالنجف حي الأمير قرب جامع الرشيد\n45 الف مع التوصيل";

test("موظف الإدخال يلصق رسالة زبون، فيراها مديره، ويعدّل المدير عنوانها ثم يلغيها", async ({
  browser,
}) => {
  const clerk = await Phone.signedIn(browser, ORDER_ENTRY);
  await clerk.sees("شحنة جديدة");
  await clerk.shot("new-phone");
  await clerk.pastesMessage(MESSAGE);
  await clerk.sees("صحيح، التالي");
  await clerk.shot("new-reading");
  await clerk.tap("صحيح، التالي");
  await clerk.sees("احفظ بـ45,000، والتالية");
  await expect(clerk.page.getByText(/بعد أجرة التوصيل/)).toHaveCount(0);
  await clerk.shot("new-amount");
  await clerk.tap("تفاصيل");
  await clerk.shot("new-details");
  await clerk.tap("رجوع إلى المبلغ");
  await clerk.tap(/^احفظ بـ/);
  await clerk.sees(/^حُفظت سارة جبار/);
  await clerk.shot("new-saved-glance");
  await clerk.sees(/أدخلت الآن: 1/);
  await clerk.shot("new-saved");

  const manager = await Phone.signedIn(browser, STORE_MANAGER);
  await manager.sees("أين شحناتك الآن");
  await manager.shot("home");
  await manager.tap("ابحث باسم الزبون أو هاتفه");
  await manager.write("اسم الزبون أو هاتفه", "سارة جبار");
  await manager.shot("orders-search");
  await manager.tap(/سارة جبار/);
  await manager.sees("أرسل الحالة للزبون");
  await manager.shot("order");
  await manager.tap("عدّلها");
  await manager.write("أقرب نقطة دالة", "، الدار الثالثة");
  await manager.shot("order-edit");
  await manager.tap("احفظ التعديل");
  await manager.sees(/الدار الثالثة/);
  await manager.tap("ألغها");
  await manager.tap("نعم، ألغها");
  await manager.sees("ملغاة");
});

test("زبونة تعرفها المنظومة: يمتلئ عنوانها بضغطة، وزبون غيره بلا اسم", async ({ browser }) => {
  const clerk = await Phone.signedIn(browser, ORDER_ENTRY);
  await clerk.typesOnPad("07705550121");
  await clerk.sees("من زبائنك");
  await clerk.sees("رفض 2");
  await clerk.shot("customer-suggested");
  await clerk.tap("استعمل بياناته");
  await clerk.shot("customer-choices");
  await clerk.tap(/مريم حسن/);
  await clerk.sees("من الزبون");
  await clerk.shot("customer-amount");
  await clerk.back();
  await clerk.sees("التالي: المبلغ");
  await clerk.shot("customer-filled");
  await clerk.back();
  await clerk.page.keyboard.press("Backspace");
  await clerk.typesOnPad("2");
  await clerk.sees("زبون مسجل عندنا");
  await clerk.tap("استعمل عنوانه");
  await clerk.sees(/اكتب اسم الزبون/);
  await clerk.shot("customer-of-others");
});

test("صاحب الحساب: الأقسام، والأجرة قبل الحفظ، وتنزيل ما يراه", async ({ browser }) => {
  const owner = await Phone.signedIn(browser, OWNER);
  await owner.sees("أين شحناتك الآن");
  await owner.shot("home-owner");
  await owner.tap("شحناتي");
  await owner.shot("orders");
  const file = owner.page.waitForEvent("download");
  await owner.tap("تنزيل");
  await owner.tap(/^Excel/);
  expect((await file).suggestedFilename()).toMatch(/^شحناتي.*\.xlsx$/);
  await owner.tap("شحنة جديدة");
  await owner.pastesMessage(MESSAGE);
  await owner.tap("صحيح، التالي");
  await owner.tap("المتجر الأول");
  await expect(owner.page.getByLabel(/يصلك 40,500/)).toBeVisible();
  await owner.shot("new-owner");
});

test("بعد الاستلام: يغيّر العنوان في مكانه ويتراجع، ويطلب إيقافها", async ({ browser }) => {
  const owner = await Phone.signedIn(browser, OWNER);
  await owner.tap("شحناتي");
  await owner.tap(storedFor("لمى سعد"));
  await owner.shot("order-stored");
  await owner.tap("غيّر العنوان");
  await owner.write("العنوان", "، الباب الأزرق ");
  await owner.shot("change-edit");
  await owner.tap("أكد التغيير");
  await owner.sees(/ينتظر تأكيد الفرع/);
  await owner.shot("change-waiting");
  await owner.tap("ألغِ التغيير");
  await expect(owner.page.getByRole("button", { name: "غيّر العنوان" })).toBeVisible();
  await owner.tap(/إيقاف الشحنة/);
  await owner.shot("change-more");
  await owner.tap("أوقف الشحنة");
  await owner.shot("change-stop");
  await owner.tap("نعم، أوقفها");
  await owner.sees(/عند موظف المتابعة/);
  await owner.shot("change-asked");
});

test("مندوب عند زبون يدفع أقل: يوافق صاحب الحساب من الرئيسية، ويكتب قاعدته", async ({
  browser,
}) => {
  const owner = await Phone.signedIn(browser, OWNER);
  await owner.sees(/عند الزبون الآن/);
  await owner.shot("amount-ask");
  await owner.tap("وافق");
  await owner.sees(/^وافقت على/);
  await owner.shot("amount-approved");
  await owner.tap("شحناتي");
  await owner.tap(storedFor("وسام نجم"));
  await owner.tap("غيّر المبلغ");
  await owner.write("المبلغ الجديد", "20000");
  await owner.shot("amount-edit");
  await owner.tap("أكد التغيير");
  await owner.sees(/ينتظر تأكيد/);
  await owner.shot("amount-changed");
  await owner.page.goto("/#/account/rules");
  await owner.page.getByRole("switch", { name: /نوافق عنك على تخفيض بسيط/ }).click();
  await owner.sees(/نقبل فيها 45,000/);
  await owner.shot("rules");
});
