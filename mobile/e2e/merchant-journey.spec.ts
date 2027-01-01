/** رحلة طلب واحد من أوله إلى مبلغه، كما يراها التاجر: في كل شاشة يعرف أين الطلب وما عليه الآن */
import type { MemberMe, OwnShipmentList } from "@dahab/shared";
import { expect } from "@playwright/test";
import { test } from "./fresh.ts";
import {
  arrivesAndIsCounted,
  branchPays,
  countsAtDoor,
  goesOut,
  newShopAndCourier,
  storeReceives,
} from "./office.ts";
import { Phone } from "./phone.ts";

test("طلب جديد، ثم ملصقه، ثم المندوب، حتى يستلم التاجر مبلغه", async ({ browser }) => {
  test.setTimeout(240_000);
  const phone = `0782${String(Date.now()).slice(-7)}`;
  const trip = await newShopAndCourier({ name: "عطور النخيل", phone });
  const owner = await Phone.open(browser, phone);
  const own = async <T>(path: string): Promise<T> =>
    (await owner.page.request.get(`/api/merchant-app${path}`)).json();
  await owner.signUp();
  await owner.sees("عندك");
  await owner.shot("01-home-empty");

  // شاشة واحدة، والصافي له ظاهر قبل أن يحفظ
  await owner.tap("طلب جديد");
  await owner.write("هاتف الزبون", "07701239876");
  await owner.write("اسم الزبون", "هدى سامي");
  await owner.tap("اختر المنطقة");
  await owner.write("اسم المنطقة", "السلام");
  await owner.tap(/^حي السلام/);
  await owner.write("أقرب نقطة دالة", "قرب المدرسة");
  await owner.shot("02-new-order");
  await owner.write("كم يدفع الزبون؟", "45000");
  await owner.sees(/الصافي لك/);
  await owner.shot("03-new-order-amount");
  await owner.tap("احفظ الطلب");

  await owner.sees("حُفظ طلب هدى سامي");
  await owner.sees("الطلب عندك الآن، ولم يُرسل بعد");
  await owner.shot("04-saved");
  await owner.tap("اطبع الملصق");
  await owner.shot("05-print");
  await owner.tap("طبعته من قبل");
  await owner.sees("طُبع");
  await owner.shot("06-printed");

  await owner.tap(/^اطلب المندوب/);
  await owner.sees("كل الملصقات مطبوعة");
  await owner.shot("07-for-the-courier");
  await owner.tap("اطلب المندوب");
  await owner.sees("يأخذ كل الطلبات التي تحت");
  await owner.shot("08-courier-asked");

  const { current } = await own<MemberMe>("/me");
  const count = await countsAtDoor(trip, current?.stores[0]?.id ?? null);
  const { items } = await own<OwnShipmentList>("/shipments?place=yours");
  const numbers = items.map((order) => order.number);
  expect(count).toBe(numbers.length);
  await owner.opensTab("الرئيسية");
  await owner.page.reload();
  await owner.sees(/عدّها حيدر كاظم/);
  await owner.shot("09-home-confirm");
  await owner.tap("أكّد العدد وسلّم");
  await owner.sees("المندوب عندك");
  await owner.shot("10-count");
  await (await owner.slideOf(/^أخذ 1/)).drag();
  await owner.sees("صار عند الشركة طلب واحد");
  await owner.shot("11-handed");

  // من الرئيسية: الرقم يفتح ما يعدّه، وصفحته تقول المكان نفسه
  const opensFrom = async (place: string) => {
    await owner.page.goto("/#/home");
    await owner.page.reload();
    await owner.tap(new RegExp(`^1 ${place}`));
    await owner.tap(/هدى سامي/);
  };
  const isAt = (place: string, no: number) => owner.sees(new RegExp(`${place}، ${no} من 4`));
  await owner.tap("افتح ما عند الشركة");
  await owner.tap(/هدى سامي/);
  await isAt("عند الشركة", 2);
  await owner.shot("12-with-the-company");
  await storeReceives(numbers);
  await goesOut(trip, numbers, 45_000);
  await opensFrom("مع المندوب");
  await isAt("مع المندوب", 3);
  await owner.shot("13-with-the-courier");

  await arrivesAndIsCounted(trip, numbers);
  await opensFrom("وصل اليوم");
  await isAt("وصل", 4);
  await owner.shot("14-arrived");

  // الرقم نفسه الذي رآه قبل الحفظ
  await owner.page.goto("/#/home");
  await owner.opensTab("المال");
  await owner.sees("جاهز لك الآن");
  await owner.sees("40,000");
  await owner.shot("15-money-ready");
  await owner.tap("اطلب المبلغ");
  await owner.shot("16-ask-for-it");
  await (await owner.slideOf(/^اطلب 40,000/)).drag();
  await owner.sees("وصل طلب المبلغ");
  await owner.shot("17-asked");

  const branch = await branchPays(trip, "هدى العطار");
  await branch.approves();
  await owner.page.goto("/#/home");
  await owner.page.reload();
  await owner.sees("جاهز في الفرع، فاحضر لتستلمه");
  await owner.shot("18-home-money-ready");
  await owner.tap("افتح المال");
  await owner.sees("وافقنا عليه");
  await owner.shot("19-approved");
  await branch.handsOver();
  await owner.page.reload();
  await owner.opensTab("المال");
  await owner.sees("ما استلمته سابقاً");
  await owner.shot("20-money-after");
  await owner.tap(/^كشف .*40,000|40,000.*مدفوع/);
  await owner.sees("استلمه هدى العطار");
  await owner.shot("21-received");
});
