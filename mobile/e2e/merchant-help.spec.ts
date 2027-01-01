import { expect } from "@playwright/test";
import { test } from "./fresh.ts";
import { CUSTOMER_SERVICE, OWNER, Phone, storedFor } from "./phone.ts";

test("خدمة الزبائن تقيّم الجواب وتبلّغ عن شحنة، ولا ترى مبلغ التعويض", async ({ browser }) => {
  const service = await Phone.signedIn(browser, CUSTOMER_SERVICE);
  await service.opensTab("المزيد");
  await service.tap(/^المساعدة/);
  await service.sees("كيف نساعدك؟");
  await service.shot("help-service");
  await expect(service.page.getByText(/180,000/)).toHaveCount(0);
  await service.tap(/أجبنا عنها · اقرأ الجواب/);
  await service.sees("نتابعها مع الفرع، وتصل قبل المساء.");
  await service.shot("ticket-solved");
  await service.tap("نعم، انتهت");
  await service.sees("كيف كانت خدمتنا؟");
  await service.shot("ticket-rate");
  await service.tap("جيد");
  await service.sees(/· انتهى/);
  await service.back();

  await service.tap(/^طلب تختار الطلب/);
  await service.sees("أي طلب؟");
  await service.shot("help-shipments");
  // أي طلب ما زال في الطريق. أولها يتغير مع ساعة التشغيل
  await service.tap(/مع المندوب|في مخزننا|خرج به|في الطريق/);
  await service.tap("ضاع أو تأخر");
  await service.shot("problem-late");
  await service.tap("أرسل المشكلة");
  await service.sees(/نرد عليك حتى|النتيجة أو موعدها/);
  await service.shot("ticket-sent");
});

test("صاحب الحساب يصوّر بضاعة وصلت تالفة، وتظهر صوره في رسالته", async ({ browser }) => {
  const owner = await Phone.signedIn(browser, OWNER);
  await owner.tap("المساعدة");
  await owner.tap(/^طلب تختار الطلب/);
  await owner.tap(storedFor("أسماء طارق"));
  await owner.sees("ماذا حدث؟");
  await owner.shot("problem");
  await owner.tap(/^وصل تالفاً/);
  await owner.shot("problem-photos");
  await owner.choosesPhoto("صوّر", "box.jpg");
  await owner.sees("صوّر الثانية");
  await owner.shot("problem-photo-one");
  await owner.choosesPhoto("اختر من صور الهاتف", "piece.jpg");
  await owner.sees("أرسل المشكلة");
  await owner.shot("problem-photos-ready");
  await owner.tap("أرسل المشكلة");
  await owner.sees("فتحنا له قضية");
  await owner.shot("ticket-photos");
  await owner.page.getByRole("button", { name: "الصورة 1" }).click();
  await expect(owner.page.getByRole("button", { name: "إغلاق" })).toBeVisible();
  await owner.shot("photo-open");
});

test("صاحب الحساب يقبل التعويض، ويسأل عن كشف، ويشتكي", async ({ browser }) => {
  const owner = await Phone.signedIn(browser, OWNER);
  await owner.sees("قررنا تعويضك 180,000");
  await owner.shot("home-decision");
  await owner.tap("المساعدة");
  await owner.shot("help");
  await owner.tap(/قررنا تعويضك 180,000/);
  await owner.sees("كانت سليمة عند الاستلام، والتلف حدث عندنا.");
  await owner.shot("compensation");
  await owner.tap("أقبل 180,000");
  await owner.sees(/دخل حسابك/);
  await owner.back();
  await expect(owner.page.getByText(/قررنا تعويضك 180,000/)).toHaveCount(0);

  await owner.tap(/^شكوى على شخص/);
  await owner.write("ماذا حدث؟", "تأخر ولم يرد على الهاتف");
  await owner.shot("complaint");
  await owner.tap("أرسل الشكوى");
  await owner.sees("وصلتنا رسالتك");
  await owner.back();

  await owner.opensTab("المال");
  await owner.tap(/^كشف .*مدفوع/);
  await owner.tap("سؤال عن كشف");
  await owner.write("ما سؤالك؟", "لماذا نقص عن طلبي؟");
  await owner.shot("statement-question");
  await owner.tap("أرسل");
  await owner.sees("وصلتنا رسالتك");
});
