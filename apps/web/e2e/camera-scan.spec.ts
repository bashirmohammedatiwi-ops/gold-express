import { expect, type Page, test } from "@playwright/test";
import { camerasOf, fakeCamera, hold } from "./camera.ts";
import { createShipment, fitsPhone, MANAGER, openSection } from "./helpers.ts";

test.use({ storageState: MANAGER.session });

/** أكثر مما تغيبه الشحنة عن الكاميرا لتُقرأ من جديد */
const GONE = 1800;

async function openArrivals(page: Page): Promise<void> {
  await openSection(page, "العمليات");
  await page.getByRole("button", { name: /أدخل ما وصل من التجار/ }).click();
  await expect(page.getByLabel("الماسح")).toBeFocused();
}

test("كاميرا الهاتف مكان الماسح: مسحة واحدة لكل شحنة أمامها، بجوابها، ثم التي بعدها", async ({
  page,
}) => {
  const sent: string[] = [];
  page.on("request", (request) => {
    if (/scan-sessions\/\d+\/scans$/.test(request.url())) sent.push(request.postDataJSON().code);
  });
  const [first, second] = [await createShipment(page), await createShipment(page)];
  await fakeCamera(page);
  await page.goto("/");
  await openArrivals(page);
  await page.getByRole("button", { name: "امسح بالكاميرا" }).click();
  const answer = page.getByRole("status").filter({ hasText: /\d{10}/ });

  // على الملصق رمزان: رابط المتابعة في الوسط، والرقم بجانبه. والرقم وحده يُمسح، ومرة واحدة
  await hold(page, "https://track.example/t/a1B2c3D4e5F6g7H8", first);
  await expect(answer).toContainText(first);
  await page.waitForTimeout(GONE);
  expect(sent).toEqual([first]);

  await hold(page, second);
  await expect(answer).toContainText(second);
  await fitsPhone(page, "camera-scan");
  expect(sent).toEqual([first, second]);

  // رفعها ثم أعادها: يعرف أنها مُسحت
  await hold(page);
  await page.waitForTimeout(GONE);
  await hold(page, second);
  await expect(page.getByText("مُسحت قبل قليل")).toBeVisible();
  expect(sent).toEqual([first, second, second]);

  // ونافذة الكتابة مفتوحة: ما أمام الكاميرا لا يُمسح من خلفها
  await hold(page);
  await page.waitForTimeout(GONE);
  await page.getByRole("button", { name: "اكتب الرقم" }).click();
  await hold(page, first);
  await page.waitForTimeout(GONE);
  expect(sent).toHaveLength(3);
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "أغلق الكاميرا" }).click();
  await expect(page.getByLabel("ما تراه الكاميرا")).toHaveCount(0);
  expect(await camerasOf(page)).toEqual(["ended"]);

  // ومن ترك الشاشة وهي مفتوحة تُغلق وراءه
  await hold(page);
  await page.getByRole("button", { name: "امسح بالكاميرا" }).click();
  await expect.poll(() => camerasOf(page)).toEqual(["ended", "live"]);
  await page.getByRole("button", { name: "إنهاء" }).click();
  await expect(page.getByLabel("ما تراه الكاميرا")).toHaveCount(0);
  await expect.poll(() => camerasOf(page)).toEqual(["ended", "ended"]);
});

test("منع الكاميرا جملة واضحة، والماسح يبقى يعمل. ومتصفح لا يقرأ الرموز بلا زر", async ({
  page,
}) => {
  await page.goto("/");
  await openArrivals(page);
  await expect(page.getByRole("button", { name: "اكتب الرقم" })).toBeVisible();
  await expect(page.getByRole("button", { name: "امسح بالكاميرا" })).toHaveCount(0);

  await fakeCamera(page);
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException("Permission denied", "NotAllowedError");
    };
  });
  await page.reload();
  // سياسة الصفحة نفسها تسمح بها، فالمنع من المتصفح لا منا
  const allowed = await page.evaluate(() =>
    (
      document as unknown as { featurePolicy: { allowsFeature: (name: string) => boolean } }
    ).featurePolicy.allowsFeature("camera"),
  );
  expect(allowed).toBe(true);
  await page.getByRole("button", { name: "امسح بالكاميرا" }).click();
  await expect(page.getByText(/المتصفح منع الكاميرا/)).toBeVisible();
  await expect(page.getByRole("button", { name: "امسح بالكاميرا" })).toBeVisible();
  await fitsPhone(page, "camera-refused");
});
