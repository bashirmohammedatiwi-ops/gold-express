import { expect, test } from "@playwright/test";
import { ORDER_ENTRY, OWNER, Phone, STORE_MANAGER } from "./phone.ts";

const MESSAGE =
  "السلام عليكم اريد القميص الازرق\nسارة جبار 07705550177\nالنجف حي الأمير قرب جامع الرشيد\n45 الف مع التوصيل";

test("موظف الإدخال يلصق رسالة زبون، فيراها مديره، ويعدّل المدير عنوانها ثم يلغيها", async ({
  browser,
}) => {
  const clerk = await Phone.open(browser, ORDER_ENTRY);
  await clerk.signIn();
  await clerk.sees("شحنة جديدة");
  await clerk.write("أو الصق رسالة الزبون", MESSAGE);
  await clerk.shot("new-phone");
  await clerk.tap("رتّبها");
  await clerk.sees("احفظ بـ45,000، والتالية");
  await expect(clerk.page.getByText("أجرة التوصيل إلى")).toHaveCount(0);
  await clerk.shot("new-amount");
  await clerk.tap(/^احفظ بـ/);
  await clerk.sees("أدخلت الآن: 1");
  await clerk.shot("new-saved");

  const manager = await Phone.open(browser, STORE_MANAGER);
  await manager.signIn();
  await manager.sees("تحتاجك");
  await manager.shot("home");
  await manager.page.getByLabel("ابحث باسم الزبون أو هاتفه").click();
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

test("صاحب الحساب: الأقسام، والأجرة قبل الحفظ، وتنزيل ما يراه", async ({ browser }) => {
  const owner = await Phone.open(browser, OWNER);
  await owner.signIn();
  await owner.sees("تحتاجك");
  await owner.shot("home-owner");
  await owner.tap("شحناتي");
  await owner.shot("orders");
  const file = owner.page.waitForEvent("download");
  await owner.tap("تنزيل");
  await owner.tap(/^Excel/);
  expect((await file).suggestedFilename()).toMatch(/^شحناتي.*\.xlsx$/);
  await owner.tap("جديدة");
  await owner.write("أو الصق رسالة الزبون", MESSAGE);
  await owner.shot("new-owner");
});
