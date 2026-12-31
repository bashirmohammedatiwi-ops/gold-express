import type { Me, Overview } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { ADMIN, MANAGER } from "./helpers.ts";

// محاكاة صلاحيات الواجهة فقط. نبقي صلاحيات جلسة الاختبار الحقيقية أوسع،
// حتى يكشف الاختبار مجرد إرسال طلب زائد ولو أجاب عنه الخادم بنجاح.
async function dashboardOnly(page: Page) {
  await page.route("**/api/auth/me", async (route) => {
    const response = await route.fetch();
    const me: Me = await response.json();
    await route.fulfill({
      response,
      json: {
        ...me,
        user: {
          ...me.user,
          role: "dashboard_viewer",
          roleLabel: "مطّلع على اللوحة",
          permissions: ["dashboard.use"],
        },
      },
    });
  });
  const paths: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith("/api/")) paths.push(pathname.slice(5));
  });
  await page.goto("/");
  await expect(page.getByRole("rowheader", { name: "شحنات جديدة" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(paths).toContain("overview");
  const restricted =
    /^(branches|regions|branch-names|overview\/branches|branch-alerts|work-rules|dispatch|store-work|couriers|scan-sessions|stations|shipments|ledger-checks)(\/|$)/;
  expect(paths.filter((path) => restricted.test(path))).toEqual([]);
  await expect(page.locator('main a[href^="/shipments"]')).toHaveCount(0);
}

test.describe("نطاق الفرع", () => {
  test.use({ storageState: MANAGER.session });

  test("لوحة الفرع وحدها لا تستعلم عن التنبيهات أو عمل اليوم والمحطات", async ({ page }) => {
    await dashboardOnly(page);
    await expect(page.getByText("في المخزن", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("المندوبون والمحطات", { exact: true })).toHaveCount(0);
    await expect(page.locator('main a[href^="/dispatch"], main a[href^="/closing"]')).toHaveCount(
      0,
    );
  });
});

test.describe("نطاق الشركة والإقليم", () => {
  test.use({ storageState: ADMIN.session });

  test("الاطلاع على اللوحة يعرض المراحل دون روابط أو قوائم الفروع", async ({ page }) => {
    await dashboardOnly(page);
    const stages = page.getByRole("list", { name: "مراحل الشحنات المفتوحة" });
    await expect(stages.getByRole("listitem")).toHaveCount(5);
    await expect(stages.locator("a, button, [role=link]")).toHaveCount(0);
    await expect(page.locator('main a[href^="/branches"]')).toHaveCount(0);
  });

  test("يبقى التأخر في إقليم الموقع وبلا منطقة في إقليم المنشأ ولا يُستدعى فحص الشركة", async ({
    page,
  }) => {
    await page.route(/\/api\/overview(?:\?.*)?$/, async (route) => {
      const response = await route.fetch();
      const data: Overview = await response.json();
      await route.fulfill({
        response,
        json: { ...data, now: { ...data.now, late: 5, needsArea: 3 } },
      });
    });
    await page.goto("/");
    await page.getByRole("button", { name: /كل الفروع، اليوم/ }).click();
    const dialog = page.getByRole("dialog", { name: "أرقام أي مكان وأي يوم؟" });
    const [id] = await dialog
      .getByLabel("الإقليم", { exact: true })
      .selectOption({ label: "إقليم الفرات الأوسط" });
    expect(id).toMatch(/^\d+$/);
    await expect(page).toHaveURL((url) => url.searchParams.get("regionId") === id);
    await dialog.getByRole("button", { name: "اعرض" }).click();
    await expect(page.getByText(/شحنة مفتوحة في إقليم الفرات الأوسط الآن/)).toBeVisible();
    // فتح الرابط من جديد يمنع ذاكرة فحص الشركة السابق من ستر طلب غير مسموح في الإقليم.
    const ledger: string[] = [];
    page.on("request", (request) => {
      if (new URL(request.url()).pathname === "/api/ledger-checks") ledger.push(request.url());
    });
    await page.reload();
    await expect(page.getByText(/شحنة مفتوحة في إقليم الفرات الأوسط الآن/)).toBeVisible();
    for (const [flag, scope] of [
      ["late", "regionId"],
      ["needsArea", "fromRegionId"],
    ] as const) {
      const links = page.locator(`main a[href^="/shipments?"][href*="${flag}=true"]`);
      await expect(links.first()).toBeAttached();
      for (const href of await links.evaluateAll((list) =>
        list.map((node) => node.getAttribute("href")),
      )) {
        const params = new URL(href ?? "", page.url()).searchParams;
        expect(params.get(scope)).toBe(id);
        if (flag === "needsArea") expect(params.get("open")).toBe("true");
      }
    }
    await page.waitForLoadState("networkidle");
    expect(ledger).toEqual([]);
    await expect(page.locator('main a[href^="/ledger-checks"]')).toHaveCount(0);
  });
});
