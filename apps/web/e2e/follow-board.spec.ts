import type { FollowUp, FollowUpBoard, Me } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
const time = (minutes: number) => new Date(Date.now() + minutes * 60000).toISOString();
const seed: FollowUp = {
  id: 1,
  kind: "courier_waiting",
  number: "2600000731",
  recipientName: "ليلى كريم",
  merchantName: "متجر الربيع",
  branchName: "الكرادة",
  areaName: "العرصات",
  party: "customer",
  unanswered: 0,
  nextAt: time(-45),
  openedAt: time(-60),
  status: "out_for_delivery",
  note: null,
  courierName: "محمود سالم",
  attempts: 0,
  failureReason: null,
  reasonText: null,
  failedAt: null,
  holderName: null,
};
const items: FollowUp[] = [
  seed,
  {
    ...seed,
    id: 2,
    recipientName: "ياسر محمد",
    number: "2600000732",
    kind: "no_answer",
    nextAt: time(-6),
  },
  {
    ...seed,
    id: 3,
    recipientName: "مريم جاسم",
    number: "2600000733",
    holderName: "سارة حسن",
    kind: "address",
  },
  {
    ...seed,
    id: 4,
    recipientName: "عمر علي",
    number: "2600000734",
    kind: "no_answer",
    nextAt: time(125),
  },
];
const summary: FollowUpBoard = {
  waiting: 2,
  untaken: 1,
  doneToday: 14,
  promises: { kept: 58, total: 63 },
  team: [
    { name: "سارة حسن", calls: 13, done: 9, saved: 6, isBusy: true },
    { name: "حيدر كريم", calls: 8, done: 5, saved: 4, isBusy: false },
  ],
  kinds: [
    { kind: "courier_waiting", count: 1 },
    { kind: "no_answer", count: 2 },
    { kind: "address", count: 1 },
  ],
};
const download = (page: Page) => page.getByRole("button", { name: "تنزيل Excel أو PDF" });

