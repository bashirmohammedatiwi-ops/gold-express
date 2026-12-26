import { expect, type Page, test } from "@playwright/test";
import { ADMIN, openSection, shot } from "./helpers.ts";

test.use({ storageState: ADMIN.session });

async function openMerchant(page: Page, name: string) {
  await page.goto("/");
  await openSection(page, "التجار");
  await page.getByRole("searchbox").first().fill(name);
  await page
    .getByRole("link", { name: new RegExp(name) })
    .first()
    .click();
}

test("الإدارة ترى تجار الشريك وتعدّل اتفاقه", async ({ page }) => {
  await openMerchant(page, "منصة سوق دجلة");
  const partner = page.locator("section", { hasText: "شريك استراتيجي" });
  await partner.getByText("تجاره", { exact: true }).click();
  await expect(partner.getByText("عطور الياسمين")).toBeVisible();
  await expect(partner.getByText("ينتظر موافقة صاحبه", { exact: true })).toBeVisible();
  await expect(partner.getByText("له حساب عندنا قبل الشريك")).toBeVisible();
  await shot(page, "partner", true);
  await partner.getByRole("button", { name: "تعديل الاتفاق" }).click();
  await page.getByLabel("حد طلبات نظامه في الدقيقة").fill("900");
  await shot(page, "partner-edit");
  await page.getByRole("button", { name: "حفظ التعديل" }).click();
  await expect(partner.getByText("900", { exact: true })).toBeVisible();
});

test("تاجر يستلم الشريك ماله، ثم تدفع له الإدارة مباشرة", async ({ page }) => {
  await openMerchant(page, "مفروشات الرافدين");
  await expect(page.getByText("شريك يعمل باسمه")).toBeVisible();
  await shot(page, "partner-merchant", true);
  await page.getByRole("link", { name: "حسابه" }).click();
  await expect(page.getByText(/يستلم ماله الشريك منصة سوق دجلة/)).toBeVisible();
  await shot(page, "partner-merchant-money", true);
  await page.getByRole("button", { name: "ادفع له مباشرة" }).click();
  await page.getByLabel("لماذا؟").fill("طلب صاحبه، وانتهى اتفاقه مع المنصة");
  await shot(page, "partner-split");
  await page.getByRole("dialog").getByRole("button", { name: "ادفع له مباشرة" }).click();
  await expect(page.getByText(/يستلم ماله الشريك/)).toHaveCount(0);
});

test("تجعل الإدارة حساب منصة شريكاً", async ({ page }) => {
  await openMerchant(page, "ساعات الغري");
  await page.getByRole("button", { name: "اجعله شريكاً" }).click();
  await shot(page, "partner-new");
  await page.getByRole("dialog").getByRole("button", { name: "اجعله شريكاً" }).click();
  await expect(page.locator("dd", { hasText: "لكل تاجر مباشرة" })).toBeVisible();
});
