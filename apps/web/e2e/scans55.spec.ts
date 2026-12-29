import type { ScanSessionRow } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
const row: ScanSessionRow = {
  id: 551,
  kind: "load",
  branchId: 7,
  branchName: "النجف",
  subject: "إلى البصرة",
  openedByName: "محمد سالم",
  openedAt: "2026-12-29T15:00:00Z",
  closedAt: null,
  scanned: 28,
  refused: 2,
};
const rows: ScanSessionRow[] = [
  row,
  {
    ...row,
    id: 552,
    kind: "bag",
    subject: "BG-552",
    scanned: 12,
    refused: 0,
    openedByName: "حسن كريم",
  },
  {
    ...row,
    id: 553,
    kind: "receive",
    subject: null,
    scanned: 76,
    refused: 3,
    closedAt: row.openedAt,
  },
];
async function actor(page: Page, permission: string) {
  await page.route("**/api/auth/me", async (route) => {
    const response = await route.fetch(),
      me = await response.json();
    await route.fulfill({
      response,
      json: {
        ...me,
        user: {
          ...me.user,
          branchId: 7,
          role: "reader",
          permissions: ["dashboard.use", permission],
        },
      },
    });
  });
}
test("موظف المخزن يبحث محلياً ويبدل العمل دون إظهار جلسات سابقة", async ({ page }) => {
  await actor(page, "shipments.store");
  let calls = 0;
  let release = () => {};
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(/\/api\/scan-sessions(\?|$)/, async (route) => {
    calls++;
    const kind = new URL(route.request().url()).searchParams.get("kind");
    if (kind) await wait;
    await route.fulfill({
      json: { items: kind ? rows.filter((r) => r.kind === kind) : rows, nextCursor: null },
    });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/scans");
  const list = page.locator("tbody tr");
  await expect(list).toHaveCount(3);
  if (process.env.PREVIEW55) await page.screenshot({ path: `${process.env.PREVIEW55}/log55.png` });
  const search = page.getByLabel("رقم الجلسة أو الموظف أو الجهة");
  await search.fill("٥٥٢");
  await expect(list).toHaveCount(1);
  await expect(list).toContainText("حسن كريم");
  await search.fill("");
  expect(calls).toBe(1);
  try {
    await page.getByRole("combobox", { name: "العمل", exact: true }).selectOption("load");
    await expect.poll(() => calls).toBe(2);
    await expect(list).toHaveCount(0);
    await expect(page.getByRole("button", { name: /تنزيل Excel/ })).toHaveCount(0);
  } finally {
    release();
  }
  await expect(list).toHaveCount(1);
  await page.setViewportSize({ width: 360, height: 780 });
  await expect(page.getByRole("link", { name: "مسحات العمل 551" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  if (process.env.PREVIEW55)
    await page.screenshot({ path: `${process.env.PREVIEW55}/mobile55.png` });
});
test("الشاهد يقرأ فرعه فقط ولا يطلب دليلاً أو جلسات لفرع آخر", async ({ page }) => {
  await actor(page, "couriers.witness");
  const requests: string[] = [];
  page.on("request", (r) => {
    const p = new URL(r.url()).pathname;
    if (["/api/branches", "/api/scan-sessions"].includes(p)) requests.push(p);
  });
  await page.goto("/scans?branchId=98");
  await expect(page.getByText(/الفرع المحدد غير متاح/)).toBeVisible();
  expect(requests).toEqual([]);
  await page.getByText("مسح التصفية").click();
  await expect.poll(() => requests).toEqual(["/api/scan-sessions"]);
});
test("تبدأ شاشة المخزن يوم بغداد دون مسحات الأمس وتتوقف بعد فقدان الإذن", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-30T20:59:58Z"));
  let denied = false,
    totals = 0;
  await page.route("**/api/scan-refusals?*", (route) => {
    totals++;
    return route.fulfill({
      json: {
        outcomes: { accepted: 1, refused: 0, asked: 0, repeated: 0 },
        reasons: [],
        recurring: [],
        hasMoreCodes: false,
      },
    });
  });
  await page.route("**/api/scans?*", (route) => {
    if (denied)
      return route.fulfill({ status: 403, json: { code: "forbidden", message: "غير متاح" } });
    const old = new URL(route.request().url()).searchParams.get("from") === "2026-12-30";
    return route.fulfill({
      json: {
        items: [
          {
            id: old ? 1 : 2,
            code: old ? "55000001" : "55000002",
            kind: "receive",
            ok: true,
            reason: null,
            message: "وصلت",
            at: old ? "2026-12-30T20:59:57Z" : "2026-12-30T21:00:02Z",
            actorName: "حسن",
          },
        ],
        nextCursor: null,
      },
    });
  });
  await page.goto("/scans/live");
  await expect(page.getByText("55000001")).toBeVisible();
  await expect(page.getByText("قُبلت اليوم")).toBeVisible();
  expect(totals).toBe(1);
  await page.clock.setFixedTime(new Date("2026-12-30T21:00:03Z"));
  await expect(page.getByText("55000002")).toBeVisible();
  await expect(page.getByText("55000001")).toHaveCount(0);
  denied = true;
  await expect(page.getByRole("button", { name: "أعد التحقق" })).toBeVisible();
  await expect(page.getByText("55000002")).toHaveCount(0);
  await expect(page.getByText("قُبلت اليوم")).toHaveCount(0);
  denied = false;
  await page.getByRole("button", { name: "أعد التحقق" }).click();
  await expect(page.getByText("55000002")).toBeVisible();
  await expect(page.getByText("قُبلت اليوم")).toBeVisible();
  expect(totals).toBe(3);
});
test("حد التقرير لطول الفترة ولا يمنع يوماً قديماً منفرداً", async ({ page }) => {
  const from: string[] = [];
  await page.route("**/api/scan-refusals?*", (route) => {
    from.push(new URL(route.request().url()).searchParams.get("from") ?? "");
    return route.fulfill({
      json: {
        outcomes: { accepted: 0, refused: 0, asked: 0, repeated: 0 },
        reasons: [],
        recurring: [],
        hasMoreCodes: false,
      },
    });
  });
  await page.goto("/scans/refusals?from=2020-01-01&to=2020-03-31");
  await expect(page.getByText(/اختر فترة صحيحة/)).toBeVisible();
  expect(from).toHaveLength(0);
  await page.goto("/scans/refusals?from=2020-01-01&to=2020-01-01");
  await expect(page.getByText("لم يُمسح شيء في هذه الأيام.")).toBeVisible();
  expect(from).toEqual(["2020-01-01"]);
});
