import { expect, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });

test("شرح العمل يطابق الشاشة ويبيّن إجراءات الاستعادة والتصفية على الهاتف", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  for (const [path, guidance] of [
    ["/shipments/entry", "تحقّق من حفظ الوصل"],
    ["/shipments", "في المخزن منذ أكثر من ٢٥ ساعة"],
    ["/dispatch/areas", "التنزيل يتبع الموقع ونوع النقص"],
    ["/store", "الوارد الذي ينتظر إغلاق المطابقة"],
    ["/users", "بانتظار تفعيل الخطوتين"],
    ["/users/covers", "تنتهي تغطية كل فرع على حدة"],
    ["/menu", "ترتيب المفضلة"],
  ] as const) {
    await page.goto(path);
    await page.getByRole("button", { name: "شرح الشاشة" }).click();
    const help = page.getByRole("dialog", { name: "شرح الشاشة" });
    await expect(help, path).toContainText(guidance);
    await expect(help.getByRole("listitem")).toHaveCount(3);
    expect(
      await help.evaluate((node) => node.scrollWidth - node.clientWidth),
      path,
    ).toBeLessThanOrEqual(1);
    await page.keyboard.press("Escape");
    await expect(help).toBeHidden();
  }
});
