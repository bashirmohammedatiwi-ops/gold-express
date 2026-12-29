import { expect, test } from "@playwright/test";
import { MANAGER, shotAll } from "./helpers.ts";

const HEAD = "رقم الوصل,الاسم,الموبايل,المحافظة,المنطقة,العنوان,المبلغ";

test.describe("مدير الفرع", () => {
  test.use({ storageState: MANAGER.session });

  test("يرفع ملف تاجر، ويصحح سطراً في مكانه، ثم ينشئ شحناته", async ({ page }) => {
    const phone = `0773${String(Date.now()).slice(-7)}`;
    const line = (order: string, over: { phone?: string; amount?: string } = {}) =>
      [
        ...[
          `${phone.slice(-5)}-${order}`,
          `زبون ${order}`,
          over.phone ?? `${phone.slice(0, 10)}${order}`,
        ],
        ...["النجف", "حي السلام", "قرب المدرسة", over.amount ?? "45000"],
      ].join(",");
    await page.goto("/shipments/files");
    await page.getByLabel("التاجر", { exact: true }).fill("عطور الشرق");
    await page.getByRole("button", { name: "عطور الشرق النجف" }).click();
    await page.getByLabel("ملف الشحنات", { exact: true }).setInputFiles({
      name: "طلبات اليوم.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        [HEAD, line("1"), line("2", { amount: "" }), line("3", { phone: "077" })].join("\n"),
      ),
    });
    await page.waitForURL(/\/shipments\/files\/\d+$/);
    await expect(page.getByRole("heading", { level: 1, name: "طلبات اليوم.csv" })).toBeVisible();
    await expect(page.getByRole("button", { name: "مرفوضة: 2" })).toBeVisible();
    await expect(page.getByText("المبلغ فارغ")).toBeVisible();
    await shotAll(page, "upload-file");

    await page.getByRole("button", { name: "صحّح السطر 3" }).click();
    const form = page.getByRole("form", { name: "تصحيح السطر 3" });
    await expect(form.getByLabel("اسم الزبون")).toHaveValue("زبون 2");
    await shotAll(page, "upload-fix");
    await form.getByLabel("المبلغ", { exact: true }).fill("30000");
    await form.getByLabel("المبلغ", { exact: true }).press("Enter");
    await expect(page.getByRole("button", { name: "مرفوضة: 1" })).toBeVisible();

    await page.getByRole("button", { name: "أنشئ شحنتين" }).click();
    await expect(page.getByRole("button", { name: "أُنشئت: 2" })).toBeVisible();
    await page.getByRole("button", { name: "أُنشئت: 2" }).click();
    await expect(page.getByText("صُحح هنا")).toBeVisible();
    await expect(page.getByRole("link", { name: "اطبع ملصقات المعروض: 2" })).toBeVisible();
    await shotAll(page, "upload-created");

    await page.getByRole("link", { name: "رجوع إلى الملفات" }).click();
    await expect(page.locator("tbody tr").first()).toContainText("طلبات اليوم.csv");
    await shotAll(page, "upload-log");
  });
});
