import { expect, test } from "@playwright/test";
import { CASHIER, MANAGER } from "./helpers.ts";

test.describe("مهام محاسب الفرع", () => {
  test.use({ storageState: CASHIER.session });
  test("يصل من الاستلام إلى مهام الصندوق والدفعات من دون إظهار الرصيد", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/cash$/);
    const tasks = page.getByRole("navigation", { name: "مهام المحاسب" });
    await expect(tasks.getByRole("link")).toHaveCount(5);
    await expect(tasks).not.toContainText("جارٍ التحديث");
    await expect(tasks).not.toContainText("تعذّر التحديث");
    await expect(tasks).not.toContainText("د.ع");
    for (const [label, path] of [
      ["جرد صندوقي", "/box"],
      ["كشف الصندوق", "/box/statement"],
      ["التوريد والتحويل", "/remit"],
      ["إقفال اليوم", "/branch-days"],
    ] as const) {
      await expect(tasks.getByRole("link", { name: new RegExp(label) })).toHaveAttribute(
        "href",
        path,
      );
    }
    const group = page.getByRole("group", { name: "حالة استلام النقد" });
    const differences = group.getByRole("button", { name: /فروقات/ });
    await differences.click();
    await expect(differences).toHaveAttribute("aria-pressed", "true");
    await page.getByLabel("اسم المندوب أو مندوبه الرئيسي").fill("اسم لا يطابق أي مندوب");
    await page.getByRole("button", { name: "إعادة ضبط القائمة" }).click();
    await expect(group.getByRole("button", { name: /الكل/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByLabel("اسم المندوب أو مندوبه الرئيسي")).toHaveValue("");
    await tasks.getByRole("link", { name: /مستحقات التجار/ }).click();
    await expect(page).toHaveURL(/\/payouts\?view=(review|approve|hand)$/);
  });
  test("تبقى المهام ضمن عرض الهاتف", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto("/cash");
    const tasks = page.getByRole("navigation", { name: "مهام المحاسب" });
    await expect(tasks).toBeVisible();
    await expect(tasks).not.toContainText("جارٍ التحديث");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      360,
    );
  });
});
test.describe("المدير", () => {
  test.use({ storageState: MANAGER.session });
  test("يبقى استلام الفرع للمدير من دون مهام المحاسب الشخصية", async ({ page }) => {
    await page.goto("/cash");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("استلام نقد المندوبين");
    await expect(page.getByRole("navigation", { name: "مهام المحاسب" })).toHaveCount(0);
  });
});
