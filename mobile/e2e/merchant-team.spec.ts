import { expect } from "@playwright/test";
import { test } from "./fresh.ts";
import { ORDER_ENTRY, OWNER, Phone, STORE_MANAGER } from "./phone.ts";

test("صاحب الحساب يضيف محاسباً برمز، فيقبل من هاتفه، ثم يوقفه فيخرج فوراً", async ({ browser }) => {
  const owner = await Phone.open(browser, OWNER);
  await owner.shot("login");
  await owner.signIn();
  await owner.tap("المزيد");
  await owner.shot("account-owner");
  await owner.tap(/موظفوك/);
  await owner.sees("علي ماجد");
  await owner.shot("team");

  const his = "07715550173";
  await owner.tap("أضف موظفاً");
  await owner.write("الاسم", "هدى كريم");
  await owner.write("الهاتف", his);
  await owner.tap("التالي");
  await owner.shot("add-job");
  await owner.tap(/^محاسب/);
  await owner.shot("add-review");
  await owner.tap("أضف هدى");
  await owner.shot("owner-code");
  await owner.writeToNext("رمز التأكيد", await owner.nextCode());
  await owner.sees("الدعوة تنتظر هدى");

  const employee = await Phone.open(browser, his);
  await employee.signUp();
  await employee.sees("دعوة من أزياء ليان النجف");
  await employee.shot("invite");
  await employee.tap("أقبل وأبدأ");
  await employee.sees("طلبت من الفرع");
  await employee.tap("المزيد");
  await expect(employee.page.getByRole("button", { name: /موظفوك/ })).toHaveCount(0);
  await employee.tap(/^بيانات حسابك/);
  await employee.sees("محاسب عند أزياء ليان النجف");
  await employee.shot("account");

  await owner.tap("تم");
  await owner.tap(/هدى كريم/);
  await owner.tap("صلاحيات أخرى");
  await owner.shot("member");
  await owner.tap(/^سجل العمل/);
  await owner.shot("member-log");
  await owner.back();
  await owner.tap("غيّر العمل");
  await owner.tap(/^مطّلع/);
  await owner.shot("member-new-job");
  await owner.tap("غيّر العمل");
  await expect(owner.page.getByRole("heading", { name: /مطّلع/ })).toBeVisible();
  await owner.tap("أوقف هدى الآن");
  await owner.sees("أعد هدى للعمل");
  await employee.page.reload();
  await employee.sees("طلباتك ومالك في مكان واحد.");
});

test("مدير المتجر يضيف لمتجره أعمال الشحنات فقط، وملف الفريق لصاحب الحساب", async ({ browser }) => {
  const manager = await Phone.signedIn(browser, STORE_MANAGER);
  await manager.tap("المزيد");
  await manager.tap(/موظفوك/);
  await manager.sees("كرار عادل");
  await expect(manager.page.getByText("سيف رائد")).toHaveCount(0);
  await expect(manager.page.getByText("من فعل ماذا")).toHaveCount(0);
  await expect(manager.page.getByRole("button", { name: "تنزيل" })).toHaveCount(0);
  await manager.tap("أضف موظفاً");
  await manager.write("الاسم", "حيدر علي");
  await manager.write("الهاتف", "07715550174");
  await manager.tap("التالي");
  await manager.sees("مطّلع");
  await expect(manager.page.getByText("محاسب")).toHaveCount(0);
  await manager.tap(/^تجهيز وتسليم/);
  await manager.tap("أضف حيدر");
  await manager.sees("الدعوة تنتظر حيدر");
});

test("تنزيل الفريق من التطبيق", async ({ browser }) => {
  const owner = await Phone.signedIn(browser, OWNER);
  await owner.tap("المزيد");
  await owner.tap(/موظفوك/);
  await owner.tap("تنزيل");
  const file = owner.page.waitForEvent("download");
  await owner.tap(/^Excel/);
  expect((await file).suggestedFilename()).toMatch(/^الفريق.*\.xlsx$/);
});

test("طلب كتبه موظف بلا إنترنت ثم أُوقف: ينشئه صاحب الحساب", async ({ browser }) => {
  const clerk = await Phone.signedIn(browser, ORDER_ENTRY);
  const owner = await Phone.signedIn(browser, OWNER);
  await clerk.pastesMessage("هناء كاظم 07705550188\nالنجف حي الأمير قرب المدرسة\n30 الف");
  await clerk.finds("هناء كاظم", "اسم الزبون");
  await clerk.page.context().setOffline(true);
  await clerk.tap("احفظ الطلب");
  await clerk.sees(/في هاتفك الآن/);
  await clerk.shot("kept-order");

  await owner.tap("المزيد");
  await owner.tap(/موظفوك/);
  await owner.tap(/كرار عادل/);
  await owner.tap("أوقف كرار الآن");
  await owner.sees("أعد كرار للعمل");
  await clerk.page.context().setOffline(false);
  // يحاول الهاتف كل 20 ثانية
  await expect(clerk.page.getByText("طلباتك ومالك في مكان واحد.")).toBeVisible({ timeout: 25_000 });

  // «كلها» في الرئيسية تظهر مع أمرين فأكثر، وعددها من ساعة التشغيل: شحنات اليوم تُكتب ساعة بعد ساعة
  await owner.page.goto("/");
  await owner.sees("أين طلباتك الآن");
  await owner.page.goto("/#/home/needs");
  await owner.sees(/هناء كاظم: 30,000/);
  await owner.shot("late-order");
  await owner.tap("أضفه");
  await owner.sees("أُضيف طلب هناء كاظم");
});

// آخر اختبار: بعده لا يدخل صاحب الحساب برقمه الأول
test("صاحب الحساب ينقله إلى رقم جديد، فيخرج ويدخل به", async ({ browser }) => {
  const owner = await Phone.signedIn(browser, OWNER);
  const fresh = "07821000099";
  const next = await Phone.open(browser, fresh);
  await owner.tap("المزيد");
  await owner.tap(/^بيانات حسابك/);
  await owner.tap(/انقل حسابك/);
  await owner.write("رقمك الجديد", fresh);
  await owner.shot("account-new-phone");
  await owner.tap("أرسل رمزاً إليه");
  await owner.shot("account-new-phone-code");
  await owner.writeToNext(`الرمز الذي وصل ${fresh}`, await next.nextCode());
  await owner.shot("account-new-phone-confirm");
  await owner.writeToNext("رمز التأكيد", await owner.nextCode());
  await owner.sees("كلمة السر");
  await next.signIn();
  await next.sees("أزياء ليان النجف");
});
