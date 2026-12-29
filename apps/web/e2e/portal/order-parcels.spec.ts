import { expect, test } from "@playwright/test";
import { fitsPhone } from "../helpers.ts";
import { OWNER } from "./merchant.ts";

test.use({ storageState: OWNER.session });

test("طلب في طردين: التاجر يرى ما يبقى له من الطلب كله، وأين كل طرد", async ({ page }) => {
  await page.goto("/orders/new");
  await page.getByLabel("من أي متجر؟").selectOption({ label: "المتجر الأول" });
  await page.getByLabel("هاتف الزبون").first().fill("0770 123 5544");
  await page.getByLabel("اسم الزبون").fill("نور قاسم");
  await page.getByLabel("المحافظة").selectOption("najaf");
  await page.getByLabel("المنطقة").selectOption({ label: "حي السلام" });
  await page.getByLabel("أقرب نقطة دالة").fill("قرب المدرسة");
  await page.getByLabel("كم يدفع الزبون؟").fill("45000");
  await page.getByRole("button", { name: "أضف طرداً آخر للزبون نفسه" }).click();
  await expect(page.getByRole("heading", { name: "مبلغ الطرد الأول" })).toBeVisible();
  const second = page.getByLabel("مبلغ هذا الطرد (د.ع)");
  // مدفوع: لا بد من قيمته كما في أول طرد
  await second.fill("0");
  // قيمة أول طرد مطوية في «تفاصيل أخرى»، فالظاهرة وحدها للثاني
  const value = page.getByRole("spinbutton", { name: "قيمة البضاعة (د.ع)" });
  await expect(value).toHaveAttribute("required", "");
  await second.fill("30000");
  await expect(page.getByRole("definition").filter({ hasText: "75,000" })).toBeVisible();
  await fitsPhone(page, "parcels-portal-new");
  await page.getByRole("button", { name: "احفظ الطلب" }).click();

  await expect(page.getByText("الطلب عندك الآن بكل طروده (2)، ولم يُرسل بعد.")).toBeVisible();
  await expect(page.getByRole("definition").filter({ hasText: "75,000" })).toBeVisible();
  await fitsPhone(page, "parcels-portal-saved");
  await page.getByRole("link", { name: "افتح الطلب" }).click();
  await expect(page.getByText("طرد 1 من 2 من طلب واحد، والأجرة واحدة")).toBeVisible();
  await expect(page.getByText("عنها كلها: 75,000")).toBeVisible();
  await fitsPhone(page, "parcels-portal-order");
  await page.getByRole("listitem").filter({ hasText: "الطرد 2" }).getByRole("link").click();
  await expect(page.getByText("طرد 2 من 2 من طلب واحد")).toBeVisible();
});
