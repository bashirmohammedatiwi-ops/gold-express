import { expect } from "@playwright/test";
import { test } from "./fresh.ts";
import { OWNER, Phone } from "./phone.ts";

test("صاحب الحساب يفتح تطبيقه بلا إنترنت، ويكتب طلباً يُرسل مرة واحدة حين يرجع", async ({
  browser,
}) => {
  const owner = await Phone.signedIn(browser, OWNER);
  const fees = owner.page.waitForResponse(/merchant-app\/fees/);
  await owner.page.reload();
  await fees;
  await owner.sees("أين طلباتك الآن");

  // التطبيق مثبّت على الهاتف، والمقطوع هو السيرفر وحده
  await owner.page.route("**/api/**", (route) => route.abort());
  await owner.page.reload();
  await owner.sees(/أعداد قديمة، من اليوم/);
  await owner.sees(/لا إنترنت الآن/);
  await owner.shot("home-offline");

  await owner.tap("طلب جديد");
  await owner.sees(/المناطق والبضاعة كما كانت اليوم/);
  await owner.shot("new-offline");
  await owner.tap("المتجر الأول");
  await owner.write("هاتف الزبون", "07705550188");
  await owner.write("اسم الزبون", "سعاد مهدي");
  await owner.tap("اختر المنطقة");
  await owner.write("اسم المنطقة", "السلام");
  await owner.tap(/السلام/);
  await owner.write("أقرب نقطة دالة", "قرب السوق");
  await owner.write("كم يدفع الزبون؟", "40000");
  await owner.sees(/الأجرة كما عرفناها اليوم/);
  await owner.shot("amount-offline");
  await owner.tap("احفظ الطلب");
  await owner.sees("حُفظ طلب سعاد مهدي");
  await owner.shot("saved-offline");

  const sent: string[] = [];
  owner.page.on("response", (response) => {
    const isOrder = /merchant-app\/shipments$/.test(response.url());
    if (isOrder && response.request().method() === "POST") sent.push(`${response.status()}`);
  });
  await owner.page.unroute("**/api/**");
  await expect.poll(() => sent, { timeout: 60_000 }).toEqual(["201"]);
});
