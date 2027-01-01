/** ما يبيعه كل يوم يُحفظ مرة في «المزيد»، فيُختار في الطلب ويُجمع ثمنه وحده */
import type { OwnShipmentList } from "@dahab/shared";
import { expect } from "@playwright/test";
import { test } from "./fresh.ts";
import { newShopAndCourier } from "./office.ts";
import { Phone } from "./phone.ts";

/** قطعتان بخمسين ألفاً، والأجرة فوق ثمن البضاعة */
const WITH_FEE = 55_000;

test("يحفظ بضاعته بثمنها، ثم يختارها في الطلب ويبقى ما اختاره بعد التعديل", async ({ browser }) => {
  const phone = `0783${String(Date.now()).slice(-7)}`;
  await newShopAndCourier({ name: "بيت العطر", phone });
  const owner = await Phone.open(browser, phone);
  await owner.signUp();
  await owner.tap("المزيد");
  await owner.tap(/^بضاعتي/);
  await owner.shot("goods-empty");
  await owner.tap("أضف بضاعة");
  await owner.write("اسمها", "عطر 50 مل");
  await owner.write("ثمن القطعة، اختياري", "25000");
  await owner.shot("goods-add");
  await owner.tap("أضفها");
  await owner.sees("عطر 50 مل");
  await owner.shot("goods");

  await owner.page.goto("/#/home");
  await owner.page.reload();
  await owner.tap("طلب جديد");
  await owner.write("هاتف الزبون", "07701234321");
  await owner.write("اسم الزبون", "زينب علي");
  await owner.tap("اختر المنطقة");
  await owner.write("اسم المنطقة", "السلام");
  await owner.tap(/^حي السلام/);
  await owner.write("أقرب نقطة دالة", "قرب الجسر");
  await owner.tap("اختر من بضاعتك");
  await owner.tap(/^عطر 50 مل/);
  await owner.tap("زد عطر 50 مل");
  await owner.sees("55,000");
  await owner.page.mouse.move(180, 400);
  await owner.page.mouse.wheel(0, 2000);
  await owner.shot("goods-in-order");
  await owner.tap("احفظ الطلب");
  await owner.sees("حُفظ طلب زينب علي");

  const saved = async () => {
    const list = await owner.page.request.get("/api/merchant-app/shipments?place=yours");
    return ((await list.json()) as OwnShipmentList).items[0];
  };
  expect((await saved())?.codAmount).toBe(WITH_FEE);
  await owner.page.goto("/#/home");
  await owner.page.reload();
  await owner.tap(/^1 عندك/);
  await owner.tap(/زينب علي/);
  await owner.tap("عدّل الطلب");
  await owner.write("أقرب نقطة دالة", "قرب السوق");
  await owner.tap(/^احفظ/);
  await owner.sees(/قرب السوق/);
  await owner.sees(/عطر 50 مل/);
  expect((await saved())?.codAmount).toBe(WITH_FEE);
});
