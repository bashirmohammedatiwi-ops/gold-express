import type { OwnParcel, OwnShipmentList } from "@dahab/shared";
import { expect } from "@playwright/test";
import { test } from "./fresh.ts";
import { courierDoubtsPacking } from "./office.ts";
import { OWNER, PACKER, Phone, STORE_MANAGER } from "./phone.ts";

test("موظف التجهيز يؤكد العدد، ويستلم راجعاً فيه تالفة، ويطلب المندوب لما بقي", async ({
  browser,
}) => {
  const packer = await Phone.signedIn(browser, PACKER, { hasCamera: true });
  await packer.sees("المندوب عندك الآن");
  await packer.shot("work");

  await packer.tap("أكّد العدد وسلّم");
  await packer.sees("المندوب عندك");
  await packer.sees("بقيت عندك: 2");
  await packer.shot("pickup-confirm");
  await (await packer.slideOf(/^أخذ 6/)).drag();
  await packer.sees("صار عند الشركة 6 طلبات");
  await packer.shot("pickup-done");
  await packer.back();

  await packer.tap("استلم الرواجع");
  await packer.shot("returns");
  await packer.tap(/^منتظر علي/);
  await packer.tap(/^تالف/);
  await packer.shot("return-flaw");
  await packer.tap("سجّل المشكلة");
  await packer.shot("returns-flawed");
  await packer.tap("استلمت 2 سليمة، و1 فيها مشكلة");
  await packer.sees("استلمت 2 سليمة");
  await packer.shot("returns-done");
  await packer.back();

  await packer.shot("hand");
  await countsReady(packer);
  await packer.tap(/صباحاً|بعد الظهر|مساءً/);
  await packer.tap("اطلب المندوب");
  await packer.sees("يأخذ كل الطلبات التي تحت");
  await packer.shot("hand-asked");
  await expect(packer.page.getByRole("button", { name: "طلب جديد" })).toHaveCount(0);
});

/** قبل المندوب: يمسح ما غلّفه، ويصوّر واحداً */
async function countsReady(packer: Phone): Promise<void> {
  const reading = packer.page.waitForResponse(/ready-parcels/);
  await packer.tap(/^عدّ طلباتك بالكاميرا/);
  const [first, second] = (await (await reading).json()) as OwnParcel[];
  await packer.sees("من 2");
  await packer.seesLabel(first?.number ?? "");
  await packer.sees("لم تُمسح (1)");
  await packer.shot("count-ready");
  await packer.choosesPhoto(/^صوّر طرد/, "box.jpg");
  await expect(packer.page.getByRole("img", { name: /^صورة طرد/ })).toBeVisible();
  await packer.shot("count-photo");
  await packer.seesLabel("999999");
  await packer.sees("ليس من الطرود التي تعدّها الآن");
  await packer.shot("count-unknown");
  // رقم واحد على الملصق: قراءة المربع بعد الخطوط لا تضيف طرداً ثانياً
  await packer.seesLabel(first?.number ?? "", "qrcode");
  await packer.sees(/^مسحته من قبل/);
  await packer.shot("count-again");
  await packer.seesLabel(second?.number ?? "");
  await packer.sees("عددتها كلها");
  await packer.shot("count-ready-done");
  await packer.tap("اطلب المندوب");
}

test("صاحب الحساب يمسح طرداً فتُفتح شحنته، ويصوّره", async ({ browser }) => {
  const owner = await Phone.signedIn(browser, OWNER, { hasCamera: true });
  await owner.opensTab("الطلبات");
  await owner.shot("orders-scan");
  const listed = await owner.page.request.get("/api/merchant-app/shipments?view=running");
  const { items } = (await listed.json()) as OwnShipmentList;
  const ready = items.find(({ place }) => place === "yours");
  await owner.tap("امسح ملصقاً");
  await owner.sees(/وجّه الكاميرا/);
  await expect(owner.page.locator("video")).toBeInViewport({ ratio: 0.5 });
  await owner.shot("scan-find");
  await owner.seesLabel(ready?.number ?? "");
  await owner.sees("امسح غيره");
  await owner.shot("scan-found");
  await owner.choosesPhoto(/^صوّر طرد/, "box.jpg");
  await expect(owner.page.getByRole("img", { name: /^صورة طرد/ })).toBeVisible();
  await owner.shot("scan-photo");
  await owner.tap("افتحه");
  await owner.tap(/^ما حدث للطلب/);
  await owner.sees("صورته قبل التسليم لنا");
  await owner.shot("parcel-photo");
});

test("من منع الكاميرا يعرف السبب، ويكتب الرقم بيده", async ({ browser }) => {
  const owner = await Phone.signedIn(browser, OWNER);
  await owner.page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException("denied", "NotAllowedError");
    };
  });
  await owner.opensTab("الطلبات");
  await owner.tap("امسح ملصقاً");
  await owner.sees(/الكاميرا ممنوعة على هذا التطبيق/);
  await expect(owner.page.getByRole("button", { name: "اسمح بالكاميرا" })).toBeVisible();
  await owner.shot("scan-denied");
  await expect(owner.page.getByText(/وجّه الكاميرا/)).toHaveCount(0);
  await owner.tap("اكتب رقم الطلب");
  await expect(owner.page.getByLabel("رقم الطلب")).toBeVisible();
});

test("مدير المتجر يجد موعد المندوب في الرئيسية، ويعترض على راجع، وأوراقه في «المزيد»", async ({
  browser,
}) => {
  const manager = await Phone.signedIn(browser, STORE_MANAGER);
  await manager.sees(/المندوب يأتيك/);
  await manager.shot("home-pickup");
  await manager.opensTab("للمندوب");
  await manager.tap(/رواجع استلمها أبو ليث: 2/);
  await manager.sees(/بلا تطبيق/);
  await manager.shot("return-to-check");
  await manager.tap(/\d{6,}/);
  await manager.tap(/^لم أستلمه/);
  await manager.tap("سجّل المشكلة");
  await manager.sees("سلّمنا 1 سليمة");
  await manager.shot("return-objected");
  await manager.back();
  await manager.opensTab("الرئيسية");
  await manager.tap("المزيد");
  await manager.tap(/ما سلّمته واستلمته/);
  await manager.sees(/سلّمت: 6/);
  await manager.shot("handovers");
});

test("يسأله المندوب عن تغليف ضعيف، فيعيد تغليفها وتدخل عدده", async ({ browser }) => {
  const { name, scanAgain } = await courierDoubtsPacking();
  const packer = await Phone.signedIn(browser, PACKER);
  await packer.sees(/تغليف/);
  await expect(packer.page.getByText(new RegExp(`طلب ${name}`))).toBeVisible();
  await packer.shot("packing-asked");
  await packer.tap("أعيد تغليفها");
  await expect(packer.page.getByText("تغليف ضعيف")).toHaveCount(0);
  expect(await scanAgain()).toMatchObject({ count: 1, aside: [] });
});
