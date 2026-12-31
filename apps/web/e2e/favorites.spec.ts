import { expect, test } from "@playwright/test";
import { ADMIN } from "./helpers.ts";

test.use({ storageState: ADMIN.session });
test("تتبع المفضلة المستخدم بين الشريطين وتتجاهل الوجهات غير المعروفة", async ({ page }) => {
  await page.goto("/");
  const open = page.getByRole("button", { name: /اذهب إلى شاشة/ }).first();
  await open.click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("اسم الشاشة").fill("الشحنات");
  const first = dialog.getByRole("option").first();
  await expect(first).toBeVisible();
  const href = await first.getAttribute("href");
  await dialog
    .getByRole("button", { name: /إلى المفضلة/ })
    .first()
    .click();
  await page.keyboard.press("Escape");
  const favorites = page.getByRole("navigation", { name: "شاشاتي المفضلة" });
  const links = favorites.getByRole("link");
  await expect(links).toHaveAttribute("href", href ?? "");
  await page.getByRole("button", { name: "استخدم الشريط العلوي" }).click();
  await expect(page.getByRole("button", { name: "استخدم الشريط الجانبي" })).toBeVisible();
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("staff-favorites:"));
    if (!key) throw new Error("لم تحفظ المفضلة");
    const saved = JSON.parse(localStorage.getItem(key) ?? "[]");
    localStorage.setItem(key, JSON.stringify([...saved, ...saved, "/unknown-screen", null]));
  });
  await page.reload();
  await expect(links).toHaveCount(1);
  await expect(links).toHaveAttribute("href", href ?? "");
  await page.keyboard.press("Control+k");
  await dialog
    .getByRole("button", { name: /من المفضلة/ })
    .first()
    .click();
  await page.keyboard.press("Escape");
  await expect(favorites).toHaveCount(0);
});

test("تثبيت نتيجة باللمس يبقيها محددة لزر الإدخال", async ({ page }) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: /اذهب إلى شاشة/ })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  const search = dialog.getByLabel("اسم الشاشة");
  await search.fill("الشحنات");
  const second = dialog.getByRole("option").nth(1);
  await expect(second).toBeVisible();
  const href = await second.getAttribute("href");
  if (!href) throw new Error("رابط النتيجة مفقود");
  await dialog
    .getByRole("button", { name: /إلى المفضلة/ })
    .nth(1)
    .click();
  await expect(second).toHaveAttribute("aria-selected", "true");
  await expect(search).toBeFocused();
  await search.press("Enter");
  await expect(page).toHaveURL(href);
});
