import { expect } from "@playwright/test";
import { test } from "./fresh.ts";
import { ORDER_ENTRY, OWNER, Phone, SHIPMENT_SEARCH, STORE_MANAGER } from "./phone.ts";

const MESSAGE =
  "السلام عليكم اريد القميص الازرق\nسارة جبار 07705550177\nالنجف حي الأمير قرب جامع الرشيد\n45 الف مع التوصيل";

test("موظف الإدخال يلصق رسالة زبون، فيراها مديره، ويعدّل المدير عنوانها ثم يلغيها", async ({
  browser,
}) => {
  const clerk = await Phone.signedIn(browser, ORDER_ENTRY);
  await clerk.sees("طلب جديد");
  await clerk.pastesMessage(MESSAGE);
  await clerk.finds("سارة جبار", "اسم الزبون");
  await clerk.shot("new-filled");
  // لا يرى ما يبقى للمتجر ولا أجرته
  const moneyDetails = /الصافي لك|أجرة التوصيل [\d,]+/;
  await expect(
    clerk.page.getByText(moneyDetails).or(clerk.page.getByLabel(moneyDetails)),
  ).toHaveCount(0);
  await clerk.tap("احفظ الطلب");
  await clerk.sees("حُفظ طلب سارة جبار");
  await clerk.sees("الطلب عندك الآن، ولم يُرسل بعد");
  await clerk.shot("new-saved");

  const manager = await Phone.signedIn(browser, STORE_MANAGER);
  await manager.sees("أين طلباتك الآن");
  await manager.shot("home");
  await manager.opensTab("الطلبات");
  await manager.write(SHIPMENT_SEARCH, "سارة جبار");
  await manager.shot("orders-search");
  await manager.tap(/سارة جبار/);
  await manager.sees(/عندك، 1 من 4/);
  await manager.shot("order");
  await manager.tap(/^ما حدث للطلب/);
  await manager.sees("كرار عادل");
  await manager.shot("order-moves");
  await manager.back();
  await manager.tap("عدّل الطلب");
  await manager.write("أقرب نقطة دالة", "قرب جامع الرشيد، الدار الثالثة");
  await manager.shot("order-edit");
  await manager.tap("احفظ التعديل");
  await manager.sees(/الدار الثالثة/);
  await manager.tap("ألغِ الطلب");
  await manager.tap("نعم، ألغه");
  await manager.sees(/ملغى|أُلغي|ملغاة/);
});

test("زبونة تعرفها المنظومة: يمتلئ عنوانها بضغطة، وزبون غيره بلا اسم", async ({ browser }) => {
  const clerk = await Phone.signedIn(browser, ORDER_ENTRY);
  await clerk.write("هاتف الزبون", "07705550121");
  await clerk.sees(/رفض 2/);
  await clerk.shot("customer-suggested");
  await clerk.tap("استعمل اسمه وعنوانه");
  await clerk.shot("customer-choices");
  await clerk.tap(/مريم حسن/);
  await clerk.finds("مريم حسن", "اسم الزبون");
  await clerk.shot("customer-filled");
  await clerk.write("هاتف الزبون", "07705550122");
  await clerk.tap("استعمل عنوانه");
  await clerk.finds("", "اسم الزبون");
  await clerk.shot("customer-of-others");
});

test("صاحب الحساب: الأقسام، والأجرة قبل الحفظ، وتنزيل ما يراه", async ({ browser }) => {
  const owner = await Phone.signedIn(browser, OWNER);
  await owner.sees("أين طلباتك الآن");
  await owner.shot("home-owner");
  await owner.opensTab("الطلبات");
  await owner.shot("orders");
  const file = owner.page.waitForEvent("download");
  await owner.tap("تنزيل");
  await owner.tap(/^Excel/);
  expect((await file).suggestedFilename()).toMatch(/^طلباتي.*\.xlsx$/);
  await owner.tap("طلب جديد");
  await owner.pastesMessage(MESSAGE);
  await owner.tap("المتجر الأول");
  await owner.sees(/40,500/);
  await owner.shot("new-owner");
});

test("بعد الاستلام: يغيّر العنوان ويتراجع، ويختار موعداً، ويطلب إيقافها", async ({ browser }) => {
  const owner = await Phone.signedIn(browser, OWNER);
  await owner.openStoredOrder("لمى سعد");
  await owner.shot("order-stored");
  await owner.tap(/^غيّر العنوان أو الموعد/);
  await owner.sees("ماذا يتغير؟");
  await owner.shot("changes");
  await owner.tap(/^الموعد/);
  await owner.shot("change-date");
  await owner.back();
  await owner.tap(/^العنوان/);
  await owner.write("أقرب نقطة دالة", "خلف الحديقة، الباب الأزرق");
  await owner.shot("change-address");
  await owner.tap("أكد التغيير");
  await owner.sees(/ينتظر تأكيد الفرع/);
  await owner.shot("change-waiting");
  await owner.tap("ألغِ التغيير");
  await expect(owner.page.getByRole("button", { name: "ألغِ التغيير" })).toHaveCount(0);
  await owner.tap(/^غيّر العنوان أو الموعد/);
  await owner.tap("أرجعوا الطلب إليّ");
  await owner.shot("change-stop");
  await owner.tap("نعم، أرجعوه");
  await owner.sees(/عند موظف المتابعة/);
  await owner.shot("change-asked");
});

test("مندوب عند زبون يدفع أقل: يوافق صاحب الحساب من الرئيسية، ويكتب قاعدته", async ({
  browser,
}) => {
  const owner = await Phone.signedIn(browser, OWNER);
  // نسخة التدريب تمهله يوماً ليجربها متى شاء. والصورة بمهلة العمل
  await owner.page.route("**/merchant-app/amounts", async (route) => {
    const asks: object[] = await (await route.fetch()).json();
    const dueAt = new Date(Date.now() + 14 * 60_000).toISOString();
    await route.fulfill({ json: asks.map((ask) => ({ ...ask, dueAt })) });
  });
  await owner.page.reload();
  await owner.sees("الزبون يدفع أقل");
  await owner.shot("amount-ask");
  await owner.tap("وافق");
  await owner.sees(/^وافقت على/);
  await owner.shot("amount-approved");
  await owner.openStoredOrder("وسام نجم");
  await owner.tap(/^غيّر العنوان أو الموعد/);
  await owner.tap(/^المبلغ/);
  await owner.typesOnPad("20000");
  await owner.shot("amount-edit");
  await owner.tap("غيّره إلى 20,000");
  await owner.sees(/ينتظر تأكيد/);
  await owner.shot("amount-changed");
  await owner.page.goto("/#/account/rules");
  await owner.page.getByRole("switch", { name: /نوافق عنك على تخفيض بسيط/ }).click();
  await owner.sees(/نقبل فيه 45,000/);
  await owner.shot("rules");
});
