import { expect, test } from "@playwright/test";
import { ACCOUNTANT, OWNER, Phone } from "./phone.ts";

test("المحاسب طلب المال ثم أُوقف: يلغيه صاحب الحساب ويطلب جزءاً", async ({ browser }) => {
  const accountant = await Phone.signedIn(browser, ACCOUNTANT);
  await accountant.sees("تقدر تسحب الآن");
  await accountant.sees("قيد الموافقة");
  await accountant.shot("money-asked");
  await accountant.tap(/^كشف .*مدفوع/);
  await accountant.sees(/استلمه سيف كاظم/);
  await accountant.shot("statement");
  await expect(accountant.page.getByText(/^07/)).toHaveCount(0);
  await accountant.back();
  await accountant.tap(/محجوز لدفعة/);
  await accountant.shot("money-place");

  const owner = await Phone.signedIn(browser, OWNER);
  await owner.tap("حسابي");
  await owner.tap(/فريقي/);
  await owner.tap(/رنا سالم/);
  await owner.tap(/^أوقف/);
  await owner.back();
  await owner.sees(/من فعل ماذا/);
  await owner.back();
  await owner.tap("الرئيسية");
  await owner.sees(/أوقفنا طلب/);
  await owner.shot("home-paused");
  await owner.tap("مالي");
  await owner.shot("money-paused");
  await owner.tap("ألغِه");
  await owner.sees(/عاد المبلغ متاحاً/);
  await owner.shot("money");

  await owner.tap("اطلبها");
  await owner.shot("money-request");
  await owner.tap("جزء منه");
  await owner.write("كم تريد؟", "200000");
  await owner.sees(/يصلك/);
  await owner.shot("money-part");
  await owner.tap(/^اطلب \d/);
  await owner.sees("أُرسل");
  await owner.shot("money-sent");
});

test("صاحب الحساب يسجل من يستلم ماله برمز، فيتوقف خروجه يوماً", async ({ browser }) => {
  const owner = await Phone.signedIn(browser, OWNER);
  await owner.tap("حسابي");
  await owner.tap(/قواعد متجري/);
  await owner.shot("rules-destination");
  await owner.tap(/تستلم مالك/);
  await owner.write("اسم من يستلم، كما في هويته", "علي حسن");
  await owner.shot("destination");
  await owner.tap("احفظ");
  await owner.write("الرمز الذي وصل هاتفك الآن", await owner.nextCode());
  await owner.tap("أوافق");
  await owner.sees(/باسم علي حسن/);
  await owner.back();
  await owner.tap("مالي");
  await owner.sees(/تغيّرت جهة الاستلام/);
  await owner.shot("money-held");
});
