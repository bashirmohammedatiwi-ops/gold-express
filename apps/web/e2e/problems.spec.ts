import { expect, type Page, test } from "@playwright/test";
import {
  ADMIN,
  createShipment,
  enterPassword,
  MANAGER,
  openSection,
  SUPPORT_PHONE,
  shot,
  whatHappened,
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
  await openSection(page, "المتابعة والقضايا");
  await page.getByRole("link", { name: /زبون دفع أكثر من المبلغ/ }).click();
  await page.getByRole("link", { name: /^القضية \d+ وحدها/ }).click();
  await page.waitForURL(/\/cases\/\d+$/);
  await expect(page.getByText(/^باقي/)).toBeVisible();
  await shot(page, "case-open");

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
  await expect(page.getByRole("list", { name: "ما حدث" })).toContainText("كم قبض من الزبون");
});

test("تعويض: يوافق المدير، ويقبل التاجر، فيدخل مستحقه", async ({ page, browser }) => {
  const context = await browser.newContext({ storageState: MANAGER.session });
  const manager = await context.newPage();
  await manager.goto("/compensations");
  await manager.getByRole("link", { name: /تنتظر موافقتك/ }).click();
  await shot(manager, "compensation");
  await manager.getByText("أفعال أخرى").first().click();
  await manager.getByRole("button", { name: "أعدّه بمبلغ آخر" }).click();
  await expect(dialog(manager).getByLabel("كيف حُسب المبلغ؟")).toHaveValue("agreed");
  await dialog(manager).getByLabel("المبلغ، د.ع").fill("25000");
  await dialog(manager).getByLabel("السبب").fill("راجعته");
  await dialog(manager).getByRole("button", { name: "أؤكد" }).click();
  await expect(dialog(manager).getByText(/لم يتغير شيء/)).toBeVisible();
  await shot(manager, "compensation-revise");
  await dialog(manager).getByRole("button", { name: "رجوع" }).click();
  await manager.getByRole("button", { name: "وافق على 25,000" }).click();
  await dialog(manager)
    .getByLabel(/^لماذا/)
    .fill("الكسر عندنا");
  await dialog(manager).getByRole("button", { name: "أؤكد" }).click();
  await expect(manager.getByText("ينتظر جواب التاجر")).toBeVisible();

  await manager.getByRole("link", { name: "افتح القضية وأدلتها" }).click();
  await manager.waitForURL(/\/cases\/\d+$/);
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
    await whatHappened(page, "بلّغ عن مشكلة");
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

test.describe("مدير الفرع", () => {
  test.use({ storageState: MANAGER.session });

  test("أمانة تسليم أُلغي: يقرر المدير أن من دفع احتفظ بالبضاعة", async ({ page, browser }) => {
    await page.goto("/cases?view=working&kind=cash_surplus");
    await page.getByRole("link", { name: /زيادة في النقد/ }).click();
    await page.getByRole("button", { name: "قرّر" }).click();
    const choices = dialog(page).getByLabel("ماذا تقرر؟");
    // هو من ألغى التسليم، فسداد دين المندوب ليس له
    await expect(choices).not.toContainText("فتسدد ما عليه");
    await shot(page, "deposit-decide");
    await choices.selectOption({ label: "من دفع احتفظ بالبضاعة" });
    await expect(dialog(page).getByLabel("كم منها، د.ع")).toHaveCount(0);
    const context = await browser.newContext({ storageState: ADMIN.session });
    const admin = await context.newPage();
    await admin.goto(page.url());
    await admin.getByRole("button", { name: "قرّر" }).click();
    await dialog(admin).getByLabel("ماذا تقرر؟").selectOption("covers_debt");
    await expect(dialog(admin).getByLabel("كم منها، د.ع")).not.toHaveValue("");
    await expect(dialog(admin).getByLabel("رقم الورقة التي وقّعها المندوب")).toBeVisible();
    await shot(admin, "deposit-covers-debt");
    await context.close();

    await dialog(page).getByLabel("السبب").fill("الطرد عند جاره، ودفع ثمنه ورضي به");
    await dialog(page).getByRole("button", { name: "أؤكد" }).click();
    await expect(page.getByText(/^احتفظ بها من دفع/)).toBeVisible();
  });
});
