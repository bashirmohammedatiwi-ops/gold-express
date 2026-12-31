import { expect, test } from "@playwright/test";
import { ADMIN } from "./helpers.ts";

test.use({ storageState: ADMIN.session, viewport: { width: 1072, height: 668 } });

test("تركيز لوحة المفاتيح يتبع الشاشة الحالية عند الطي والتنقل بين الشريطين", async ({ page }) => {
  const dir = process.env.PREVIEW44;
  await page.goto("/users/covers");
  const nav = page.getByRole("navigation", { name: "الأقسام", exact: true });
  const pageLink = nav.locator('a[href="/users/covers"]');
  const team = nav.locator('a[href="/users"]').first();
  await expect(pageLink).toHaveAttribute("aria-current", "page");
  await expect(pageLink).toBeInViewport({ ratio: 1 });
  if (dir) {
    await page.waitForLoadState("networkidle");
    await page.screenshot({ path: `${dir}/side44.png` });
  }
  await pageLink.press("Home");
  await expect(nav.getByRole("link").first()).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(nav.getByRole("link").nth(1)).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(nav.getByRole("link").first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(pageLink).toBeFocused();
  await expect(pageLink).toBeInViewport({ ratio: 1 });
  await page.getByRole("button", { name: "اطوِ القائمة" }).click();
  await expect(pageLink).toBeHidden();
  await expect(team).toBeInViewport({ ratio: 1 });
  await team.press("End");
  await expect(nav.getByRole("link").last()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(team).toBeFocused();
  await expect(team.locator("[data-label]")).toBeVisible();
  await page.getByRole("button", { name: "استخدم الشريط العلوي" }).press("Enter");
  await expect(team).toBeFocused();
  await expect(team).toHaveAttribute("aria-current", "location");
  await expect(team).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Home");
  await expect(nav.getByRole("link").first()).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(nav.getByRole("link").nth(1)).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(nav.getByRole("link").first()).toBeFocused();
  await page.keyboard.press("End");
  await expect(nav.getByRole("link").last()).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Escape");
  await expect(team).toBeFocused();
  await page.keyboard.press("ArrowDown");
  const dropdown = page.getByRole("menu");
  await expect(dropdown).toBeVisible();
  if (dir) await page.screenshot({ path: `${dir}/top44.png` });
  await expect(dropdown.getByRole("menuitem", { name: "التغطية المؤقتة" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await page.keyboard.press("Escape");
  await expect(dropdown).toBeHidden();
  await expect(page).toHaveURL(/\/users\/covers$/);
  await page.getByRole("button", { name: "استخدم الشريط الجانبي" }).press("Enter");
  await expect(team).toBeFocused();
  await page.getByRole("button", { name: "افتح القائمة" }).click();
  await expect(pageLink).toBeInViewport({ ratio: 1 });
  await expect(page).toHaveURL(/\/users\/covers$/);
});

test("الرجوع في المتصفح يغلق القائمة المفتوحة فوق الشاشة السابقة", async ({ page }) => {
  await page.goto("/users");
  await page.getByRole("button", { name: "استخدم الشريط العلوي" }).click();
  const team = page.getByRole("button", { name: "شاشات الموظفون", exact: true });
  await team.click();
  await page.getByRole("menuitem", { name: "التغطية المؤقتة" }).click();
  await expect(page).toHaveURL(/\/users\/covers$/);
  await team.click();
  await expect(page.getByRole("menu")).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/users$/);
  await expect(page.getByRole("menu")).toHaveCount(0);
});
