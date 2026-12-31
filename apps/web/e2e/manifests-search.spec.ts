import type { Manifest, ManifestFile, Me } from "@dahab/shared";
import { expect, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
const row: Manifest = {
  id: 53,
  branchId: 7,
  branchName: "النجف",
  courierId: "aaea5d45-7064-47f2-8140-4511ec367304",
  courierName: "علي حسن",
  day: "2030-01-02",
  openedAt: "2030-01-02T09:00:00.000Z",
  leftAt: null,
  count: 51,
  left: 50,
  gone: 0,
  returned: 0,
  delivered: 1,
};
const file: ManifestFile = {
  ...row,
  items: Array.from({ length: 51 }, (_, i) => ({
    number: String(1000000000 + i),
    merchantName: "دار الكتاب",
    recipientName: i === 50 ? "أحمد سالم" : "محمد",
    areaName: "حي السلام",
    address: "قرب المدرسة",
    phone: "07700000000",
    pieces: i === 50 ? 3 : 1,
    codAmount: null,
    ending: i === 50 ? "delivered" : null,
    endedAt: i === 50 ? row.openedAt : null,
  })),
};

test("تبديل البحث يخفي الكشف والتنزيل السابقين حتى اكتمال الطلب الجديد", async ({ page }) => {
  const requests: string[] = [];
  let release = () => {};
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(/\/api\/manifests(\?|$)/, async (route) => {
    const q = new URL(route.request().url()).searchParams.get("q") ?? "";
    requests.push(q);
    if (q) await wait;
    await route.fulfill({
      json: { items: [q ? { ...row, id: 54, courierName: "حسن سالم" } : row], nextCursor: null },
    });
  });
  await page.goto("/manifests");
  const download = page.getByRole("button", { name: "تنزيل Excel أو PDF" });
  const old = page.getByRole("link", { name: "فتح الكشف 53" });
  await expect(old).toBeVisible();
  await expect(download).toBeVisible();
  try {
    await page.getByLabel("رقم الكشف أو أي شحنة فيه").fill("٥٤");
    await expect(old).toHaveCount(0);
    await expect.poll(() => requests).toEqual(["", "54"]);
    await expect(download).toHaveCount(0);
  } finally {
    release();
  }
  await expect(page.getByRole("link", { name: "فتح الكشف 54" })).toBeVisible();
  await expect(download).toBeVisible();
  await expect(page).toHaveURL(/q=54/);
  await expect(old).toHaveCount(0);
});

test("التاريخ غير الموجود والفرع الآخر ورقم الكشف غير الصالح لا تجلب أي سجل", async ({ page }) => {
  const calls: string[] = [];
  page.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (/^\/api\/(branches|manifests)(\/|$)/.test(path)) calls.push(path);
  });
  await page.goto("/manifests?day=2030-02-30");
  await expect(page.getByText(/تاريخ الخروج غير صالح/)).toBeVisible();
  await page.goto("/manifests?branchId=99");
  await expect(page.getByText(/الفرع المحدد غير متاح/)).toBeVisible();
  await page.goto("/manifests/invalid");
  await expect(page.getByText("رقم الكشف غير صالح.")).toBeVisible();
  expect(calls).toEqual([]);
});

test("موظف المخزن يفتح الكشف ويبحث في الصفحة الثانية دون روابط شحنات أو إظهار النقد", async ({
  page,
}) => {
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
  await page.route(/\/api\/manifests(\?|$)/, (route) =>
    route.fulfill({ json: { items: [row], nextCursor: null } }),
  );
  let calls = 0;
  await page.route("**/api/manifests/53", (route) => {
    calls++;
    return route.fulfill({ json: file });
  });
  await page.goto("/manifests");
  await page.getByRole("link", { name: "فتح الكشف 53" }).click();
  const search = page.getByRole("searchbox", { name: /بحث داخل الكشف/ });
  await expect(search).toBeVisible();
  await expect(page.locator("tbody tr")).toHaveCount(50);
  await expect(page.locator('tbody a[href^="/shipments/"]')).toHaveCount(0);
  await page.getByRole("button", { name: "التالي", exact: true }).click();
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await search.fill("١٠٠٠٠٠٠٠٥٠");
  await expect(page.locator("tbody tr")).toContainText("بعد العدّ");
  await expect(page.locator("tbody tr")).toContainText("القطع 3");
  if (process.env.PREVIEW53)
    await page.screenshot({ path: `${process.env.PREVIEW53}/manifest53.png` });
  await page.getByRole("button", { name: /^ما زالت معه/ }).click();
  await expect(page.getByText("لا شحنات تطابق الاختيار.")).toBeVisible();
  await page.getByRole("button", { name: /^سُلّمت/ }).click();
  await search.fill("احمَد");
  await expect(page.locator("tbody tr")).toContainText("أحمد سالم");
  await page.setViewportSize({ width: 360, height: 780 });
  await search.scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  if (process.env.PREVIEW53)
    await page.screenshot({ path: `${process.env.PREVIEW53}/manifest53-mobile.png` });
  await page.getByRole("button", { name: "مسح التصفية" }).click();
  await expect(page.locator("tbody tr")).toHaveCount(50);
  expect(calls).toBe(1);
});
