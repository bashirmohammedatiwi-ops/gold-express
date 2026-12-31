import type { Me, TripDetail } from "@dahab/shared";
import { expect, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
const trip: TripDetail = {
  id: 54,
  fromBranchId: 7,
  fromBranchName: "النجف",
  toBranchId: 8,
  toBranchName: "بغداد",
  driverId: "aaea5d45-7064-47f2-8140-4511ec367304",
  driverName: "علي حسن",
  vehicle: "شاحنة 54",
  isRelay: false,
  status: "loading",
  expectedAt: "2030-06-04T07:00:00.000Z",
  leftAt: null,
  arrivedAt: null,
  closedAt: null,
  note: null,
  loaded: 2,
  arrived: 0,
  missing: 0,
  isLate: false,
  carriedBy: "courier",
  haulerName: null,
  cost: null,
  canChangeCost: false,
  shipments: [
    {
      number: "1000000054",
      areaName: "المنصور",
      bagCode: "B-54",
      codAmount: null,
      arrivedAt: null,
      isMissing: false,
    },
    {
      number: "1000000055",
      areaName: "الكرادة",
      bagCode: null,
      codAmount: 4000,
      arrivedAt: null,
      isMissing: false,
    },
  ],
};
const incoming: TripDetail = {
  ...trip,
  id: 55,
  fromBranchId: 8,
  toBranchId: 7,
  fromBranchName: "بغداد",
  toBranchName: "النجف",
  status: "on_road",
  leftAt: "2030-06-03T10:00:00.000Z",
  cost: { amount: 32000, byRoute: 32000, center: 2, outskirts: 0, note: null, byName: null },
};

test("تغيير الاتجاه ينتظر نتائج الفرع دون بقاء رابط أو تنزيل قديم", async ({ page }) => {
  let release = () => {};
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  const extra: string[] = [];
  page.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (["/api/branches", "/api/branch-names"].includes(path)) extra.push(path);
  });
  await page.route("**/api/trips?*", async (route) => {
    const heading = new URL(route.request().url()).searchParams.get("heading");
    if (heading) await wait;
    await route.fulfill({ json: { items: [heading ? incoming : trip], nextCursor: null } });
  });
  await page.goto("/trips");
  const old = page.getByRole("link", { name: "فتح الرحلة 54" });
  await expect(old).toBeVisible();
  const download = page.getByRole("button", { name: "تنزيل Excel أو PDF" });
  await expect(download).toBeVisible();
  try {
    const loading = page.waitForRequest(
      (r) =>
        new URL(r.url()).pathname === "/api/trips" &&
        new URL(r.url()).searchParams.get("heading") === "in",
    );
    await page.getByRole("combobox", { name: "الاتجاه" }).selectOption("in");
    const req = await loading;
    expect(new URL(req.url()).searchParams.get("branchId")).toBe("7");
    await expect(old).toHaveCount(0);
    await expect(download).toHaveCount(0);
  } finally {
    release();
  }
  await expect(page.getByRole("link", { name: "فتح الرحلة 55" })).toBeVisible();
  await expect(download).toBeVisible();
  expect(extra).toEqual([]);
});

test("الرابط غير الصالح أو غير المصرح به لا يجلب الرحلات أو الأدلة", async ({ page }) => {
  await page.route("**/api/auth/me", async (route) => {
    const response = await route.fetch();
    const me: Me = await response.json();
    await route.fulfill({
      response,
      json: {
        ...me,
        user: { ...me.user, role: "reader", permissions: ["dashboard.use", "shipments.read"] },
      },
    });
  });
  const paths: string[] = [];
  page.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (/^\/api\/(trips|branch-names|branches)(\/|$)/.test(path)) paths.push(path);
  });
  await page.goto("/trips?leftFrom=2030-02-30&fromBranchId=7");
  await expect(page.getByText(/تحقّق من تاريخَي الانطلاق/)).toBeVisible();
  await page.goto("/trips?branchId=8");
  await expect(page.getByText(/الفرع المحدد غير متاح/)).toBeVisible();
  await page.goto("/trips?cost=changed");
  await expect(page.getByText("تصفية الكلفة غير متاحة لدورك.")).toBeVisible();
  await expect(page.getByRole("combobox", { name: "الكلفة" })).toHaveCount(0);
  await page.goto("/trips/invalid");
  await expect(page.getByText("رقم الرحلة غير صالح.")).toBeVisible();
  expect(paths).toEqual([]);
});

test("المطابقة عند الوجهة بلا تعديل كلفة المصدر والبحث لا يكشف مبلغ العدّ", async ({ page }) => {
  await page.route("**/api/trips/55", (r) => r.fulfill({ json: incoming }));
  await page.goto("/trips/55");
  await expect(page.getByText("كلّفت الشركة 32,000 د.ع")).toBeVisible();
  await expect(page.getByRole("button", { name: "غيّر الكلفة" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /امسح ما وصل/ })).toBeEnabled();
  const search = page.getByLabel("رقم الشحنة أو الكيس أو المنطقة");
  await search.fill("B-٥٤");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody tr")).toContainText("بعد العدّ");
  if (process.env.PREVIEW54) await page.screenshot({ path: `${process.env.PREVIEW54}/trip54.png` });
  await page.setViewportSize({ width: 360, height: 780 });
  await search.fill("الكَراده");
  await expect(page.locator("tbody tr")).toContainText("1000000055");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  if (process.env.PREVIEW54)
    await page.screenshot({ path: `${process.env.PREVIEW54}/trip54-mobile.png` });
});

test("نقرتا انطلاق متزامنتان لا تكرران الطلب ولا تسمحان ببدء التحميل معه", async ({ page }) => {
  await page.route("**/api/trips/54", (r) => r.fulfill({ json: trip }));
  let writes = 0;
  let release = () => {};
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/trips/54/leave", async (route) => {
    writes++;
    await wait;
    await route.fulfill({
      status: 409,
      json: { code: "trip_left", message: "انطلقت الرحلة سابقاً" },
    });
  });
  await page.goto("/trips/54");
  const leave = page.getByRole("button", { name: /^انطلقت، ومعها/ });
  const load = page.getByRole("button", { name: "أكمل التحميل" });
  await expect(leave).toBeEnabled();
  try {
    await leave.evaluate((button: HTMLButtonElement) => {
      button.click();
      button.click();
    });
    await expect.poll(() => writes).toBe(1);
    await expect(load).toBeDisabled();
  } finally {
    release();
  }
  await expect(page.getByText("انطلقت الرحلة سابقاً")).toBeVisible();
  await expect(load).toBeEnabled();
  expect(writes).toBe(1);
});
