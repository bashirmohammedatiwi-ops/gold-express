import type { Me, Scan, ScanRefusals, ScanRow, ScanSession } from "@dahab/shared";
import { expect, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
const at = "2026-12-29T19:15:00.000Z";
const scans: Scan[] = [null, "already_scanned", "other_trip", "unknown_code"].map((reason, i) => ({
  id: i + 1,
  code: String(55001 + i),
  reason,
  ok: reason === null,
  count: reason ? 0 : 3,
  message: ["تم الاستلام", "سبق مسحها", "هل تستلمها؟", "رمز غير معروف"][i] ?? "",
  at,
  place: reason ? null : { kind: "shelf", name: "الرف الرابع" },
}));
const session: ScanSession = {
  id: 55,
  kind: "arrive",
  branchId: 7,
  branchName: "النجف",
  subject: "رحلة 19",
  openedByName: "علي",
  openedAt: at,
  closedAt: null,
  tripId: 19,
  counters: { expected: 5, scanned: 3, missing: 2, extra: 2 },
  aside: [],
  scans,
};
const report: ScanRefusals = {
  outcomes: { accepted: 1, refused: 1, repeated: 1, asked: 1 },
  reasons: [{ reason: "unknown_code", count: 1 }],
  recurring: [],
  hasMoreCodes: false,
};

test("السؤال والتكرار منفصلان عن الرفض والبحث يشمل رقم الكيس ومكانه", async ({ page }) => {
  let reads = 0;
  await page.route("**/api/scan-sessions/55", (route) => {
    reads++;
    return route.fulfill({ json: session });
  });
  await page.goto("/scans/55");
  const rows = page.locator("tbody tr");
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(0)).toContainText("الشحنات 3");
  await expect(rows.nth(1)).toContainText("مُسحت مرتين");
  await expect(rows.nth(2)).toContainText("سُئل عنها");
  await expect(rows.nth(3)).toContainText("رُفضت");
  await expect(page.getByRole("link", { name: "فتح الرحلة" })).toHaveAttribute("href", "/trips/19");
  if (process.env.PREVIEW55)
    await page.screenshot({ path: `${process.env.PREVIEW55}/session55.png` });
  await page.getByRole("button", { name: /^رُفضت 1/ }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("55004");
  const search = page.getByRole("searchbox", { name: "الرمز أو الرسالة أو المكان" });
  await search.fill("٥٥٠٠٣");
  await expect(page.getByText("لا مسحة مطابقة في آخر المسحات.")).toBeVisible();
  await page.getByRole("button", { name: /^الكل 1/ }).click();
  await expect(rows.first()).toContainText("سُئل عنها");
  await page.setViewportSize({ width: 360, height: 780 });
  await search.fill("الرف");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("55001");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("button", { name: "مسح التصفية" }).click();
  await expect(rows).toHaveCount(4);
  if (process.env.PREVIEW55)
    await page.screenshot({ path: `${process.env.PREVIEW55}/session55-mobile.png` });
  expect(reads).toBe(1);
});

test("القراءة دون صلاحية الشحنات تعرض العمل دون وصلات الشحنة أو الرحلة", async ({ page }) => {
  await page.route("**/api/auth/me", async (route) => {
    const response = await route.fetch();
    const me: Me = await response.json();
    await route.fulfill({
      response,
      json: {
        ...me,
        user: { ...me.user, role: "store", permissions: ["dashboard.use", "shipments.store"] },
      },
    });
  });
  const refused = scans[3];
  if (!refused) throw new Error("missing refusal fixture");
  const row: ScanRow = {
    ...refused,
    sessionId: 55,
    kind: session.kind,
    subject: null,
    actorName: "علي",
    shipmentNumber: "1000000055",
    typedReason: null,
  };
  await page.route("**/api/scan-refusals?*", (route) => route.fulfill({ json: report }));
  await page.route("**/api/scans?*", (route) =>
    route.fulfill({ json: { items: [row], nextCursor: null } }),
  );
  await page.route("**/api/scan-sessions/55", (route) => route.fulfill({ json: session }));
  await page.goto("/scans/refusals");
  await expect(page.locator("#list tbody")).toContainText("55004");
  await expect(page.locator('#list a[href^="/shipments/"]')).toHaveCount(0);
  await page.locator('#list a[href="/scans/55"]').click();
  await expect(page.locator("tbody tr")).toHaveCount(4);
  await expect(page.getByRole("link", { name: "فتح الرحلة" })).toHaveCount(0);
});

test("الرابط الخاطئ لا يطلب بيانات، والفترة الهادئة لا تحمّل قائمة أو تنزيلاً", async ({ page }) => {
  const paths: string[] = [];
  page.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith("/api/scan")) paths.push(path);
  });
  await page.route("**/api/scan-refusals?*", (route) =>
    route.fulfill({
      json: {
        ...report,
        reasons: [],
        outcomes: { accepted: 0, refused: 0, repeated: 0, asked: 0 },
      },
    }),
  );
  await page.goto("/scans/0");
  await expect(page.getByText("رقم عمل المسح غير صالح.")).toBeVisible();
  await page.goto("/scans/refusals?from=2031-02-29");
  await expect(page.getByText(/اختر فترة صحيحة/)).toBeVisible();
  await page.goto("/scans/refusals?codePage=-1");
  await expect(page.getByText("بيانات التصفية في الرابط غير صالحة.")).toBeVisible();
  expect(paths).toEqual([]);
  await page.getByRole("button", { name: "العودة إلى تقرير اليوم" }).click();
  await expect(page.getByText("لم يُمسح شيء في هذه الأيام.")).toBeVisible();
  await expect(page.getByRole("button", { name: "تنزيل Excel أو PDF" })).toHaveCount(0);
  expect(paths).toEqual(["/api/scan-refusals"]);
});

test("جواب عمل من فرع غير فرع الموظف لا يظهر ولا يُنزّل", async ({ page }) => {
  await page.route("**/api/scan-sessions/55", (route) =>
    route.fulfill({ json: { ...session, branchId: 8 } }),
  );
  await page.goto("/scans/55");
  await expect(page.getByText("عمل المسح غير متاح في نطاقك.")).toBeVisible();
  await expect(page.locator("tbody tr")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "تنزيل Excel أو PDF" })).toHaveCount(0);
});
