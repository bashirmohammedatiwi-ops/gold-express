import type { Pickup, ValueCheck } from "@dahab/shared";
import { expect, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
const pickup: Pickup = {
  id: 1,
  merchantId: 32,
  merchantName: "دار الكتاب",
  merchantPhone: "07712345678",
  storeId: null,
  storeName: null,
  address: "حي السلام قرب المدرسة",
  branchId: 7,
  branchName: "النجف",
  day: "2030-01-01",
  part: "morning",
  count: 8,
  note: null,
  status: "waiting",
  isLate: false,
  courierId: null,
  courierName: null,
  missed: null,
  askedByName: "فريق الاستلام",
  askedAt: "2029-12-31T09:00:00.000Z",
  endedAt: null,
  handoverId: null,
};
const assigned: Pickup = {
  ...pickup,
  id: 2,
  merchantName: "أزهار الربيع",
  merchantPhone: "07798765432",
  courierName: "علي",
  courierId: "aaea5d45-7064-47f2-8140-4511ec367304",
  status: "assigned",
};
test("تصفية المحمّل دون طلبات إضافية وتبديل القائمة يغلق نافذة قديمة", async ({ page }) => {
  let lists = 0,
    checks = 0;
  const extra: string[] = [];
  page.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (["/api/branches", "/api/work-rules", "/api/couriers"].includes(path)) extra.push(path);
  });
  await page.route("**/api/pickup-checks", (route) => {
    checks++;
    return route.fulfill({ json: [] });
  });
  await page.route("**/api/pickups?*", (route) => {
    lists++;
    const view = new URL(route.request().url()).searchParams.get("view");
    return view === "open"
      ? route.fulfill({
          json: {
            items: [
              pickup,
              assigned,
              { ...pickup, id: 3, branchId: 5, merchantName: "خارج النطاق" },
            ],
            nextCursor: null,
          },
        })
      : route.fulfill({
          status: 403,
          json: { code: "forbidden", message: "تعذر فتح القائمة الجديدة" },
        });
  });
  await page.goto("/pickups");
  const search = page.getByRole("searchbox", { name: /بحث في الطلبات المحمّلة/ });
  await expect(search).toBeVisible();
  await expect(page.getByText("خارج النطاق")).toHaveCount(0);
  await expect(page.locator('a[href="tel:07712345678"]')).toBeVisible();
  if (process.env.PREVIEW52)
    await page.screenshot({ path: `${process.env.PREVIEW52}/pickups52.png` });
  await search.fill("٠٧٧٩٨٧");
  await expect(page.getByText("أزهار الربيع")).toBeVisible();
  await expect(page.getByText("دار الكتاب")).toHaveCount(0);
  await page.getByRole("button", { name: /^بلا مندوب/ }).click();
  await expect(page.getByText(/لا طلب مطابق/)).toBeVisible();
  await search.clear();
  await expect(page.getByText("دار الكتاب")).toBeVisible();
  await page.setViewportSize({ width: 360, height: 780 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  if (process.env.PREVIEW52)
    await page.screenshot({ path: `${process.env.PREVIEW52}/pickups52-mobile.png` });
  expect(lists).toBe(1);
  await page.getByRole("button", { name: "إلغاء", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.evaluate(() => window.history.replaceState(null, "", "/pickups?view=closed"));
  await expect(page.getByText("تعذر فتح القائمة الجديدة")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("دار الكتاب")).toHaveCount(0);
  expect(checks).toBe(1);
  expect(extra).toEqual([]);
});

test("رابط فرع آخر لا يجلب طلباته ولا موافقاته ولا دليل الفروع", async ({ page }) => {
  const paths: string[] = [];
  page.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (["/api/branches", "/api/pickups", "/api/pickup-checks"].includes(path)) paths.push(path);
  });
  await page.goto("/pickups?branchId=5");
  await expect(page.getByRole("button", { name: "إزالة تصفية الفرع" })).toBeVisible();
  await expect(page.getByRole("button", { name: "طلب استلام", exact: true })).toHaveCount(0);
  await page.waitForLoadState("networkidle");
  expect(paths).toEqual([]);
});

test("الموافقة لا تتاح قبل تحميل الصورة ولا يتكرر القرار بنقرتين", async ({ page }) => {
  const check: ValueCheck = {
    id: 52,
    number: "5100000012",
    branchId: 7,
    merchantName: "دار الساعات",
    recipientName: null,
    value: 1550000,
    seal: "S52",
    askedByName: "علي",
    askedAt: pickup.askedAt,
    photo: { id: 52, takenAt: null, sentAt: pickup.askedAt },
  };
  let sent = 0;
  await page.route("**/api/pickups?*", (route) =>
    route.fulfill({ json: { items: [], nextCursor: null } }),
  );
  await page.route("**/api/pickup-checks", (route) => route.fulfill({ json: sent ? [] : [check] }));
  await page.route("**/api/pickup-checks/52", (route) => {
    sent++;
    return route.fulfill({ json: { ok: true } });
  });
  let failed = true;
  await page.route("**/api/photos/52?*", (route) =>
    failed
      ? route.fulfill({ status: 404 })
      : route.fulfill({
          contentType: "image/svg+xml",
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96"/></svg>',
        }),
  );
  await page.goto("/pickups");
  const yes = page.getByRole("button", { name: "وافق على أخذها" });
  const retry = page.getByRole("button", { name: "أعد تحميل الصورة" });
  await expect(retry).toBeVisible();
  await expect(yes).toHaveCount(0);
  failed = false;
  await retry.click();
  await expect(yes).toBeEnabled();
  await yes.evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });
  await expect(page.getByText("دار الساعات")).toHaveCount(0);
  expect(sent).toBe(1);
});

test("قراءة الفرع وحدها لا تعرض قرارات الاستلام ولا تستدعي الموافقات", async ({ page }) => {
  await page.route("**/api/auth/me", async (route) => {
    const response = await route.fetch();
    const me = await response.json();
    await route.fulfill({
      response,
      json: {
        ...me,
        user: { ...me.user, role: "reader", permissions: ["dashboard.use", "branches.read"] },
      },
    });
  });
  await page.route("**/api/pickups?*", (route) =>
    route.fulfill({ json: { items: [pickup], nextCursor: null } }),
  );
  const paths: string[] = [];
  page.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (["/api/branches", "/api/pickup-checks", "/api/pickups/options"].includes(path))
      paths.push(path);
  });
  await page.goto("/pickups");
  await expect(page.getByText("دار الكتاب")).toBeVisible();
  await expect(
    page.getByRole("button", { name: /^(طلب استلام|أسند مندوباً|الموعد|إلغاء)$/ }),
  ).toHaveCount(0);
  await page.waitForLoadState("networkidle");
  expect(paths).toEqual([]);
});
