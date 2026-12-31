import { expect, type Page, test } from "@playwright/test";
import { ADMIN } from "./helpers.ts";

test.use({ storageState: ADMIN.session });
async function open(page: Page) {
  await page.goto("/users");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog");
  const field = dialog.getByLabel("اسم الشاشة");
  await expect(field).toBeFocused();
  return { field, dialog, options: dialog.getByRole("option") };
}
test("تتغير أولوية المفضلة بالأسهم واللمس وتبقى بعد إعادة الفتح", async ({ page }) => {
  const { field, dialog, options } = await open(page);
  for (const term of ["تخويل المستخدمين", "تنسيب مؤقت", "كاتب وصولات"]) {
    await field.fill(term);
    await expect(options.first()).toBeVisible();
    await field.press("Alt+p");
    await expect(dialog.getByRole("button", { name: /من المفضلة/ }).first()).toBeVisible();
  }
  await field.fill("");
  await dialog.getByRole("button", { name: "ترتيب المفضلة" }).click();
  await expect(options).toHaveCount(3);
  await expect(options.first()).toHaveAttribute("href", "/settings/roles");
  await field.press("Alt+ArrowDown");
  await expect(options.first()).toHaveAttribute("href", "/users/covers");
  await expect(options.nth(1)).toHaveAttribute("aria-selected", "true");
  const dir = process.env.PREVIEW44;
  if (dir) await page.screenshot({ path: `${dir}/organize44.png` });
  await page.setViewportSize({ width: 360, height: 780 });
  await dialog.getByRole("button", { name: /^قدّم/ }).last().click();
  await expect(options.nth(1)).toHaveAttribute("href", "/shipments/entry");
  expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await page.keyboard.press("Escape");
  await page.goto("/menu");
  const pins = page.getByRole("navigation", { name: "شاشاتي المفضلة" });
  await expect(pins).toBeVisible();
  await expect(pins.getByRole("link").first()).toHaveAttribute("href", "/users/covers");
  if (dir) await page.screenshot({ path: `${dir}/phone44.png` });
  await page.getByRole("button", { name: "استخدم الشريط العلوي" }).click();
  await expect(page.getByRole("button", { name: "استخدم الشريط الجانبي" })).toBeVisible();
  await expect(pins).toHaveCount(1);
  await expect(pins.getByRole("link").nth(1)).toHaveAttribute("href", "/shipments/entry");
});
test("تظهر شاشة الموظفين لقارئها دون أدوات الإدارة ولا تتبدل مواضع المفضلة المحجوبة", async ({
  page,
}) => {
  await page.route("**/api/auth/me", async (route) => {
    const response = await route.fetch();
    const me = await response.json();
    await route.fulfill({
      response,
      json: { ...me, user: { ...me.user, permissions: ["dashboard.use", "users.read"] } },
    });
  });
  const { field, dialog, options } = await open(page);
  await field.fill("تنسيب مؤقت");
  await expect(options.first()).toHaveAttribute("href", "/users/covers");
  await field.press("Alt+p");
  await page.keyboard.press("Escape");
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("staff-favorites:"));
    if (!key) throw new Error("لم تُحفظ المفضلة");
    localStorage.setItem(key, JSON.stringify(["/users/covers", "/settings/roles", "/users"]));
  });
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.keyboard.press("Control+k");
  await dialog.getByRole("button", { name: "ترتيب المفضلة" }).click();
  await expect(options).toHaveCount(2);
  await field.press("Alt+ArrowDown");
  await expect(options.first()).toHaveAttribute("href", "/users");
  expect(
    await page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) => k.startsWith("staff-favorites:"));
      return key && JSON.parse(localStorage.getItem(key) ?? "[]");
    }),
  ).toEqual(["/users", "/settings/roles", "/users/covers"]);
  await field.fill("تخويل المستخدمين");
  await expect(options).toHaveCount(0);
});
