import { expect, test } from "@playwright/test";
import { courierDoubtsPacking } from "./office.ts";
import { PACKER, Phone, STORE_MANAGER } from "./phone.ts";

test("موظف التجهيز يؤكد العدد، ويستلم راجعاً فيه تالفة، ويطلب المندوب لما بقي", async ({
  browser,
}) => {
  const packer = await Phone.signedIn(browser, PACKER);
  await packer.sees("عملك اليوم");
  await packer.shot("work");

  await packer.tap("أكد العدد");
  await packer.sees("المندوب عندك");
  await packer.sees("بقيت عندك: 2");
  await packer.shot("pickup-confirm");
  await packer.tap("نعم، أخذ 6");
  await packer.sees("صارت 6 بعهدتنا");
  await packer.shot("pickup-done");
  await packer.back();

  await packer.tap("استلمها");
  await packer.shot("returns");
  await packer.tap(/سليمة/);
  await packer.tap(/^تالفة/);
  await packer.shot("return-flaw");
  await packer.tap("سجّل المشكلة");
  await packer.shot("returns-flawed");
  await packer.tap("استلمت 2 سليمة، و1 فيها مشكلة");
  await packer.sees("استلمت 2 سليمة");
  await packer.shot("returns-done");
  await packer.back();

  await packer.tap("جهّزها");
  await packer.shot("batch");
  await packer.tap(/صباحاً|بعد الظهر|مساءً/);
  await packer.tap("اطلب المندوب");
  await packer.sees(/المندوب يأتيك/);
  await packer.shot("batch-asked");
  await packer.back();
  await packer.sees("لا شيء ينتظرك الآن");
  await packer.shot("work-done");
  await expect(packer.page.getByRole("button", { name: "جديدة" })).toHaveCount(0);
});

test("مدير المتجر يجد طلب المندوب في الرئيسية، والسندات في حسابه", async ({ browser }) => {
  const manager = await Phone.signedIn(browser, STORE_MANAGER);
  await manager.sees(/المندوب يأتيك/);
  await manager.shot("home-pickup");
  await manager.tap(/رواجع استلمها أبو ليث: 2/);
  await manager.sees(/بلا تطبيق/);
  await manager.shot("return-to-check");
  await manager.tap(/\d{6,}/);
  await manager.tap(/^لم أستلمها/);
  await manager.tap("سجّل المشكلة");
  await manager.sees("سلّمنا 1 سليمة");
  await manager.shot("return-objected");
  await manager.back();
  await manager.tap("حسابي");
  await manager.tap(/الاستلام والتسليم/);
  await manager.sees(/ما أخذه المندوب: 6/);
  await manager.shot("handovers");
});

test("يسأله المندوب عن تغليف ضعيف، فيعيد تغليفها وتدخل عدده", async ({ browser }) => {
  const { name, scanAgain } = await courierDoubtsPacking();
  const packer = await Phone.signedIn(browser, PACKER);
  await packer.sees("تغليف ضعيف");
  await expect(packer.page.getByText(new RegExp(name))).toBeVisible();
  await packer.shot("packing-asked");
  await packer.tap("أعيد تغليفها");
  await packer.sees("لا شيء ينتظرك الآن");
  expect(await scanAgain()).toMatchObject({ count: 1, aside: [] });
});
