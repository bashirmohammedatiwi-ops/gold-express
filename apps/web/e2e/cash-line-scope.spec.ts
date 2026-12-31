import type { CashStop, DeskRow, Me } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { CASHIER, MANAGER } from "./helpers.ts";

const download = (page: Page) => page.getByRole("button", { name: "تنزيل Excel أو PDF" });
const count = (page: Page) => page.getByRole("button", { name: /^ثبّت العدّ/ });
const first = "أحمد سليم";
const last = "هدى ناصر";
const courierId = (n: number) => `89000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const rows: DeskRow[] = Array.from({ length: 500 }, (_, index) => ({
  courierId: courierId(index + 1),
  courierName: index === 0 ? first : index === 499 ? last : `مندوب التوزيع ${index + 1}`,
  state: "waiting",
  mainName: null,
  waitsFor: null,
  closingId: null,
  closedAt: null,
  counted: null,
  difference: null,
}));
const holder = "صندوق سليم جابر";
const line: CashStop[] = [
  {
    code: "branches",
    amount: 89123000,
    count: 1,
    holders: [
      {
        userId: courierId(810),
        name: holder,
        branchName: "الكرادة",
        amount: 89123000,
        since: null,
      },
    ],
  },
];

async function setup(page: Page, path: "cash-line" | "cash-desk") {
  const { user }: Me = await (await page.request.get("/api/auth/me")).json();
  expect(user.branchId).not.toBeNull();
  const calls: string[] = [];
  let denied = false;
  await page.route(`**/api/${path}*`, (route) => {
    const request = route.request();
    const url = new URL(request.url());
    calls.push(url.pathname);
    expect(request.method()).toBe("GET");
    expect(request.headers()["x-expected-user-id"]).toBe(user.id);
    if (path === "cash-desk") expect(url.searchParams.get("branchId")).toBe(String(user.branchId));
    if (denied)
      return route.fulfill({ status: 403, json: { code: "forbidden", message: "رفض القراءة" } });
    return route.fulfill({ json: path === "cash-line" ? line : rows });
  });
  await page.route(`**/api/exports/${path}*`, (route) => {
    calls.push(new URL(route.request().url()).pathname);
    return route.abort();
  });
  const denyRefresh = async () => {
    denied = true;
    const response = page.waitForResponse(
      (r) => new URL(r.url()).pathname === `/api/${path}` && r.status() === 403,
    );
    await page.clock.fastForward(31_000);
    await response;
    await expect(download(page)).toHaveCount(0);
  };
  return { calls, denyRefresh, branchId: user.branchId };
}

test.describe("نطاق خط النقد", () => {
  test.use({ storageState: MANAGER.session });

  test("يسقط الاسم والمبلغ والتنزيل بعد رفض تحديث خط النقد", async ({ page }) => {
    await page.clock.install();
    const { denyRefresh } = await setup(page, "cash-line");
    await page.goto("/money");
    await expect(download(page)).toBeVisible();
    await expect(page.getByText(holder, { exact: true })).toBeVisible();
    await expect(page.getByText(/89,123,000/).first()).toBeVisible();
    await denyRefresh();
    await expect(page.getByText(holder)).toHaveCount(0);
    await expect(page.getByText(/89,123,000/)).toHaveCount(0);
  });

  test("رابط فرع آخر لا يقرأ خط النقد ولا يتيح تنزيله", async ({ page }) => {
    const { calls, branchId } = await setup(page, "cash-line");
    await page.goto(`/money?branchId=${branchId === 1 ? 2 : 1}`);
    await expect(page.getByText("الفرع في الرابط غير متاح ضمن نطاقك.")).toBeVisible();
    await expect(download(page)).toHaveCount(0);
    expect(calls).toEqual([]);
  });
});

test.describe("العد في صندوق الفرع", () => {
  test.use({ storageState: CASHIER.session });

  for (const id of ["bad-id", courierId(999)])
    test(`لا ينتقل العد إلى مندوب بديل عند رابط غير متاح ${id}`, async ({ page }) => {
      await setup(page, "cash-desk");
      await page.goto(`/cash?courierId=${id}`);
      await expect(page.getByText(/المندوب غير متاح في هذه القائمة/)).toBeVisible();
      await expect(count(page)).toHaveCount(0);
      await expect(page.getByLabel("عدد فئة 5,000", { exact: true })).toHaveCount(0);
      await expect(page.getByRole("heading", { name: first })).toHaveCount(0);
      await page.getByText("عرض قائمة المندوبين", { exact: true }).click();
      await expect(page).not.toHaveURL(/[?&]courierId=/);
      await expect(count(page)).toBeVisible();
      await expect(page.getByRole("heading", { name: first })).toBeVisible();
    });

  test("رفض تحديث الصندوق يرفع قائمة الأسماء والعد والتنزيل", async ({ page }) => {
    await page.clock.install();
    const { denyRefresh } = await setup(page, "cash-desk");
    await page.goto("/cash");
    await expect(count(page)).toBeVisible();
    await expect(download(page)).toBeVisible();
    await expect(page.getByRole("heading", { name: first })).toBeVisible();
    await denyRefresh();
    await expect(page.getByText(first)).toHaveCount(0);
    await expect(page.getByText(/مندوب التوزيع/)).toHaveCount(0);
    await expect(count(page)).toHaveCount(0);
  });

  for (const width of [360, 1440])
    test(`أول 30 من 500 مع البحث في الجميع والتنبيه للعد المفتوح ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 960 });
      await setup(page, "cash-desk");
      await page.goto("/cash");
      await expect(count(page)).toBeVisible();
      if (width === 360) await page.getByRole("button", { name: /أحمد سليم.*غيّره/ }).click();
      const list = page.getByRole("list", { name: "المندوبون", exact: true });
      const picks = list.getByRole("button");
      await expect(picks).toHaveCount(30);
      await expect(list).not.toContainText(last);
      await page.getByRole("button", { name: /عرض المزيد/ }).click();
      await expect(picks).toHaveCount(60);
      await page.getByLabel("اسم المندوب أو مندوبه الرئيسي").fill(last);
      await expect(picks).toHaveCount(1);
      await expect(picks.first()).toContainText(last);
      const warning = page.getByText(/خارج نتائج البحث/);
      await expect(warning).toBeVisible();
      await expect(warning).toContainText(first);
      await expect(page.getByRole("heading", { name: first })).toHaveCount(1);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      ).toBe(true);
      if (process.env.PREVIEW89) {
        await warning.evaluate((node) =>
          node.scrollIntoView({ block: "center", behavior: "instant" }),
        );
        await page.screenshot({
          path: `${process.env.PREVIEW89}/${width === 360 ? "phone" : "desktop"}89.png`,
        });
      }
      await picks.first().click();
      await expect(page).toHaveURL(new RegExp(`courierId=${courierId(500)}`));
      await expect(page.getByRole("heading", { name: last })).toHaveCount(1);
      await expect(warning).toHaveCount(0);
    });
});
