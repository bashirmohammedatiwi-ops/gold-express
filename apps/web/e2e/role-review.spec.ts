import { expect, test } from "@playwright/test";
import { ADMIN, MANAGER } from "./helpers.ts";

test.describe("مقارنة الأدوار", () => {
  test.use({ storageState: ADMIN.session });

  test("تظهر تبعات الصلاحيات قبل الحفظ وتختفي عند التراجع", async ({ page }) => {
    await page.goto("/settings/roles?role=accountant");
    await expect(page.getByRole("heading", { level: 2, name: "محاسب", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "تعديل", exact: true }).click();
    const editor = page.getByRole("dialog");
    const prices = editor.getByRole("checkbox", { name: "رؤية الأسعار", exact: true });
    const changes = editor.getByRole("heading", { name: "ما سيتغير عند الحفظ" });
    await expect(prices).toBeChecked();
    await prices.uncheck();
    await expect(changes).toBeVisible();
    await expect(editor.getByText(/صلاحيات مسحوبة/)).toBeVisible();
    await prices.check();
    await expect(changes).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "أغلق بلا حفظ" }).click();
    await expect(editor).toHaveCount(0);
    await page.getByRole("button", { name: "دور جديد" }).click();
    await editor.getByRole("checkbox", { name: "رؤية الشحنات", exact: true }).check();
    await expect(editor.getByText(/قد تظهر مبالغ الشحنات/)).toBeVisible();
    await expect(editor.getByText(/للاطلاع فقط/)).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "أغلق بلا حفظ" }).click();
  });

  test("تقارن الإدارة أدوارها الحالية دون حفظ أو تكرار صلاحية مشتركة", async ({ page }) => {
    const writes: string[] = [];
    page.on("request", (request) => {
      if (
        /^\/api\/roles(?:\/|$)/.test(new URL(request.url()).pathname) &&
        !["GET", "HEAD"].includes(request.method())
      ) {
        writes.push(request.method());
      }
    });
    await page.goto("/settings/roles?role=hq_admin");
    await page.getByRole("button", { name: "مقارنة دورين" }).click();
    const first = page.getByRole("combobox", { name: "الدور الأول" });
    const second = page.getByRole("combobox", { name: "الدور الثاني" });
    await expect(first).toHaveValue("hq_admin");
    await expect(second.locator('option[value="hq_admin"]')).toBeDisabled();
    await second.selectOption("branch_manager");
    const table = page.getByRole("table", { name: "فروق الدورين" });
    await expect(table.locator("thead").getByRole("columnheader")).toHaveText([
      "الإدارة العامة فقط",
      "مدير فرع فقط",
    ]);
    const cells = (label: string) =>
      table.locator("tbody").filter({ hasText: label }).getByRole("cell");
    await expect(cells("نطاقات العمل")).toHaveText(["الشركة كلها", "فرع"]);
    const grants = cells("الأدوار التي يمكن منحها");
    await expect(grants.first()).toContainText("مدير فرع");
    await expect(grants.first()).not.toContainText("مشرف عمليات");
    await expect(grants.last()).toHaveText("لا يوجد");
    await expect(cells("الصلاحيات").first()).toContainText("فتح الفروع والأقاليم وإيقافها");
    await expect(cells("الصلاحيات").last()).toContainText("عمل المخزن");
    await expect(table).not.toContainText("دخول لوحة التحكم");
    await page.setViewportSize({ width: 360, height: 740 });
    await first.selectOption("operations");
    await expect(table.locator("thead").getByRole("columnheader").first()).toHaveText(
      "عمليات ومخزن فقط",
    );
    await expect(cells("التحقق بخطوتين")).toHaveText(["اختياري", "إلزامي"]);
    await expect(table).not.toContainText("نطاقات العمل");
    expect(
      await table.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        return rect.left >= 0 && rect.right <= window.innerWidth;
      }),
    ).toBe(true);
    await page.getByRole("button", { name: "إغلاق المقارنة" }).click();
    await expect(table).toHaveCount(0);
    expect(writes).toEqual([]);
  });
});

test.describe("مراجعة مدير الفرع", () => {
  test.use({ storageState: MANAGER.session });
  test("لا تظهر أدوات الإدارة لمدير الفرع", async ({ page }) => {
    await page.goto("/settings/roles");
    await expect(page.getByRole("combobox", { name: "من يستطيع" })).toBeVisible();
    await expect(page.getByRole("button", { name: "مقارنة دورين" })).toHaveCount(0);
  });
});
