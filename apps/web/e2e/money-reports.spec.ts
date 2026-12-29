/** تقارير المال: من المجموع إلى الورقة، والطرفان يتساويان على الشاشة كما في الدفتر */
import { expect, type Page, test } from "@playwright/test";
import { ADMIN, CASHIER, MANAGER, shotAll, showAllDecisions } from "./helpers.ts";

const numberIn = async (page: Page, label: string): Promise<number> => {
  const text = await page.locator("li, p").filter({ hasText: label }).first().innerText();
  return Number(text.replace(label, "").replace(/[^\d-]/g, ""));
};

test.describe("الإدارة", () => {
  test.use({ storageState: ADMIN.session });

  test("الربح: من الفروع إلى تجار الفرع، ثم إلى شحنة واحدة", async ({ page }) => {
    await page.goto("/reports/profits");
    await expect(page.getByText(/بيوم/).first()).toBeVisible();
    await shotAll(page, "profits");
    await page
      .getByRole("row", { name: /فرع النجف/ })
      .getByRole("link")
      // الأول تحت اسم الفرع: كلفة رحلاته في تقريرها
      .nth(1)
      .click();
    await expect(page).toHaveURL(/profits.*branchId=7/);
    await expect(page.getByRole("navigation", { name: "أين أنت" })).toContainText("فرع النجف");
    await shotAll(page, "profits-merchants");
    await page.locator("tbody").getByRole("link").first().click();
    await expect(page).toHaveURL(/merchantId=\d+|noMerchant=true/);
    await shotAll(page, "profits-lines");
    await page.locator('tbody a[href^="/shipments/"]').first().click();
    await expect(page).toHaveURL(/\/shipments\/\d+/);
  });

  test("ربح المحافظات بعد كلفها", async ({ page }) => {
    await page.goto("/reports/profits?by=governorate");
    await expect(page.getByRole("row", { name: /النجف/ })).toBeVisible();
    await shotAll(page, "profits-governorates");
  });

  test("المركز المالي: الطرفان متساويان، والبند يُفتح إلى أصحابه", async ({ page }) => {
    await page.goto("/reports/position");
    await expect(page.getByText(/الطرفان متساويان/)).toBeVisible();
    await shotAll(page, "position");
    const due = page.getByRole("link", { name: /مستحق التجار/ });
    const amount = (await due.innerText()).replace(/[^\d]/g, "");
    await due.click();
    await expect(page).toHaveURL(/item=merchants_due/);
    await expect(page.locator("tfoot")).toBeVisible();
    expect((await page.locator("tfoot").innerText()).replace(/[^\d]/g, "")).toBe(amount);
    await shotAll(page, "position-holders");
    await page.getByRole("link", { name: "المركز المالي", exact: true }).last().click();
    await expect(page.getByText(/الطرفان متساويان/)).toBeVisible();
    await page.getByLabel("آخر يوم").fill("2020-01-01");
    await expect(page.getByText(/كما كان الدفتر آخر 1 كانون الثاني 2020/)).toBeVisible();
    await expect(page.getByText(/الطرفان متساويان/)).toBeVisible();
  });

  test("حساب الفروع: السطر يفتح نقله", async ({ page }) => {
    await page.goto("/reports/settlements");
    await shotAll(page, "settlements");
    await page
      .getByRole("row", { name: /فرع النجف/ })
      .getByRole("link")
      .first()
      .click();
    await expect(page).toHaveURL(/branchId=7/);
    await expect(page.getByRole("columnheader", { name: "الإدارة، مدين" })).toBeVisible();
    await shotAll(page, "settlements-branch");
    await page.locator('tbody a[href^="/remit/"]').first().click();
    await expect(page).toHaveURL(/\/remit\/\d+/);
  });

  test("المصروفات بنداً بنداً، ويوم المصروف غير يوم إدخاله", async ({ page }) => {
    await page.goto("/expenses");
    await expect(page.getByText("كل بند، ما دُفع منه")).toBeVisible();
    await shotAll(page, "expenses");
    await page.getByRole("button", { name: "مصروف جديد" }).click();
    await expect(page.getByLabel("يوم المصروف")).toBeVisible();
    await shotAll(page, "expense-new");
  });
});

test.describe("مدير الفرع", () => {
  test.use({ storageState: MANAGER.session });

  test("رئيسيته: الآن ثلاثة أمور، ثم اليوم، والبقية مطوية", async ({ page }) => {
    await page.goto("/");
    const now = page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: "الآن" }) });
    await expect(now.getByRole("listitem").filter({ visible: true })).toHaveCount(3);
    await expect(page.getByRole("heading", { name: "المحطات" })).toBeHidden();
    await shotAll(page, "branch-home");
    await showAllDecisions(page);
    await page.getByText("المندوبون والمحطات").click();
    await expect(page.getByRole("heading", { name: "المحطات" })).toBeVisible();
    await shotAll(page, "branch-home-open");
  });

  test("كشف الصندوق: كان فيه + دخل − خرج = بقي، والحركة تفتح ورقتها", async ({ page }) => {
    await page.goto("/box/statement");
    await expect(page.locator("tbody tr").first()).toBeVisible();
    await shotAll(page, "box-statement");
    const [opening, came, went] = await Promise.all(
      ["كان فيه", "+ دخل", "− خرج"].map((label) => numberIn(page, label)),
    );
    const left = await numberIn(page, "بقي في الصندوق (د.ع)");
    expect((opening ?? 0) + (came ?? 0) - (went ?? 0)).toBe(left);
    await page.locator("tbody").getByRole("link").first().click();
    await expect(page).not.toHaveURL(/box\/statement/);
  });

  test("أقسام المال ثلاث مجموعات في القائمة", async ({ page }) => {
    await page.goto("/money");
    for (const part of ["كل يوم", "التجار", "المراجعة"]) {
      await expect(page.getByText(part, { exact: true }).first()).toBeVisible();
    }
    await shotAll(page, "money-menu");
  });
});

test.describe("المحاسب", () => {
  test.use({ storageState: CASHIER.session });

  test("يرى صندوقه حتى آخر جرد له، ولا يرى بعده", async ({ page }) => {
    await page.goto("/box/statement");
    await expect(page.getByText(/حتى آخر جرد له|بعد أول جرد له/)).toBeVisible();
    await shotAll(page, "own-statement");
  });
});
