import { expect, test } from "@playwright/test";
import { ADMIN, shot } from "./helpers.ts";

const PAGES = {
  home: "/",
  branches: "/branches",
  branch: "/branches/7",
  shipments: "/shipments",
  "shipment-new": "/shipments/new",
  operations: "/operations",
  merchants: "/merchants",
  merchant: "/merchants/31",
  agreements: "/agreements",
  agreement: "/agreements/1",
  "agreement-new": "/agreements/new",
  users: "/users",
  "settings-prices": "/settings/prices",
  "settings-price-floors": "/settings/price-floors",
  "settings-areas": "/settings/areas",
  "settings-performance": "/settings/performance",
  "settings-roles": "/settings/roles",
  "settings-audit": "/settings/audit",
  account: "/account",
};

test.use({ storageState: ADMIN.session });

for (const { look, width, height, theme } of [
  { look: "desktop", width: 1440, height: 900, theme: "light" },
  { look: "night", width: 1440, height: 900, theme: "dark" },
  { look: "phone", width: 360, height: 780, theme: "light" },
]) {
  test(`كل الصفحات بلا تمرير أفقي ولا خطأ: ${look}`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
    await page.addInitScript((value) => localStorage.setItem("theme", value), theme);
    await page.setViewportSize({ width, height });
    for (const [name, path] of Object.entries(PAGES)) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.waitForLoadState("networkidle");
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect.soft(overflow, path).toBe(0);
      await shot(page, `${look}-${name}`, true);
    }
    expect(errors).toEqual([]);
  });
}
