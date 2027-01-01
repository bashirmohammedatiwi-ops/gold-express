import { expect } from "@playwright/test";
import { test } from "./fresh.ts";
import { Phone, STORE_MANAGER } from "./phone.ts";

const FILE = [
  "رقم الطلب,اسم المستلم,الموبايل,المدينة,الحي,العنوان الكامل,السعر الكلي",
  'W-501,هدى كاظم,7705551001,النجف,حي الأمير,"قرب جامع الرشيد، دار 12","45,000"',
  "W-502,حسن علي,07705551002,بغداد,الكرادة,شارع 62,30000",
  "W-503,نور سالم,07705551003,النجف,حي لا نعرفه,قرب المدرسة,25000",
  "W-504,هدى كاظم,7705551001,النجف,حي الأمير,قرب جامع الرشيد,45000",
  "W-505,كرار حسين,0770555,النجف,حي الأمير,قرب السوق,20000",
  "W-506,زهراء علي,07705551006,النجف,حي الأمير,قرب السوق,",
].join("\n");

test("مدير المتجر يرفع ملفه، فيُنشأ الصحيح ويعرف ما نقص في الباقي", async ({ browser }) => {
  const manager = await Phone.signedIn(browser, STORE_MANAGER);
  const { page } = manager;
  await manager.sees("الطلبات");
  await page.goto("/#/new");
  await manager.tap(/^ملف Excel/);
  await manager.sees("كيف تبدأ؟");
  await manager.shot("upload-start");
  const choosing = page.waitForEvent("filechooser");
  await manager.tap("اختر الملف");
  await (await choosing).setFiles({
    ...{ name: "طلبات السبت.csv", mimeType: "text/csv", buffer: Buffer.from(FILE) },
  });
  await expect(page.getByText(/جاهزة: 3 من 6/).first()).toBeVisible();
  await manager.shot("upload-read");
  await manager.tap("الأعمدة كما قرأناها");
  await page.mouse.wheel(0, 2000);
  await manager.shot("upload-columns");

  await manager.tap("أنشئ الجاهزة: 3");
  await expect(page.getByRole("button", { name: /أُنشئت/ })).toBeVisible();
  await manager.shot("upload-done");
  await manager.tap(/أُنشئت/);
  await expect(page.getByRole("button", { name: /نور سالم/ }).first()).toBeVisible();
});
