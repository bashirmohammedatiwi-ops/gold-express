/** التقارير: من سؤاله إلى تقريره، ومن الرقم إلى ما يعدّه */
import { expect, test } from "@playwright/test";
import { ADMIN, MANAGER, openSection, shotAll } from "./helpers.ts";

const title = { level: 1 } as const;

test.describe("الإدارة", () => {
  test.use({ storageState: ADMIN.session });

  test("السؤال يفتح تقريره، والرقم يفتح شحناته وحدها", async ({ page }) => {
    await page.goto("/account");
    await openSection(page, "التقارير");
    await expect(page.getByRole("heading", title)).toHaveText("التقارير");
    await shotAll(page, "reports");
    await page
      .getByRole("main")
      .getByRole("link", { name: /الفروع والمراحل/ })
      .click();
    await expect(page.getByText(/المراحل حال الشحنات الآن/)).toBeVisible();
    await shotAll(page, "report-stages");
    const row = page.getByRole("row", { name: /فرع النجف/ });
    const number = row.getByRole("link").nth(1);
    const count = await number.textContent();
    await number.click();
    await expect(page).toHaveURL(/\/shipments\?atBranchId=\d+&status=/);
    await expect(page.getByRole("status")).toContainText(count ?? "");
  });

  test("الأيام والمكان في الرابط، وسطر العدّ يتغير معها", async ({ page }) => {
    await page.goto("/reports/stages");
    await page.getByLabel("الأيام").selectOption("أمس");
    await expect(page).toHaveURL(/from=today-1&to=today-1/);
    await expect(page.getByText(/بيوم حدوثهما، يوم \d/)).toBeVisible();
    await page.getByLabel("الأيام").selectOption("أيام أختارها");
    await page.getByLabel("من يوم").fill("2026-12-01");
    await expect(page).toHaveURL(/from=2026-12-01/);
    await expect(page.getByText(/من 1 كانون الأول 2026/)).toBeVisible();
    await page.getByLabel("المكان").selectOption({ label: "فرع النجف" });
    await expect(page).toHaveURL(/branchId=7/);
    await expect(page.getByRole("row")).toHaveCount(2);
  });
});

test.describe("مدير الفرع", () => {
  test.use({ storageState: MANAGER.session });

  test("يرى فرعه، ولا يُسأل عن مكان", async ({ page }) => {
    await page.goto("/reports/stages");
    await expect(page.getByRole("row")).toHaveCount(2);
    await expect(page.getByLabel("المكان")).toHaveCount(0);
  });
});
