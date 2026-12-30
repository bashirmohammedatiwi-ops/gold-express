import { type Browser, expect, type Page, test } from "@playwright/test";
import { ADMIN, CASHIER, MANAGER, openSection, shot } from "./helpers.ts";

/** ثلاثة أشخاص: يقترح مدير الفرع، وتوافق الإدارة، ويستلم المحاسب الثمن */
const dialog = (page: Page) => page.getByRole("dialog");
async function openAs(browser: Browser, session: string, path: string): Promise<Page> {
  const page = await (await browser.newContext({ storageState: session })).newPage();
  await page.goto(path);
  return page;
}
const confirm = async (page: Page, note: string) => {
  await dialog(page).getByRole("textbox").last().fill(note);
  await dialog(page).getByRole("button", { name: "أؤكد" }).click();
  await expect(dialog(page)).toHaveCount(0);
};

test("تُصوّر ثم يُقترح بيعها، والسعر القليل يحتاج شخصين", async ({ browser }) => {
  const page = await openAs(browser, MANAGER.session, "/");
  await openSection(page, "المتابعة والقضايا");
  await page.getByRole("link", { name: "بضاعة الشركة" }).first().click();
  // في الرئيسية رابط «في المخزن» أيضاً، ولا يُضغط قبل أن تذهب
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("بضاعة الشركة");
  await page
    .getByRole("link", { name: /في المخزن/ })
    .first()
    .click();
  await expect(page.getByRole("button", { name: "اقترح بيعها أو إتلافها" })).toHaveCount(0);
  await page.locator('input[type="file"]').setInputFiles("../../mobile/e2e/photos/box.jpg");
  await expect(page.getByRole("list", { name: "صور البضاعة" })).toBeVisible();
  await page.getByRole("button", { name: "اقترح بيعها أو إتلافها" }).click();
  await dialog(page).getByText("نبيعها", { exact: true }).click();
  for (const [name, value] of [
    ["السعر الأول", "10000"],
    ["السعر الثاني", "12000"],
    ["السعر الثالث", "14000"],
    ["نبيعها بـ، د.ع", "5000"],
  ] as const) {
    await dialog(page).getByLabel(name).fill(value);
  }
  await dialog(page).getByText("متضررة", { exact: true }).click();
  await expect(dialog(page).getByText(/شخصان في الإدارة العامة/)).toBeVisible();
  await dialog(page).getByLabel("نبيعها بـ، د.ع").fill("9000");
  await expect(dialog(page).getByText(/يوافق عليه شخص في الإدارة/)).toBeVisible();
  await dialog(page).getByLabel("السبب، وما فيها من ضرر").fill("نصف القطع سليم، والأسعار من السوق");
  await shot(page, "goods-propose");
  await dialog(page).getByRole("button", { name: "أرسله للموافقة" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await page.getByRole("button", { name: "تنتظر الموافقة" }).click();
  await expect(page.getByText("بيع، ينتظر الموافقة").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /^وافق على/ })).toHaveCount(0);
  await page.context().close();
});

test("توافق الإدارة، ويبيعها المحاسب لغير من يعمل عندنا، وللمشتري وصل", async ({ browser }) => {
  const office = await openAs(browser, ADMIN.session, "/company-goods?view=deciding");
  await office
    .getByRole("link", { name: /تنتظر موافقتك.*/ })
    .first()
    .click();
  await expect(office.getByText("14,000", { exact: true })).toBeVisible();
  await expect(office.getByText("نخسر بعد البيع")).toBeVisible();
  await shot(office, "goods-decide");
  // على الهاتف تُفتح في صفحتها
  await office.setViewportSize({ width: 390, height: 844 });
  await office
    .getByRole("link", { name: /تنتظر موافقتك.*/ })
    .first()
    .click();
  await office.waitForURL(/\/company-goods\/\d+$/);
  await expect(office.getByText("نخسر بعد البيع")).toBeVisible();
  await shot(office, "goods-decide-phone", true);
  await office.getByRole("button", { name: /^وافق على بيعها بـ/ }).click();
  await confirm(office, "السعر قريب من السوق");
  await office.context().close();

  const cashier = await openAs(browser, CASHIER.session, "/company-goods?view=doing");
  await cashier.getByRole("button", { name: "سجّل بيعها" }).click();
  await dialog(cashier).getByLabel("اسم المشتري").fill("حيدر كاظم");
  await dialog(cashier).getByLabel("هاتفه").fill(MANAGER.phone);
  await dialog(cashier).getByRole("button", { name: "استلمت الثمن" }).click();
  await expect(dialog(cashier).getByText(/هاتف موظف أو مندوب/)).toBeVisible();
  await shot(cashier, "goods-sell");
  await dialog(cashier).getByLabel("هاتفه").fill("07809998877");
  await dialog(cashier).getByRole("button", { name: "استلمت الثمن" }).click();
  await expect(dialog(cashier)).toHaveCount(0);
  await cashier.getByRole("button", { name: "انتهت" }).click();
  await cashier.getByRole("button", { name: "وصل المشتري" }).click();
  const [receipt] = await Promise.all([
    cashier.waitForEvent("download"),
    dialog(cashier).getByRole("button", { name: /PDF/ }).click(),
  ]);
  expect(receipt.suggestedFilename()).toContain("وصل-بيع");
  await cashier.context().close();
});

test("ما لم يصل المخزن يستلمه، وقضيته تفتح بضاعته", async ({ browser }) => {
  const page = await openAs(browser, MANAGER.session, "/company-goods?view=awaited");
  await page.getByRole("button", { name: "استلمها المخزن" }).click();
  await confirm(page, "وصلت مع السائق، قطعة واحدة");
  await page.getByRole("button", { name: "بلا قرار" }).click();
  await page.getByText("كلفتها وما حدث لها").click();
  await page.getByRole("link", { name: "افتح قضيتها وأدلتها" }).click();
  await page.waitForURL(/\/cases\/\d+$/);
  await page.getByRole("link", { name: "افتح بضاعتها، صارت للشركة" }).click();
  await page.waitForURL(/\/company-goods\/\d+$/);
  await shot(page, "goods-file");
  await page.context().close();
});
