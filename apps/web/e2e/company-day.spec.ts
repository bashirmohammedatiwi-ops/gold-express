import type { Branch, Me } from "@dahab/shared";
import { expect, test } from "@playwright/test";
import { ADMIN } from "./helpers.ts";

test.use({ storageState: ADMIN.session });

test("الفرع داخل الإقليم يعرض عمل اليوم ويمكن الرجوع إلى إقليمه ثم كل الفروع", async ({ page }) => {
  const response = await page.request.get("/api/branches");
  expect(response.ok()).toBe(true);
  const branches: Branch[] = await response.json();
  const branch = branches.find((b) => b.isActive && b.regionId !== null);
  if (!branch) throw new Error("يلزم فرع فعّال تابع لإقليم");
  const regionId = String(branch.regionId);
  await page.goto(`/?regionId=${regionId}&branchId=${branch.id}`);
  const money = page.locator(`main a[href="/money?branchId=${branch.id}"]`);
  await expect(money).toBeVisible();
  await expect(page.getByRole("button", { name: `${branch.name}، اليوم` })).toBeVisible();
  await page.getByRole("button", { name: "كل فروع الإقليم", exact: true }).click();
  await expect(page).toHaveURL(
    (url) => url.searchParams.get("regionId") === regionId && !url.searchParams.has("branchId"),
  );
  await expect(money).toHaveCount(0);
  await expect(page.getByText("الفروع، الأحوج أولاً")).toBeVisible();
  await page.getByRole("button", { name: "إزالة تصفية المكان" }).click();
  await expect(page.getByRole("button", { name: "كل الفروع، اليوم" })).toBeVisible();
});

test("تُزال تصفية المكان دون دليل الفروع ويبقى اليوم المختار على الهاتف", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.route("**/api/auth/me", async (route) => {
    const response = await route.fetch();
    const me: Me = await response.json();
    me.user.permissions = ["dashboard.use"];
    await route.fulfill({ response, json: me });
  });
  const directories: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (
      ["/api/branches", "/api/regions", "/api/overview/branches", "/api/cash-line"].includes(path)
    )
      directories.push(path);
  });
  const day = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
  await page.goto(`/?branchId=7&day=${day}`);
  await expect(page.getByText("عرض يوم سابق")).toBeVisible();
  await page.getByRole("button", { name: /الفرع المختار،/ }).click();
  const dialog = page.getByRole("dialog", { name: "أرقام أي مكان وأي يوم؟" });
  await expect(dialog.getByRole("combobox")).toHaveCount(0);
  await dialog.getByRole("button", { name: "اعرض" }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  if (process.env.PREVIEW46)
    await page.screenshot({ path: `${process.env.PREVIEW46}/company46.png` });
  await page.getByRole("button", { name: "إزالة تصفية المكان" }).click();
  await expect(page).toHaveURL((url) => url.search === `?day=${day}`);
  await expect(page.getByText("عرض يوم سابق")).toBeVisible();
  await expect(page.locator("main a[href*='regionId=']")).toHaveCount(0);
  expect(directories).toEqual([]);
});

test("تاريخ غير صالح في الرابط لا يعطل اللوحة ولا يبدّل الفرع", async ({ page }) => {
  await page.goto("/?branchId=7&day=2026-02-30");
  await expect(page.getByText(/التاريخ غير صالح/)).toBeVisible();
  await page.getByRole("button", { name: "العودة إلى اليوم" }).click();
  await expect(page).toHaveURL((url) => url.search === "?branchId=7");
  await expect(page.getByRole("rowheader", { name: "شحنات جديدة" })).toBeVisible();
});
