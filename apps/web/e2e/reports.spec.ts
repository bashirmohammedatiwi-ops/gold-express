/** التقارير: من سؤاله إلى تقريره، ومن الرقم إلى ما يعدّه */
import { REPORTS, type ReportName } from "@dahab/shared";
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
    const row = page.getByRole("row", { name: /فرع النجف/ });
    const number = row.getByRole("link").nth(1);
    const count = await number.textContent();
    await number.click();
    await expect(page).toHaveURL(/\/shipments\?atBranchId=\d+&status=/);
    await expect(page.getByRole("status").filter({ hasText: count ?? "" })).toBeVisible();
  });

  test("الأيام والمكان في الرابط، وسطر العدّ يتغير معها", async ({ page }) => {
    await page.goto("/reports/stages");
    await page.getByLabel("الأيام").selectOption("أمس");
    await expect(page).toHaveURL(/from=today-1&to=today-1/);
    await expect(page.getByText(/بيوم حدوثهما، يوم \d/)).toBeVisible();
    await page.getByLabel("الأيام").selectOption("أيام أختارها");
    await page.getByLabel("من يوم").fill("2026-12-01");
    await page.getByLabel("إلى يوم").fill("2026-12-20");
    await expect(page).toHaveURL(/from=2026-12-01&to=2026-12-20/);
    await expect(page.getByText(/من 1 إلى 20 كانون الأول 2026/)).toBeVisible();
    await page.getByLabel("المكان").selectOption({ label: "فرع النجف" });
    await expect(page).toHaveURL(/branchId=7/);
    await expect(page.getByRole("row")).toHaveCount(2);
  });

  test("عمود اليوم في الرسم يفتح ما أُدخل فيه وحده", async ({ page }) => {
    await page.goto("/reports/entered?from=today-29");
    const day = page.getByRole("list").getByRole("link", { name: /^أمس: [1-9]/ });
    const count = (await day.getAttribute("aria-label"))?.split(": ")[1];
    await day.click();
    await expect(page).toHaveURL(/createdFrom=20.*createdTo=20/);
    await expect(page.getByRole("status").filter({ hasText: count ?? "" })).toBeVisible();
  });

  test("التقسيم والصفحة في الرابط، وتغيير السؤال يعيد إلى أول صفحة", async ({ page }) => {
    await page.goto("/reports/outcomes?from=today-29&page=2");
    await page.getByLabel("التقسيم").selectOption("merchant");
    await expect(page).toHaveURL(/by=merchant/);
    await expect(page).not.toHaveURL(/page=/);
    await page.getByLabel("تُعدّ حسب").selectOption("ended");
    await expect(page.getByText(/بيوم تسليمها أو رجوعها إلى تاجرها/)).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "تعذّر تسليمها" })).toHaveCount(0);
  });

  test("تغيير التقسيم لا يعرض أسماء قديمة تحت عنوان جديد", async ({ page }) => {
    for (const name of ["entered", "stuck", "calls", "couriers"]) {
      await page.goto(`/reports/${name}?from=today-29`);
      const picker = page.getByLabel("التقسيم");
      await expect(page.getByRole("table")).toBeVisible();
      const parts = await picker
        .locator("option")
        .evaluateAll((all) => all.map((one) => (one as HTMLOptionElement).value));
      for (const part of parts.toReversed()) {
        await picker.selectOption(part);
        await expect(page.getByRole("heading", title)).toHaveText(
          REPORTS[name as ReportName].label,
        );
        await expect(page.getByRole("table")).toBeVisible();
      }
    }
  });

  test("خريطة العمل: المرحلة تفتح شحناتها، والفرع يفتح خريطته", async ({ page }) => {
    await page.goto("/reports/map");
    const stage = page.getByRole("listitem").filter({ hasText: "المندوب، يسلّمها إلى الزبون" });
    const number = stage.getByRole("link").first();
    const count = await number.textContent();
    await number.click();
    await expect(page).toHaveURL(/\/shipments\?stage=out$/);
    await expect(page.getByRole("status").filter({ hasText: count ?? "" })).toBeVisible();
    await page.goBack();
    await page.getByRole("table").getByRole("link", { name: /فرع/ }).first().click();
    await expect(page).toHaveURL(/branchId=\d+/);
    await expect(page.getByRole("table")).toHaveCount(0);
  });

  test("مندوب واحد: أيامه وفروق نقده", async ({ page }) => {
    await page.goto("/reports/couriers?from=today-29&sort=differences");
    await page.getByRole("table").getByRole("link", { name: /\p{L}/u }).first().click();
    await expect(page).toHaveURL(/courierId=/);
    await expect(page.getByRole("heading", { name: "فروق نقده" })).toBeVisible();
    await shotAll(page, "report-couriers-one");
  });

  for (const [name, { label }] of Object.entries(REPORTS) as [ReportName, { label: string }][]) {
    test(`${label}: يفتح برقمه وجدوله`, async ({ page }) => {
      await page.goto(`/reports/${name}?from=today-29`);
      await expect(page.getByRole("heading", title)).toHaveText(label);
      // الموقف المالي كفتان لا جدول
      const body =
        name === "position"
          ? page.getByRole("heading", { name: "ما علينا" })
          : page.getByRole("table");
      await expect(body).toBeVisible();
      await shotAll(page, `report-${name}`);
    });
  }
});

test.describe("مدير الفرع", () => {
  test.use({ storageState: MANAGER.session });

  test("يرى فرعه، ولا يُسأل عن مكان", async ({ page }) => {
    await page.goto("/reports/stages");
    await expect(page.getByRole("row")).toHaveCount(2);
    await expect(page.getByLabel("المكان")).toHaveCount(0);
  });
});
