import type { Overview } from "@dahab/shared";
import { expect, test } from "@playwright/test";
import { ADMIN, MANAGER, shotAll } from "./helpers.ts";

test.describe("رئيسية الإدارة", () => {
  test.use({ storageState: ADMIN.session });

  test("يقتصر العرض على الأولوية المختارة ثم يعود إلى كل البنود", async ({ page }) => {
    await page.route(/\/api\/overview(?:\?.*)?$/, async (route) => {
      const response = await route.fetch();
      const data = await response.json();
      await route.fulfill({
        response,
        json: { ...data, now: { ...data.now, late: 5, needsArea: 3 } },
      });
    });
    await page.goto("/");
    const links = page.getByRole("navigation", { name: "اختصارات العمل" });
    await expect(links.getByRole("link", { name: "الفروع" })).toHaveAttribute("href", "/branches");
    const priorities = page.getByRole("group", { name: "حسب الأولوية" });
    const urgent = priorities.getByRole("button", { name: /^عاجلة/ });
    const all = priorities.getByRole("button", { name: /^الكل/ });
    await expect(all).toHaveAttribute("aria-pressed", "true");
    await urgent.click();
    await expect(urgent).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator('main a[href="/shipments?late=true"]').first()).toBeVisible();
    await expect(page.locator('main a[href="/shipments?needsArea=true&open=true"]')).toHaveCount(0);
    await priorities.getByRole("button", { name: /^تحتاج متابعة/ }).click();
    const area = page.locator('main a[href="/shipments?needsArea=true&open=true"]').first();
    await expect(area).toBeAttached();
    if (!(await area.isVisible()))
      await page.locator("main summary").filter({ hasText: "ينتظر أيضاً" }).first().click();
    await expect(area).toBeVisible();
    await expect(page.getByText(/^شحنات بلا حركة منذ أكثر من يوم/)).toHaveCount(0);
    await all.click();
    await expect(all).toHaveAttribute("aria-pressed", "true");
    await shotAll(page, "home-priorities", priorities);
  });
});

test.describe("رئيسية الفرع", () => {
  test.use({ storageState: MANAGER.session });

  test("تظهر اختصارات عمل الفرع دون إدارة الفروع على الهاتف", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto("/");
    const links = page.getByRole("navigation", { name: "اختصارات العمل" });
    await expect(links).toBeVisible();
    await expect(links.locator('a[href="/branches"]')).toHaveCount(0);
    await expect(links.locator('a[href="/ledger-checks"]')).toHaveCount(0);
    expect(await links.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
      true,
    );
    await links.getByRole("link", { name: "التوزيع" }).click();
    await expect(page).toHaveURL(/\/dispatch(?:\?|$)/);
  });

  test("فرع بلا مندوب: أول ما يراه مديره أن يضيف من يعمل معه", async ({ page }) => {
    await page.route(/\/api\/overview(\?|$)/, async (route) => {
      const response = await route.fetch();
      const data: Overview = await response.json();
      if (data.team) data.team.couriers = 0;
      await route.fulfill({ response, json: data });
    });
    await page.goto("/");
    await page.getByText(/^ينتظر أيضاً/).click();
    const row = page.getByRole("listitem").filter({ hasText: "لا مندوب في الفرع بعد" });
    await row.getByRole("link", { name: "أضفهم" }).click();
    await expect(page).toHaveURL(/\/users\?branchId=\d+$/);
  });
});
