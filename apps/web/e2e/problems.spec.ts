import { expect, type Page, test } from "@playwright/test";
import {
  createShipment,
  enterPassword,
  MANAGER,
  openSection,
  SUPPORT_PHONE,
  shot,
} from "./helpers.ts";

/** المتابعة تعمل على القضية، والمدير يقرر ما يُدفع */
async function openAsSupport(page: Page, path: string): Promise<void> {
  await enterPassword(page, SUPPORT_PHONE);
  await expect(page.getByRole("navigation", { name: "الأقسام" })).toBeVisible();
  await page.goto(path);
}

const dialog = (page: Page) => page.getByRole("dialog");

test("قضية: سؤال المندوب يوقف مهلتها، وجوابه يعيدها، ثم تُغلق", async ({ page }) => {
  await openAsSupport(page, "/");
  await openSection(page, "المشاكل");
  await page.getByRole("link", { name: /زبون دفع أكثر من المبلغ/ }).click();
  await expect(page.getByText(/^باقي/)).toBeVisible();
  await shot(page, "case-open");

  await page.getByText("أفعال أخرى").click();
  await page.getByRole("button", { name: "ننتظر غيرنا" }).click();
  await dialog(page).getByLabel("من ننتظر؟").selectOption({ label: "المندوب" });
  await dialog(page).getByLabel("ماذا ننتظر منه؟").fill("كم قبض من الزبون");
  await shot(page, "case-wait");
  await dialog(page).getByRole("button", { name: "ننتظره" }).click();
  await expect(page.getByText("ننتظر المندوب")).toBeVisible();

  await page.getByRole("button", { name: "وصل الجواب" }).click();
  await dialog(page).getByLabel("ما الجواب؟").fill("أخذ 10,000 زيادة بالخطأ وأعادها");
  await dialog(page).getByRole("button", { name: "احفظ" }).click();
  await expect(page.getByText("ننتظر المندوب")).toHaveCount(0);

  await page.getByRole("button", { name: "أغلقها" }).click();
  await dialog(page).getByLabel("كيف انتهت؟").selectOption({ label: "حُلّت" });
  await dialog(page).getByLabel("ماذا فعلنا؟").fill("عاد الفرق للزبون وأكده بالهاتف");
  await dialog(page).getByRole("button", { name: "أغلقها" }).click();
  await expect(page.getByText(/^حُلّت/)).toBeVisible();
  await page.getByText("الأدلة وما حدث").click();
  await expect(page.getByRole("list", { name: "ما حدث" })).toContainText("كم قبض من الزبون");
});

test("تعويض: يوافق المدير، ويقبل التاجر، فيدخل مستحقه", async ({ page, browser }) => {
  const context = await browser.newContext({ storageState: MANAGER.session });
  const manager = await context.newPage();
  await manager.goto("/compensations");
  await manager.getByRole("link", { name: /تنتظر موافقتك/ }).click();
  await shot(manager, "compensation");
  await manager.getByRole("button", { name: "وافق على 25,000" }).click();
  await dialog(manager).getByLabel("السبب").fill("الكسر عندنا");
  await dialog(manager).getByRole("button", { name: "أؤكد" }).click();
  await expect(manager.getByText("ينتظر جواب التاجر")).toBeVisible();

  await openAsSupport(page, new URL(manager.url()).pathname);
  await expect(page.getByRole("button", { name: /^وافق/ })).toHaveCount(0);
  await page.getByRole("button", { name: "قبل التاجر" }).click();
  await dialog(page).getByLabel("السبب").fill("وافق بالهاتف");
  await dialog(page).getByRole("button", { name: "أؤكد" }).click();
  await expect(page.getByText("دخل مستحق التاجر")).toBeVisible();
  await context.close();
});

test.describe("بلاغ جديد", () => {
  test.use({ storageState: MANAGER.session });

  test("من صفحة الشحنة، ويصل صاحبه", async ({ page }) => {
    const number = await createShipment(page);
    await page.getByRole("button", { name: "بلّغ عن مشكلة" }).click();
    await dialog(page).getByLabel("ما المشكلة؟").selectOption({ label: "هاتف أو عنوان ناقص" });
    await expect(dialog(page).getByLabel("رقم الشحنة")).toHaveValue(number);
    await dialog(page).getByLabel("ماذا حدث؟").fill("العنوان بلا نقطة دالة");
    await shot(page, "case-report");
    await dialog(page).getByRole("button", { name: "أرسل البلاغ" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("هاتف أو عنوان ناقص");
    await expect(page.getByText(/^عند /)).toBeVisible();
    await page.goto(`/shipments/${number}`);
    await expect(page.getByRole("link", { name: /هاتف أو عنوان ناقص/ })).toBeVisible();
  });
});
