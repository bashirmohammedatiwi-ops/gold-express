import type { Me, Permission } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });

async function role(page: Page, permissions: Permission[]) {
  const me: Me = await (await page.request.get("/api/auth/me")).json();
  await page.route("**/api/auth/me", (r) =>
    r.fulfill({
      json: {
        ...me,
        user: {
          ...me.user,
          role: "custom_89",
          roleLabel: "دور مخصص",
          permissions: ["dashboard.use", ...permissions],
        },
      },
    }),
  );
  const paths: string[] = [];
  page.on("request", (request) => paths.push(new URL(request.url()).pathname));
  return paths;
}

for (const width of [1440, 360]) {
  test(`الدعم وحده يجد التذاكر والرسائل دون صلاحية الشحنات ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 960 });
    const paths = await role(page, ["tickets.work"]);
    await page.route("**/api/ticket-counts*", (route) =>
      route.fulfill({
        json: {
          views: { mine: 3, open: 4, waiting: 0, in_case: 0, bad: 0, closed: 0 },
          late: 0,
          rated: { good: 0, bad: 0 },
        },
      }),
    );
    await page.route(/\/api\/tickets(?:\?|$)/, (r) =>
      r.fulfill({ json: { items: [], nextCursor: null } }),
    );
    await page.goto("/menu");
    const menu = page.getByRole("navigation", { name: "كل الأقسام" });
    const support = menu.locator("section").filter({ hasText: "الدعم والرسائل" });
    await expect(support).toBeVisible();
    for (const href of ["/tickets", "/messages", "/support"])
      await expect(support.locator(`ul a[href="${href}"]`)).toHaveCount(1);
    await expect(
      menu.locator(
        'a[href="/cases"], a[href="/shipments"], a[href="/follow-ups"], a[href="/users"]',
      ),
    ).toHaveCount(0);
    await expect(page.getByLabel("البحث عن شحنة", { exact: true })).toHaveCount(0);
    await expect(support).toContainText("ينتظرك 3");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    if (process.env.PREVIEW89)
      await page.screenshot({
        path: `${process.env.PREVIEW89}/${width === 360 ? "phone" : "desktop"}Access89.png`,
      });
    await support.locator('a[href="/tickets"]').click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("تذاكر الدعم");
    await expect.poll(() => paths.includes("/api/tickets")).toBe(true);
    expect(paths.filter((p) => /^\/api\/(cases|case-counts|shipments)(\/|$)/.test(p))).toEqual([]);
    await page.goto("/tickets/assistant");
    await expect(page.getByText("هذه الشاشة ليست من صلاحيتك")).toBeVisible();
    expect(paths).not.toContain("/api/assistant/reviews");
  });
}

test("قراءة الفرع لا تفتح تعديله أو إغلاقه أو تفاصيل عمل آخر برابط مباشر", async ({ page }) => {
  const paths = await role(page, ["branches.read"]);
  await page.goto("/menu");
  const menu = page.getByRole("navigation", { name: "كل الأقسام" });
  await expect(menu.locator('a[href="/reports"]')).toHaveCount(0);
  await menu.locator('a[href="/settings"]').first().click();
  await expect(page.locator('main a[href="/settings/areas"]')).toBeVisible();
  await expect(page.locator('main a[href="/settings/roles"]')).toHaveCount(0);
  for (const path of [
    "/branches/7/edit",
    "/branches/7/close",
    "/cash/89",
    "/users/78bfa363-4e72-41ec-a48a-db3d0a9d6586",
    "/tickets/89",
    "/shipments/files/89",
    "/cases/89",
    "/reports",
  ]) {
    await page.goto(path);
    await expect(page.getByText("هذه الشاشة ليست من صلاحيتك"), path).toBeVisible();
  }
  expect(
    paths.filter((p) =>
      /^\/api\/(branches\/7\/closing|cash-closings|users|tickets|shipment-uploads|cases)(\/|$)/.test(
        p,
      ),
    ),
  ).toEqual([]);
});

test("قراءة الشحنات تكفي لتقاريرها وحدها دون دليل الفروع", async ({ page }) => {
  await role(page, ["shipments.read"]);
  await page.goto("/reports");
  const main = page.getByRole("main");
  await expect(main.locator('a[href="/reports/stages"]')).toBeVisible();
  await expect(main.locator('a[href="/reports/profits"],a[href="/reports/staff"]')).toHaveCount(0);
});