async function setup(page: Page, reads = true) {
  const me: Me = await (await page.request.get("/api/auth/me")).json();
  if (!reads) me.user.permissions = ["dashboard.use", "shipments.follow_up"];
  await page.route("**/api/auth/me", (r) => r.fulfill({ json: me }));
  const requests: URL[] = [];
  await page.route(/\/api\/follow-up(s|-board)(\?|$)/, (r) => {
    expect(r.request().headers()["x-expected-user-id"]).toBe(me.user.id);
    const url = new URL(r.request().url());
    requests.push(url);
    if (url.pathname.endsWith("board")) return r.fulfill({ json: summary });
    const kind = url.searchParams.get("kind");
    return r.fulfill({
      json: { items: items.filter((t) => !kind || t.kind === kind), nextCursor: null },
    });
  });
  return { requests, me };
}
for (const width of [1440, 360])
  test(`حالات انتظار الاتصال وفريق اليوم ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1020 });
    await setup(page);
    await page.goto("/follow-ups");
    await expect(page.getByRole("link", { name: /ليلى كريم/ })).toBeVisible();
    for (const s of ["حان وقتها", "متأخرة", "محجوزة", "لاحقاً", "الموظفون اليوم"])
      await expect(page.getByText(s, { exact: true }).first()).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
    ).toBeTruthy();
    if (process.env.PREVIEW73)
      await page.screenshot({
        path: `${process.env.PREVIEW73}/${width === 360 ? "phone" : "desktop"}73.png`,
        fullPage: width !== 360,
      });
    await page.getByRole("button", { name: /الزبون لا يرد/ }).click();
    await expect(page.getByText(/ليلى كريم/)).toHaveCount(0);
    await expect(page.getByText(/ياسر محمد/)).toBeVisible();
  });
test("لا روابط شحنات لموظف المتابعة وحدها ويمكن إلغاء نوع اختفى", async ({ page }) => {
  await setup(page, false);
  await page.goto("/follow-ups?kind=refused");
  await expect(page.getByText("لا مهام مفتوحة من هذا النوع.")).toBeVisible();
  await page.getByRole("button", { name: /رفض الطلب/ }).click();
  await expect(page.getByText(seed.number)).toBeVisible();
  await expect(page.locator('a[href^="/shipments/"]')).toHaveCount(0);
});
test("رفض تحديث الملخص يمنع بقاء الأسماء والتنزيل", async ({ page }) => {
  await page.clock.install();
  await setup(page);
  await page.goto("/follow-ups");
  await expect(download(page)).toBeVisible();
  await page.route("**/api/follow-up-board", (r) =>
    r.fulfill({ status: 403, json: { code: "forbidden", message: "رفض" } }),
  );
  await page.clock.fastForward(31000);
  await expect(page.getByText(/تعذّر تحديث المتابعة/)).toBeVisible();
  await expect(download(page)).toHaveCount(0);
  await expect(page.getByText(/ليلى كريم|سارة حسن/)).toHaveCount(0);
});
test("لا توسّع الروابط المعطوبة نطاق العرض أو التنزيل", async ({ page }) => {
  const { requests } = await setup(page);
  await page.goto("/follow-ups?branchId=oops");
  await expect(page.getByText(/تعذّر تطبيق فلاتر المتابعة/)).toBeVisible();
  expect(requests).toHaveLength(0);
  await expect(download(page)).toHaveCount(0);
  await page.getByRole("button", { name: "إزالة الفلاتر" }).click();
  await expect(page.getByText(seed.number)).toBeVisible();
});
test("التنزيل يطابق الفرع والنوع دون الاعتماد على دليل الفروع", async ({ page }) => {
  const { requests, me } = await setup(page, false);
  await page.goto(`/follow-ups?branchId=${me.user.branchId}&kind=no_answer`);
  await download(page).click();
  await page.route("**/api/exports/follow-ups?*", (r) =>
    r.fulfill({ status: 403, json: { code: "forbidden", message: "اختبار" } }),
  );
  const out = page.waitForRequest("**/api/exports/follow-ups?*");
  await page.getByRole("dialog").getByRole("button", { name: /Excel/ }).click();
  const params = new URL((await out).url()).searchParams;
  params.delete("format");
  expect(Object.fromEntries(params)).toEqual({
    branchId: String(me.user.branchId),
    kind: "no_answer",
  });
  expect(
    Object.fromEntries(requests.find((r) => r.pathname.endsWith("-ups"))?.searchParams ?? []),
  ).toEqual(Object.fromEntries(params));
});

test("عند الانتقال بين فرعين يختفي عرض الفرع السابق حتى وصول الرد", async ({ page }) => {
  const { me } = await setup(page);
  me.user.scope = "company";
  me.user.branchId = null;
  me.user.permissions = ["dashboard.use", "branches.read", "shipments.follow_up", "shipments.read"];
  await page.route("**/api/branches", (r) =>
    r.fulfill({
      json: [
        { id: 1, name: "الكرادة" },
        { id: 2, name: "النجف" },
      ],
    }),
  );
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  await page.route("**/api/follow-ups?branchId=2", async (route) => {
    await pending;
    return route.fulfill({ json: { items: [], nextCursor: null } });
  });
  await page.goto("/follow-ups?branchId=1");
  await expect(page.getByText(seed.number)).toBeVisible();
  await page.getByRole("combobox", { name: "الفرع", exact: true }).selectOption("2");
  await expect(page).toHaveURL(/branchId=2/);
  await expect(page.getByText(seed.number)).toHaveCount(0);
  await expect(download(page)).toHaveCount(0);
  finish();
  await expect(page.getByText("لا شحنة تحتاج اتصالاً.")).toBeVisible();
});

test("التحديث الدوري يحافظ على صفحات المهام ويستمر بتجديد العداد", async ({ page }) => {
  await page.clock.install();
  const { requests } = await setup(page);
  const cursors: (string | null)[] = [];
  await page.route(/\/api\/follow-ups(\?|$)/, (r) => {
    const cursor = new URL(r.request().url()).searchParams.get("cursor");
    cursors.push(cursor);
    return r.fulfill({
      json: { items: [cursor ? items[1] : seed], nextCursor: cursor ? null : "more" },
    });
  });
  await page.goto("/follow-ups");
  await page.getByRole("button", { name: "عرض المزيد", exact: true }).click();
  await expect(page.getByText(/ياسر محمد/)).toBeVisible();
  const refreshed = page.waitForResponse("**/api/follow-up-board");
  await page.clock.fastForward(31_000);
  await refreshed;
  expect(cursors).toEqual([null, "more"]);
  expect(requests.filter((r) => r.pathname.endsWith("board"))).toHaveLength(2);
  await page.getByRole("button", { name: "تحديث من البداية" }).click();
  await expect(page.getByText(/ياسر محمد/)).toHaveCount(0);
  await expect(page.getByText(seed.number)).toBeVisible();
  expect(cursors).toEqual([null, "more", null]);
});
