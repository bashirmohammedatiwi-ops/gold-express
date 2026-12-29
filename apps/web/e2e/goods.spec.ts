import type { WorkRulesView } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { ADMIN, MANAGER, shotAll } from "./helpers.ts";

const PHOTO = "../../mobile/e2e/photos/box.jpg";

async function saveRules(page: Page, photo: string, phone: string) {
  await page.goto("/settings/work-rules?group=goods");
  for (const [rule, words] of [
    ["صورة البضاعة عند إضافة الشحنة", photo],
    ["هاتف الزبون الثاني على الملصق", phone],
  ] as const) {
    await page.getByRole("button", { name: rule }).click();
    await page.getByLabel("اختر").selectOption({ label: words });
    await page.getByRole("button", { name: "احفظ" }).click();
    await expect(page.getByRole("button", { name: `${rule}: ${words}` })).toContainText("حُفظ");
  }
  await shotAll(page, "goods-rules");
  const view: WorkRulesView = await (await page.request.get("/api/work-rules")).json();
  return view.rules;
}

test.describe
  .serial("البضاعة عند الإضافة", () => {
    test.describe("الإدارة", () => {
      test.use({ storageState: ADMIN.session });
      test("تختار بالكلمات ما نسأل عنه من يضيف شحنة", async ({ page }) => {
        const rules = await saveRules(page, "اختيارية", "يُطبع");
        expect(rules).toMatchObject({ goodsPhoto: 1, goodsValue: 1, labelSecondPhone: 1 });
      });
    });

    test.describe("الفرع", () => {
      test.use({ storageState: MANAGER.session });
      test("يصوّر البضاعة ويكتب ملاحظته الداخلية، ثم يغيّرها من صفحة الشحنة", async ({ page }) => {
        await page.goto("/shipments/new");
        await page.getByLabel("التاجر", { exact: true }).fill("عطور الشرق");
        await page.getByRole("button", { name: "عطور الشرق النجف" }).click();
        await page.getByLabel("هاتف الزبون").fill("0770 555 7788");
        await page.getByLabel("هاتف ثانٍ (اختياري)").fill("0770 555 7799");
        await page.getByLabel("المحافظة").selectOption("najaf");
        await page.getByLabel("المنطقة").selectOption({ label: "حي السلام" });
        await page.getByLabel("العنوان وأقرب نقطة دالة").fill("قرب المدرسة");
        await page.getByLabel("المبلغ من الزبون").fill("45000");
        await page.getByLabel("ملاحظة داخلية (اختياري)").fill("راجع التاجر قبل الإرسال");
        await page.getByLabel("صورة البضاعة").setInputFiles(PHOTO);
        const shown = page.getByRole("img", { name: "الصورة 1" });
        await expect(shown).toBeVisible();
        // مرسومة فعلاً، لا مكانها وحده
        expect(await shown.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(
          0,
        );
        await page.getByLabel("صورة البضاعة").scrollIntoViewIfNeeded();
        await shotAll(page, "goods-new");
        await page.getByRole("button", { name: "حفظ وفتح الشحنة" }).click();
        await page.waitForURL(/\/shipments\/\d{10}$/);

        await expect(page.getByText("راجع التاجر قبل الإرسال")).toBeVisible();
        await expect(page.getByText("صُوّرت قبل أن نستلمها")).toBeVisible();
        await page.getByRole("button", { name: "غيّر الملاحظة" }).click();
        const dialog = page.getByRole("dialog", { name: "ملاحظة داخلية" });
        await dialog.getByLabel("الملاحظة").fill("وافق التاجر");
        await shotAll(page, "note-dialog");
        await dialog.getByRole("button", { name: "حفظ الملاحظة" }).click();
        await expect(dialog).toBeHidden();
        await expect(page.getByText("وافق التاجر")).toBeVisible();
        await page.getByText("وافق التاجر").scrollIntoViewIfNeeded();
        await shotAll(page, "note-shipment");
      });
    });
  });
