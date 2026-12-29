import { expect, type Page, test } from "@playwright/test";
import { ADMIN, CASHIER, enterPassword, MANAGER, shot } from "./helpers.ts";

const SUPERVISOR_PHONE = "07700000009";
const dialog = (page: Page) => page.getByRole("dialog");

test.describe("الإدارة العامة", () => {
  test.use({ storageState: ADMIN.session });

  test("القرار مبلغ وأقساط، والقسط لا يتجاوز خُمس الأجر", async ({ page }) => {
    await page.goto("/charges");
    await shot(page, "charges");
    await page.getByRole("link", { name: /ينتظر القرار الأول/ }).click();
    await expect(page.getByText("60,000")).toBeVisible();
    await shot(page, "charge-deciding");
    await page.getByRole("button", { name: "قرّر المبلغ والأقساط" }).click();
    await dialog(page).getByLabel("كم يتحمل، د.ع").fill("30000");
    await dialog(page).getByLabel("أجره في الشهر، د.ع").fill("50000");
    await dialog(page).getByLabel("القسط في الشهر، د.ع").fill("15000");
    await dialog(page).getByLabel("السبب، كما سيقرؤه").fill("الغطاء مكسور منذ أسبوع ولم يبلّغ عنه");
    await dialog(page).getByRole("button", { name: "أؤكد القرار" }).click();
    await expect(dialog(page).getByText(/أقصى قسط له في الشهر 10,000/)).toBeVisible();
    await dialog(page).getByLabel("القسط في الشهر، د.ع").fill("10000");
    await expect(dialog(page).getByText(/يسدده في 3 أشهر/)).toBeVisible();
    await shot(page, "charge-plan");
    await dialog(page).getByRole("button", { name: "أؤكد القرار" }).click();
    await expect(page.getByText("له أن يعترض", { exact: true })).toBeVisible();
    // من قرر لا يسجل موافقته
    await expect(page.getByRole("button", { name: "وافق على السداد" })).toHaveCount(0);
  });
});

test("من نُسبت إليه الخسارة يرى السبب ويرد", async ({ page }) => {
  await enterPassword(page, SUPERVISOR_PHONE);
  await page.getByRole("link", { name: /نُسبت إليك خسارة/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("خصم مقترح عليك");
  await shot(page, "charge-mine");
  await page.getByRole("button", { name: "اكتب ردي" }).click();
  await dialog(page).getByLabel("ردّك على ما نُسب إليك").fill("استلمته مفتوحاً من المحطة، وكتبت ذلك");
  await dialog(page).getByRole("button", { name: "احفظ الرد" }).click();
  await expect(page.getByText("ينتظر القرار الأول", { exact: true })).toBeVisible();
});

test.describe("المحاسب", () => {
  test.use({ storageState: CASHIER.session });

  test("يستلم قسطاً فينقص المتبقي", async ({ page }) => {
    await page.goto("/charges?view=paying");
    await page.getByRole("link", { name: /يسدد أقساطه/ }).click();
    await expect(page.getByText("30,000")).toBeVisible();
    await page.getByRole("button", { name: "دفع نقداً" }).click();
    await expect(dialog(page).getByLabel("المبلغ، د.ع")).toHaveValue("15000");
    await shot(page, "charge-pay");
    await dialog(page).getByRole("button", { name: "أؤكد" }).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.getByText("بقي على").locator("..")).toContainText("15,000");
  });
});

test.describe("مدير الفرع", () => {
  test.use({ storageState: MANAGER.session });

  test("نقص النقد يبدأ منه الخصم، ثم ينتظر رد صاحبه", async ({ page }) => {
    await page.goto("/cases");
    await page
      .getByRole("link", { name: /نقص في النقد/ })
      .first()
      .click();
    await page.getByRole("button", { name: "اقترح خصماً على موظف" }).click();
    await dialog(page).getByLabel("ماذا ثبت عليه؟").selectOption({ label: "إهمال جسيم" });
    await dialog(page)
      .getByLabel("ما حدث، ودليله")
      .fill("نسي حقيبة النقد في المقهى، وشهد عليه زميله");
    await shot(page, "charge-open");
    await dialog(page).getByRole("button", { name: "أبلغه بالسبب" }).click();
    await expect(page.getByText("ينتظر رده", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "تتحمله الشركة" })).toHaveCount(0);
    await shot(page, "charge-in-case", true);
  });
});
