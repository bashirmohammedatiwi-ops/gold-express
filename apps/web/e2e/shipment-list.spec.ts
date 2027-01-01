import { expect, test } from "@playwright/test";
import { MANAGER, shot } from "./helpers.ts";

test.use({ storageState: MANAGER.session });

test("جملة تُكتب كما تُقال تصير شروطاً، وكل شرط يُلغى وحده", async ({ page }) => {
  await page.goto("/shipments");
  const search = page.getByLabel("البحث عن شحنة");
  await search.fill("راجعة النجف");
  const results = page.getByRole("region", { name: "أول النتائج" });
  await expect(results.getByText("راجعة إلى التاجر")).toBeVisible();
  await shot(page, "shipments-sentence");
  await search.press("Enter");
  await expect(page).toHaveURL(/direction=return/);
  await expect(page.getByRole("button", { name: "ألغِ الشرط: موجودة في فرع النجف" })).toBeVisible();
  await expect(page.getByRole("status")).toContainText(/شحن/);
  await shot(page, "shipments-conditions");

  await page.getByRole("button", { name: "ألغِ الشرط: موجودة في فرع النجف" }).click();
  await expect(page).not.toHaveURL(/atBranchId/);
  await expect(page.getByRole("button", { name: "راجعة لم تصل التاجر" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("فتح شحنة ثم الرجوع بزر الشاشة يبقي الشروط كما تركها", async ({ page }) => {
  await page.goto("/shipments?status=at_warehouse");
  const condition = page.getByRole("button", { name: /^ألغِ الشرط/ });
  await expect(condition.first()).toBeVisible();
  const asked = new URL(page.url()).search;
  await page.locator("tbody a[href^='/shipments/']").first().click();
  await page.getByRole("link", { name: "رجوع إلى الشحنات" }).click();
  await expect.poll(() => new URL(page.url()).search).toBe(asked);
  await expect(condition.first()).toBeVisible();
});

test("أعمدة المال وبحث محفوظ يعودان معاً بضغطة", async ({ page }) => {
  await page.goto("/shipments");
  await page.getByRole("button", { name: "أضف شرطاً" }).click();
  const conditions = page.getByRole("dialog");
  await conditions.getByLabel("أُضيفت").selectOption("آخر 7 أيام");
  await conditions.getByLabel("المبلغ من", { exact: true }).fill("20000");
  await shot(page, "shipments-conditions-dialog");
  await conditions.getByRole("button", { name: "اعرضها" }).click();
  await expect(page).toHaveURL(/createdFrom=today-6/);
  await expect(page).toHaveURL(/minAmount=20000/);

  await page.getByRole("button", { name: "الأعمدة" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "للمال" }).click();
  await shot(page, "shipments-columns-dialog");
  await page.getByRole("dialog").getByRole("button", { name: "اعرضها" }).click();
  await expect(page.getByRole("columnheader", { name: "للتاجر (د.ع)" })).toBeVisible();
  await shot(page, "shipments-money-columns");

  await page.getByRole("button", { name: "احفظ هذا البحث" }).click();
  await page.getByRole("dialog").getByLabel("اسمه").fill("مال الأسبوع");
  await page.getByRole("dialog").getByRole("button", { name: "احفظه" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await page.getByRole("button", { name: "الكل", exact: true }).click();
  await expect(page).not.toHaveURL(/createdFrom/);
  await page.reload();
  await page.getByRole("button", { name: "مال الأسبوع" }).click();
  await expect(page).toHaveURL(/createdFrom=today-6/);
  await expect(page.getByRole("columnheader", { name: "للتاجر (د.ع)" })).toBeVisible();
  await page.getByRole("button", { name: "احذفه من المحفوظة" }).click();
  await expect(page.getByRole("button", { name: "مال الأسبوع" })).toHaveCount(0);
});
