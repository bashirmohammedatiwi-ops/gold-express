import type { Me } from "@dahab/shared";
import { expect, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session, viewport: { width: 360, height: 780 } });

test("تعطل تنبيهات الفرع ظاهر على الهاتف ويمكن استعادتها دون تحديث الصفحة", async ({ page }) => {
  let calls = 0;
  await page.route(/\/api\/branch-alerts\?/, (route) => {
    calls++;
    if (calls === 1)
      return route.fulfill({
        status: 403,
        json: { code: "forbidden", message: "تعذّر قراءة التنبيهات" },
      });
    return route.fulfill({
      json: [
        {
          kind: "idle",
          count: 2,
          idleHours: 37,
          first: [
            { id: "123", label: "123" },
            { id: "456", label: "456" },
          ],
        },
      ],
    });
  });
  await page.goto("/");
  const status = page.getByRole("status").filter({ hasText: "تنبيهات الفرع" });
  await expect(status).toContainText("تعذّر تحديث");
  const retry = page.getByRole("button", { name: "إعادة المحاولة" });
  await expect(retry).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const dir = process.env.PREVIEW47;
  if (dir) await page.screenshot({ path: `${dir}/branch47.png` });
  await retry.click();
  await expect(page.locator('main a[href*="idleHours=37"]').first()).toBeAttached();
  await expect(status).toHaveCount(0);
  expect(calls).toBe(2);
});

test("صلاحية اللوحة وحدها لا تطلب التنبيهات أو التقويم أو الخطة ولا تعرض فشلاً", async ({
  page,
}) => {
  await page.route("**/api/auth/me", async (route) => {
    const response = await route.fetch();
    const me: Me = await response.json();
    await route.fulfill({
      response,
      json: {
        ...me,
        user: { ...me.user, role: "dashboard_viewer", permissions: ["dashboard.use"] },
      },
    });
  });
  const paths: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (["/api/branch-alerts", "/api/dispatch", "/api/work-rules"].includes(path)) paths.push(path);
  });
  await page.goto("/");
  await expect(page.getByRole("rowheader", { name: "شحنات جديدة" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(paths).toEqual([]);
  await expect(page.getByRole("button", { name: "إعادة المحاولة" })).toHaveCount(0);
  await expect(page.getByText(/جارٍ التحقق من المهام المتبقية/)).toHaveCount(0);
});

test("لا تُطلب الخطة ليوم افتراضي إذا تعذّر التقويم وتبدأ بعد استعادته", async ({ page }) => {
  let calendarReady = false;
  await page.route(/\/api\/work-rules\?/, (route) =>
    calendarReady
      ? route.continue()
      : route.fulfill({ status: 403, json: { code: "forbidden", message: "تعذّر قراءة التقويم" } }),
  );
  const plans: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname === "/api/dispatch") plans.push(url.searchParams.get("branchId") ?? "");
  });
  await page.goto("/");
  const status = page.getByRole("status").filter({ hasText: "تقويم التوزيع" });
  await expect(status).toContainText("تعذّر تحديث");
  await page.waitForLoadState("networkidle");
  expect(plans).toEqual([]);
  calendarReady = true;
  await page.getByRole("button", { name: "إعادة المحاولة" }).click();
  await expect.poll(() => plans).toEqual(["7"]);
  await expect(status).toHaveCount(0);
});
