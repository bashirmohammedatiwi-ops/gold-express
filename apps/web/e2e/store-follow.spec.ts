import type { StoreWorkItem } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { ADMIN, MANAGER } from "./helpers.ts";

const arrival: StoreWorkItem = {
  kind: "arrive",
  subject: "فرع الموصل",
  subjectId: "411",
  toBranchId: null,
  done: 12,
  waiting: 0,
  at: "2030-01-01T09:00:00.000Z",
  isLate: false,
};
const load: StoreWorkItem = {
  ...arrival,
  kind: "load",
  subject: "فرع بغداد",
  subjectId: "412",
  toBranchId: 18,
};

async function desk(page: Page, url: string) {
  const jobs: StoreWorkItem[] = [
    arrival,
    load,
    { ...arrival, subjectId: "413", waiting: 1 },
    { ...load, subjectId: "414", done: 0 },
    {
      ...load,
      subject: "فرع بابل",
      subjectId: null,
      at: null,
      done: 0,
      waiting: 9,
      // رقم فرع بابل يطابق رقم رحلة بغداد.
      toBranchId: 412,
    },
    {
      ...load,
      subject: "فرع النجف",
      subjectId: null,
      at: null,
      done: 0,
      waiting: 4,
      toBranchId: 20,
    },
    {
      ...arrival,
      kind: "to_merchant",
      subject: "الوردة",
      subjectId: "411",
      at: null,
      done: 0,
      waiting: 5,
    },
  ];
  await page.route("**/api/store-work?*", (route) => route.fulfill({ json: jobs }));
  const starts: string[] = [];
  await page.route(/\/api\/(scan-sessions|trips)(\?|$)/, (route) => {
    if (route.request().method() !== "POST") return route.continue();
    starts.push(route.request().url());
    return route.abort();
  });
  await page.goto(url);
  return starts;
}

test.describe("متابعة عمل المخزن", () => {
  test.use({ storageState: MANAGER.session });
  test("رقم الوجهة قد يطابق رقم رحلة أخرى دون خلط الصفوف عند البحث", async ({ page }) => {
    await desk(page, "/store");
    const trip = page.getByRole("button", { name: /رحلة 412/ });
    const branch = page.getByRole("button", { name: /حمّل إلى فرع بابل/ });
    await expect(trip).toBeVisible();
    await expect(branch).toBeVisible();
    const search = page.getByLabel("ابحث عن فرع أو مندوب أو تاجر");
    await search.fill("النجف");
    await expect(page.getByRole("button", { name: /حمّل إلى فرع النجف/ })).toBeVisible();
    await expect(trip).toHaveCount(0);
    await expect(branch).toHaveCount(0);
    await search.clear();
    await expect(trip).toHaveCount(1);
    await expect(branch).toHaveCount(1);
  });
  test("رحلات اكتمل مسحها ووجهات بلا رحلة مع بحث عربي دون بدء المسح", async ({ page }) => {
    const starts = await desk(page, "/store");
    await expect(
      page.getByRole("button", { name: /^راجع الرحلة: استلم من فرع الموصل/ }),
    ).toBeVisible();
    const review = page.getByRole("button", { name: /^اكتمل المسح/ });
    await review.press("Enter");
    await expect(review).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText(/بانتظار إغلاق المطابقة: 1 .*بانتظار الانطلاق: 1/)).toBeVisible();
    await expect(page.getByRole("button", { name: /رحلة 411/ })).toBeEnabled();
    await expect(page.getByRole("button", { name: /رحلة 412/ })).toBeEnabled();
    await expect(page.getByRole("button", { name: /رحلة 41[34]/ })).toHaveCount(0);
    if (process.env.PREVIEW40)
      await page.screenshot({ path: `${process.env.PREVIEW40}/store40.png` });
    await page.getByRole("button", { name: /^بلا رحلة/ }).click();
    await expect(page.getByText("شحنات تنتظر فتح رحلة: 13")).toBeVisible();
    const search = page.getByLabel("ابحث عن فرع أو مندوب أو تاجر");
    await search.fill("بابل");
    await expect(page.getByText("شحنات تنتظر فتح رحلة: 9")).toBeVisible();
    await page.getByRole("button", { name: "ألغِ التصفية" }).click();
    await expect(search).toHaveValue("بابل");
    await search.fill("٤١١");
    await expect(page.getByRole("button", { name: /رحلة 411/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /رحلة 412|الوردة/ })).toHaveCount(0);
    expect(starts).toEqual([]);
  });
});

test.describe("متابعة الإدارة من الهاتف", () => {
  test.use({ storageState: ADMIN.session, viewport: { width: 360, height: 780 } });
  test("ترى حالة الرحلة دون أزرار تنفيذ أو تمرير أفقي", async ({ page }) => {
    const starts = await desk(page, "/store?branchId=7");
    await page.getByRole("button", { name: /^اكتمل المسح/ }).click();
    await expect(page.getByRole("button", { name: /رحلة 411/ })).toBeDisabled();
    await expect(page.getByRole("button", { name: /^راجع الرحلة:/ })).toHaveCount(0);
    const filters = page.getByRole("group", { name: "تصفية أعمال المسح" });
    expect(await filters.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    if (process.env.PREVIEW40)
      await page.screenshot({
        path: `${process.env.PREVIEW40}/store40-mobile.png`,
        fullPage: true,
      });
    expect(starts).toEqual([]);
  });
});
