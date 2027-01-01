import { expect } from "@playwright/test";
import { test } from "./fresh.ts";
import { ACCOUNTANT, OWNER, Phone } from "./phone.ts";

test("المحاسب طلب المال ثم أُوقف: يلغيه صاحب الحساب ويطلب جزءاً", async ({ browser }) => {
  const accountant = await Phone.signedIn(browser, ACCOUNTANT);
  await accountant.sees("طلبت من الفرع");
  await accountant.sees("يراجعه الفرع");
  await accountant.shot("money-asked");
  await accountant.tap(/^كشف .*مدفوع/);
  await accountant.sees(/استلمه سيف كاظم/);
  await accountant.shot("statement");
  await expect(accountant.page.getByText(/^07/)).toHaveCount(0);
  await accountant.back();
  await accountant.tap("اعرض هذه الطلبات");
  await accountant.shot("money-place");

  const owner = await Phone.signedIn(browser, OWNER);
  await owner.tap("المزيد");
  await owner.tap(/موظفوك/);
  await owner.tap(/رنا سالم/);
  await owner.tap(/^أوقف/);
  await owner.back();
  await owner.sees("موظفوك");
  await owner.back();
  await owner.opensTab("الرئيسية");
  await owner.sees("طلب متوقف، ينتظر قرارك");
  await owner.shot("home-paused");
  await owner.opensTab("المال");
  await owner.shot("money-paused");
  await owner.tap("ألغِه");
  await owner.sees("تلغي طلب المبلغ؟");
  await owner.tap("نعم، ألغه");
  await expect(owner.page.getByText(/أوقفنا طلب/)).toHaveCount(0);
  await owner.shot("money");

  await owner.tap("اطلب المبلغ");
  await owner.sees("نرد عليك");
  await owner.shot("money-withdraw");
  await owner.tap(/^كيف/);
  await owner.shot("money-method");
  await owner.tap(/^نرسله إليك/);
  await owner.tap("جزء منه");
  await owner.typesOnPad("200000");
  await owner.sees(/يصلك/);
  await owner.shot("money-part");
  await (await owner.slideOf(/^اطلب \d/)).drag();
  await owner.sees("وصل طلب المبلغ");
  await owner.shot("money-sent");
});

test("صاحب الحساب يسجل من يستلم ماله برمز، فيتوقف خروجه يوماً", async ({ browser }) => {
  const owner = await Phone.signedIn(browser, OWNER);
  await owner.tap("المزيد");
  await owner.tap(/قواعد متجرك/);
  await owner.shot("rules-destination");
  await owner.tap(/تستلم مالك/);
  await owner.write("الاسم كما في الهوية", "علي حسن");
  await owner.shot("destination");
  await owner.tap("احفظ");
  await owner.writeToNext("رمز التأكيد", await owner.nextCode());
  await owner.sees(/باسم علي حسن/);
  await owner.back();
  await owner.opensTab("المال");
  await owner.sees(/تغيّر من يستلم مالك/);
  await owner.shot("money-held");
});
