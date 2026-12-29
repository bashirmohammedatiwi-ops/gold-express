import type { Dispatch, DispatchArea } from "@dahab/shared";
import { expect, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
const courier = {
  courierId: "aaea5d45-7064-47f2-8140-4511ec367304",
  courierName: "علي حسن",
  mainName: null,
};
const areas = Array.from(
  { length: 25 },
  (_, index): DispatchArea => ({
    areaId: index + 1,
    areaName: `منطقة رقم ${index + 1}`,
    isCenter: true,
    count: 1,
    amount: 1000,
    unplanned: 0,
    planned: [
      {
        ...courier,
        count: 1,
        overCash: index === 24,
        ...(index === 24 && {
          courierName: "أحمد صالح",
          courierId: "cab7c540-7ff7-4125-a474-6ad3efd0df35",
        }),
      },
    ],
    candidates: [],
  }),
);
const board: Dispatch = {
  total: 27,
  unplanned: 2,
  areas: [
    ...areas,
    ...[false, true].map((knowsArea, index) => ({
      areaId: 26 + index,
      areaName: knowsArea ? "الكرادة" : "اليوسفية",
      isCenter: true,
      count: 1,
      amount: 1000,
      unplanned: 1,
      planned: [],
      candidates: [{ ...courier, room: 8, knowsArea, cashFull: false, priority: null }],
    })),
  ],
};

test("البحث في جميع المناطق والحمولات والتصفية دون توزيع خارج الاختيار", async ({ page }) => {
  let reads = 0;
  await page.route("**/api/dispatch?*", (route) => {
    reads++;
    return route.fulfill({ json: board });
  });
  await page.goto("/dispatch?day=2030-01-01");
  const search = page.getByRole("searchbox", { name: "اسم المنطقة أو المندوب" });
  const moves = page.getByRole("button", { name: /^غيّر توزيع/ });
  const suggest = page.getByRole("button", { name: "وزّعها حسب المناطق" });
  const more = page.getByRole("button", { name: "عرض المزيد من المناطق" });
  await expect(suggest).toBeVisible();
  await expect(moves).toHaveCount(11);
  if (process.env.PREVIEW51)
    await page.screenshot({ path: `${process.env.PREVIEW51}/board51.png` });
  await more.press("Enter");
  await expect(moves).toHaveCount(23);
  await more.click();
  await expect(moves).toHaveCount(25);
  await page.getByRole("button", { name: "طيّ المناطق" }).click();
  await expect(moves).toHaveCount(11);
  await search.fill("رقم ٢٥");
  await expect(moves).toHaveAccessibleName("غيّر توزيع منطقة رقم 25");
  await expect(suggest).toHaveCount(0);
  await search.fill("احمَد");
  await expect(moves).toHaveCount(1);
  await page.getByRole("button", { name: /^تجاوز حد النقد/ }).click();
  await expect(page.getByText("فوق حد نقده")).toBeVisible();
  await search.fill("علي");
  await expect(page.getByText("لا منطقة بهذا الاختيار.")).toBeVisible();
  await page.getByRole("button", { name: "مسح التصفية" }).click();
  await expect(suggest).toBeVisible();
  await page.setViewportSize({ width: 360, height: 780 });
  await page.getByRole("button", { name: /^تحتاج قراراً/ }).click();
  await expect(page.getByRole("heading", { name: /اليوسفية/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /الكرادة/ })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  if (process.env.PREVIEW51)
    await page.screenshot({ path: `${process.env.PREVIEW51}/board51-mobile.png` });
  expect(reads).toBe(1);
});

test("تبديل يوم التوزيع يغلق نافذة النقل القديمة ولو تطابق رقم المنطقة", async ({ page }) => {
  await page.route("**/api/dispatch?*", (route) => route.fulfill({ json: board }));
  await page.goto("/dispatch?day=2030-01-01");
  await page
    .getByRole("button", { name: /^غيّر توزيع/ })
    .first()
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.evaluate(() => window.history.replaceState(null, "", "/dispatch?day=2030-01-02"));
  await expect(page.getByLabel("يوم التوزيع")).toHaveValue("2030-01-02");
  await expect(page.getByRole("button", { name: /^غيّر توزيع/ }).first()).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("يوم توزيع سابق للقراءة دون تنفيذ", async ({ page }) => {
  await page.route("**/api/dispatch?*", (route) => route.fulfill({ json: board }));
  await page.goto("/dispatch?day=2020-01-02");
  await expect(page.getByText(/يوم سابق للقراءة فقط/)).toBeVisible();
  await expect(page.getByText("الكرادة", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: /أسند بالمسح|^غيّر توزيع|وزّعها حسب المناطق/ }),
  ).toHaveCount(0);
});
