import { expect, type Page, test } from "@playwright/test";
import { enterPassword, MANAGER, openSection, SUPPORT_PHONE, shot } from "./helpers.ts";

// المدير يفتح ما بقي في القائمة بعد أن أعادها الموظف
test.describe.configure({ mode: "serial" });

const say = (page: Page, answer: string) => page.getByRole("button", { name: answer }).click();
const callNow = (page: Page) => page.getByRole("link", { name: /^اتصل/ }).first().click();

test("المتابعة: المندوب الواقف أولاً، وكل نتيجة تفتح المهمة التالية", async ({ page }) => {
  await enterPassword(page, SUPPORT_PHONE);
  await expect(page).toHaveURL(/follow-ups\/task$/);
  await shot(page, "follow-start");
  await say(page, "خذ المهمة التالية");
  const title = page.getByRole("heading", { level: 1 });
  await expect(title).toHaveText("المندوب ينتظر عند الزبون");
  await expect(page.getByText("ماذا قال؟")).toHaveCount(0);

  await callNow(page);
  await shot(page, "follow-called");
  await say(page, "ثبّت موعداً");
  await say(page, "غداً");
  await expect(page.getByRole("status")).toContainText("حُفظ: ثبّت موعداً");
  await expect(title).not.toHaveText("المندوب ينتظر عند الزبون");

  // السعر غير المتفق عليه يقرره التاجر، والمهمة تبقى مع الموظف نفسه
  await callNow(page);
  await say(page, "رفض");
  await shot(page, "follow-refused");
  await say(page, "السبب منا أو من التاجر");
  await expect(page.getByText("القرار للتاجر")).toBeVisible();
  await callNow(page);
  await say(page, "يريدها راجعة");
  await shot(page, "follow-return");
  await say(page, "أكّد أنها راجعة إلى التاجر");
  await expect(page.getByText("القرار للتاجر")).toHaveCount(0);

  await page.getByText("الشحنة والاتصالات السابقة").click();
  await shot(page, "follow-details", true);
  await say(page, "أعدها إلى القائمة");
  await expect(page.getByRole("button", { name: "خذ المهمة التالية" })).toBeVisible();
});

test.describe("المدير", () => {
  test.use({ storageState: MANAGER.session });

  test("يرى ما ينتظر ومن يعمل، ويطلب اتصالاً من صفحة الشحنة", async ({ page }) => {
    await page.goto("/");
    await openSection(page, "المشاكل");
    await page.getByRole("link", { name: "المتابعة" }).click();
    await expect(page.getByRole("heading", { name: "الفريق اليوم" })).toBeVisible();
    await shot(page, "follow-board", true);
    await page.getByRole("listitem").filter({ hasText: "، مع " }).getByRole("link").first().click();
    await page.getByRole("button", { name: "المندوب عند الزبون، اطلب اتصالاً" }).click();
    await page.getByLabel("ماذا يحتاج المندوب؟").fill("الباب مقفل ولا يرد");
    await page.getByRole("button", { name: "اطلب الاتصال" }).click();
    await page.getByRole("button", { name: "سجّل اتصالاً" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("ماذا قال؟").selectOption({ label: "أوضح العنوان" });
    await dialog.getByLabel("العنوان كما قاله").fill("خلف المدرسة");
    await dialog.getByRole("button", { name: "احفظ" }).click();
    await expect(page.getByText("اتصال بالزبون: أوضح العنوان")).toBeVisible();
  });
});
