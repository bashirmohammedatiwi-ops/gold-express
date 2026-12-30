import { expect, test } from "@playwright/test";
import { ADMIN, CASHIER, MANAGER, shot, showAllDecisions } from "./helpers.ts";

test.describe("الإدارة", () => {
  test.use({ storageState: ADMIN.session });

  test("القائمة الطويلة تُجهَّز في الخلفية ثم تُفتح من ملفاتي", async ({ page }) => {
    await page.goto("/shipments");
    await page.getByRole("button", { name: "تنزيل Excel أو PDF" }).click();
    const dialog = page.getByRole("dialog");
    await shot(page, "download");
    await dialog.getByRole("button", { name: /Excel/ }).click();
    await expect(dialog.getByText("الملف جاهز")).toBeVisible({ timeout: 30_000 });
    await shot(page, "download-ready");
    await dialog.getByRole("link", { name: "ملفاتي" }).click();
    const file = page.waitForEvent("download");
    await page.getByRole("button", { name: "افتح" }).first().click();
    expect((await file).suggestedFilename()).toMatch(/^الشحنات-\d{4}-\d\d-\d\d\.xlsx$/);
  });

  test("الهواتف الكاملة لا تخرج بلا سبب مكتوب", async ({ page }) => {
    // نختار رقم شحنة موجودة فعلاً، فالبحث بجزء من الهاتف لا يطابق رقماً كاملاً.
    const response = await page.request.get("/api/shipments");
    expect(response.ok()).toBe(true);
    const { items } = await response.json();
    const number = items[0]?.number;
    expect(number).toMatch(/^\d+$/);
    await page.goto(`/shipments?q=${encodeURIComponent(number)}`);
    await expect(page.locator("tbody")).toContainText(number);
    await page.getByRole("button", { name: "تنزيل Excel أو PDF" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel(/هواتف الزبائن كاملة/).check();
    await expect(dialog.getByRole("button", { name: /Excel/ })).toBeDisabled();
    await dialog.getByLabel("لماذا تحتاجها كاملة؟").fill("تبليغ الزبائن بتأخير الطريق");
    await shot(page, "download-phones");
    await expect(dialog.getByRole("button", { name: /Excel/ })).toBeEnabled();
  });
});

test("المحاسب وصل حده، ومديره يوافق على ملفه", async ({ browser }) => {
  const manager = await browser.newPage({ storageState: MANAGER.session });
  await manager.goto("/");
  await showAllDecisions(manager);
  await expect(manager.getByText("تنزيل فوق حد اليوم ينتظر موافقتك: 1")).toBeVisible();
  await manager.goto("/files");
  await shot(manager, "files-approve");
  await manager.getByRole("button", { name: "وافق" }).click();
  await expect(manager.getByText("تنزيل ينتظر موافقتك")).toBeHidden();

  const cashier = await browser.newPage({ storageState: CASHIER.session });
  await cashier.goto("/files");
  await expect(cashier.getByRole("button", { name: "افتح" })).toBeVisible({ timeout: 30_000 });
  await shot(cashier, "files");
  await manager.close();
  await cashier.close();
});
