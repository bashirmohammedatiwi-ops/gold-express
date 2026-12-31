import { expect, test } from "@playwright/test";
import { ADMIN } from "./helpers.ts";

test.use({ storageState: ADMIN.session });

test("تصفية صلاحيات الدور تترك الاختيارات المخفية سليمة وتسمح بمراجعة التغيير والتراجع عنه", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/settings/roles?role=accountant");
  await expect(page.getByRole("heading", { level: 2, name: "محاسب", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "تعديل", exact: true }).click();
  const dialog = page.getByRole("dialog");
  const search = dialog.getByRole("searchbox", { name: "بحث في الصلاحيات" });
  const prices = dialog.getByRole("checkbox", { name: "رؤية الأسعار", exact: true });
  const changes = dialog.getByRole("button", { name: /^التعديلات/ });
  const writes: string[] = [];
  await page.route("**/api/roles/**", async (route) => {
    if (route.request().method() === "GET") return route.continue();
    writes.push(route.request().method());
    return route.abort();
  });
  await search.fill("الاسْعار رؤيه");
  await search.press("Enter");
  await dialog.getByRole("button", { name: /^الممنوحة/ }).click();
  await expect(prices).toBeChecked();
  await prices.click();
  await expect(prices).toHaveCount(0);
  await dialog.getByRole("button", { name: /^غير الممنوحة/ }).click();
  await expect(prices).not.toBeChecked();
  await search.fill("system.manage");
  await dialog.getByRole("button", { name: /^الكل/ }).click();
  await expect(dialog.getByText("لا توجد صلاحيات مطابقة.")).toBeVisible();
  await dialog.getByRole("button", { name: "مسح التصفية" }).click();
  await changes.click();
  await expect(dialog.getByText("ستُسحب")).toBeVisible();
  await expect(prices).not.toBeChecked();
  await prices.click();
  await expect(dialog.getByText("لم تتغير صلاحيات الدور.")).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "ما سيتغير عند الحفظ" })).toHaveCount(0);
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(writes).toEqual([]);
});

test("الصلاحية الحساسة تُبقي التحقق إلزامياً حين تُخفى بالبحث", async ({ page }) => {
  await page.goto("/settings/roles");
  await page.getByRole("button", { name: "دور جديد" }).click();
  const dialog = page.getByRole("dialog");
  const search = dialog.getByRole("searchbox", { name: "بحث في الصلاحيات" });
  const mfa = dialog.getByRole("checkbox", { name: /^التحقق بخطوتين إلزامي/ });
  await dialog.getByRole("button", { name: /^الحساسة/ }).click();
  await search.fill("audit.read");
  await dialog.getByRole("checkbox", { name: "سجل التغييرات" }).check();
  await search.fill("dashboard.use");
  await expect(mfa).toBeDisabled();
  await expect(mfa).toBeChecked();
  await dialog.getByRole("button", { name: "مسح التصفية" }).click();
  await expect(dialog.getByRole("checkbox", { name: "دخول لوحة التحكم" })).toBeChecked();
  await dialog.getByRole("checkbox", { name: "سجل التغييرات" }).uncheck();
  await expect(mfa).toBeEnabled();
  await expect(mfa).not.toBeChecked();
});
