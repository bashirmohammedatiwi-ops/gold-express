import { expect, type Page, test } from "@playwright/test";
import { ADMIN, openSection, shot, shotAll, signedInOnce } from "./helpers.ts";

test.use({ storageState: ADMIN.session });

/** موظفة ثانية في الإدارة العامة، راجع apps/api/src/cli/demo/partner-scene.ts */
const SECOND_ADMIN = "07700000016";

async function openMerchant(page: Page, name: string) {
  await page.goto("/");
  await openSection(page, "إدارة التجار");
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

test("عمولة الشريك: يعدّها واحد من الإدارة ويوافق عليها آخر، فتنهي السابقة", async ({
  page,
  playwright,
  browser,
  baseURL,
}) => {
  await openMerchant(page, "منصة سوق دجلة");
  const panel = (on: Page) => on.locator("section", { hasText: "عمولة الشريك" });
  await expect(panel(page).getByText("10% من أجرة كل شحنة")).toBeVisible();
  await panel(page).getByRole("button", { name: "غيّر عمولته" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("كيف تُحسب؟").selectOption({ label: "مبلغ عن كل شحنة تُسلَّم" });
  await dialog.getByLabel(/المبلغ عن كل شحنة/).fill("750");
  await dialog.getByLabel("على أي أساس اتفقتم؟").fill("زاد تجارها على مئة");
  await shotAll(page, "commission-new");
  await dialog.locator('button[type="submit"]').click();
  await expect(panel(page).getByText("تنتظر الموافقة")).toBeVisible();
  // من أعدّها لا يوافق عليها
  await expect(panel(page).getByRole("button", { name: "وافق عليها" })).toHaveCount(0);
  await shotAll(page, "commission-waiting");

  const storageState = await signedInOnce(playwright, baseURL ?? "", SECOND_ADMIN);
  const context = await browser.newContext({ baseURL: baseURL ?? "", storageState });
  const other = await context.newPage();
  await openMerchant(other, "منصة سوق دجلة");
  await panel(other).getByRole("button", { name: "وافق عليها" }).click();
  await shotAll(other, "commission-approve");
  await other.getByRole("dialog").getByRole("button", { name: "أوافق" }).click();
  await expect(panel(other).getByText("سارية")).toBeVisible();
  await expect(panel(other).getByText("750 د.ع عن كل شحنة")).toBeVisible();
  // السابقة لا تُحذف، وما كسبه بها باقٍ
  await panel(other).getByText("ما سبقها").click();
  await expect(panel(other).getByText("10% من أجرة كل شحنة")).toBeVisible();
  await panel(other).getByText("ما كسبه شهراً شهراً").click();
  await shotAll(other, "commission-agreed");
  await context.close();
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
