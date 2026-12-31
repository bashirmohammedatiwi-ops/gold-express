import type { FollowUp, FollowUpBoard, Me } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { ADMIN, MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
const time = (minutes: number) => new Date(Date.now() + minutes * 60000).toISOString();
const seed: FollowUp = {
  id: 1,
  kind: "no_answer",
  number: "2600000871",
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
    number: "2600000872",
    kind: "no_answer",
    nextAt: time(-6),
  },
  {
    ...seed,
    id: 3,
    recipientName: "مريم جاسم",
    number: "2600000873",
    holderName: "سارة حسن",
    kind: "address",
  },
  {
    ...seed,
    id: 4,
    recipientName: "عمر علي",
    number: "2600000874",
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
    { kind: "no_answer", count: 3 },
    { kind: "address", count: 1 },
  ],
};
async function setup(page: Page) {
  const me: Me = await (await page.request.get("/api/auth/me")).json();
  const requests: URL[] = [];
  await page.route(/\/api\/follow-up(s|-board)(\?|$)/, (r) => {
    expect(r.request().headers()["x-expected-user-id"]).toBe(me.user.id);
    const url = new URL(r.request().url());
    requests.push(url);
    if (url.pathname.endsWith("board")) return r.fulfill({ json: summary });
    const kind = url.searchParams.get("kind");
    const timing = url.searchParams.get("timing");
    const rows = items.filter((task) => {
      if (kind && task.kind !== kind) return false;
      if (timing === "waiting") return task.id === 1 || task.id === 2;
      if (timing === "overdue") return task.id === 1;
      return true;
    });
    return r.fulfill({ json: { items: rows, nextCursor: null } });
  });
  return requests;
}
for (const width of [1440, 360])
  test(`تصفية المتابعة حسب الانتظار والتأخير مع نوع المهمة ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1020 });
    const requests = await setup(page);
    await page.goto("/follow-ups");
    const waiting = page.getByRole("button", { name: /تنتظر الآن/ });
    const overdue = page.getByRole("button", { name: /متأخرة أكثر من 30 دقيقة/ });
    const kind = page.getByRole("button", { name: /الزبون لا يرد/ });
    const row = (name: RegExp) => page.getByRole("link", { name });
    const latest = () =>
      requests.filter((url) => url.pathname.endsWith("/follow-ups")).at(-1)?.searchParams;
    await expect(row(/مريم جاسم/)).toBeVisible();
    await expect(row(/عمر علي/)).toBeVisible();
    await waiting.click();
    await expect(page).toHaveURL(/timing=waiting/);
    await expect(row(/ياسر محمد/)).toBeVisible();
    await expect.poll(() => latest()?.get("timing")).toBe("waiting");
    await expect(row(/مريم جاسم/)).toHaveCount(0);
    await expect(row(/عمر علي/)).toHaveCount(0);
    await kind.click();
    await expect(page).toHaveURL(/kind=no_answer/);
    await expect.poll(() => latest()?.get("kind")).toBe("no_answer");
    expect(latest()?.get("timing")).toBe("waiting");
    await expect(row(/ياسر محمد/)).toBeVisible();
    await overdue.click();
    await expect(page).toHaveURL(/timing=overdue/);
    await expect.poll(() => latest()?.get("timing")).toBe("overdue");
    expect(latest()?.get("kind")).toBe("no_answer");
    await expect(row(/ليلى كريم/)).toBeVisible();
    await expect(row(/ياسر محمد/)).toHaveCount(0);
    await expect(overdue).toHaveAttribute("aria-pressed", "true");
    await expect(waiting).toHaveAttribute("aria-pressed", "false");
    await overdue.scrollIntoViewIfNeeded();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
    ).toBeTruthy();
    if (process.env.PREVIEW87)
      await page.screenshot({
        path: `${process.env.PREVIEW87}/${width === 360 ? "phone" : "desktop"}87.png`,
        fullPage: width !== 360,
      });
    await page.getByRole("button", { name: "إزالة الفلاتر" }).click();
    await expect(page).not.toHaveURL(/[?&](kind|timing)=/);
    await expect(row(/مريم جاسم/)).toBeVisible();
    await expect(row(/عمر علي/)).toBeVisible();
  });
test("توقيت غير مقبول يمنع تحميل اللوحة حتى إزالة الفلاتر", async ({ page }) => {
  const requests = await setup(page);
  await page.goto("/follow-ups?timing=unknown&kind=no_answer");
  await expect(page.getByText(/تعذّر تطبيق فلاتر المتابعة/)).toBeVisible();
  expect(requests).toHaveLength(0);
  await page.getByRole("button", { name: "إزالة الفلاتر" }).click();
  await expect(page).not.toHaveURL(/[?&](kind|timing)=/);
  await expect(page.getByRole("link", { name: /مريم جاسم/ })).toBeVisible();
});

test("التصدير يحتفظ بالتوقيت والسبب دون إعادة طلب لوحة الموظفين", async ({ page }) => {
  const requests = await setup(page);
  await page.goto("/follow-ups?kind=no_answer");
  await page.getByRole("button", { name: /متأخرة أكثر من 30 دقيقة/ }).click();
  await expect(page).toHaveURL(/timing=overdue/);
  await expect(page.getByText(/ليلى كريم/)).toBeVisible();
  await page.getByRole("button", { name: "تنزيل Excel أو PDF" }).click();
  await page.route("**/api/exports/follow-ups?*", (r) =>
    r.fulfill({ status: 403, json: { code: "forbidden", message: "اختبار" } }),
  );
  const file = page.waitForRequest("**/api/exports/follow-ups?*");
  await page.getByRole("dialog").getByRole("button", { name: /Excel/ }).click();
  const params = new URL((await file).url()).searchParams;
  expect(params.get("timing")).toBe("overdue");
  expect(params.get("kind")).toBe("no_answer");
  expect(requests.filter((url) => url.pathname.endsWith("board"))).toHaveLength(1);
});
test.describe("لوحة الشركة", () => {
  test.use({ storageState: ADMIN.session });
  for (const waiting of [0, 2])
    test(`رابط متابعة الفرع يحترم عدد المنتظرين ${waiting}`, async ({ page }) => {
      await page.route("**/api/follow-up-board?branchId=7", (r) =>
        r.fulfill({ json: { ...summary, waiting, untaken: 0 } }),
      );
      await page.goto("/?branchId=7");
      const card = page
        .getByRole("region", { name: "لوحات الأقسام" })
        .getByRole("link", { name: /المتابعة/ });
      await expect(card).toHaveAttribute(
        "href",
        `/follow-ups?branchId=7${waiting ? "&timing=waiting" : ""}`,
      );
      await expect(card).toContainText("لا تأخير يتجاوز نصف ساعة");
    });
});
