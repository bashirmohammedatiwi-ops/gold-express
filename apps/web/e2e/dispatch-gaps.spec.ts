import type { AreaCouriersList } from "@dahab/shared";
import { expect, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });

const ali = {
  courierId: "aaea5d45-7064-47f2-8140-4511ec367304",
  courierName: "علي حسن",
  priority: 1,
};
const ahmed = {
  courierId: "cab7c540-7ff7-4125-a474-6ad3efd0df35",
  courierName: "أحمد صالح",
  priority: null,
};
const board: AreaCouriersList = {
  gaps: { no_courier: 2, no_priority: 1 },
  items: [
    { areaId: 1, areaName: "الكرادة", isCenter: true, waiting: 17, couriers: [ali, ahmed] },
    { areaId: 2, areaName: "المنصور", isCenter: true, waiting: 9, couriers: [] },
    { areaId: 3, areaName: "أبو غريب", isCenter: false, waiting: 5, couriers: [ahmed] },
    { areaId: 4, areaName: "اليوسفية", isCenter: false, waiting: 3, couriers: [ali] },
    { areaId: 5, areaName: "المحمودية", isCenter: false, waiting: 0, couriers: [] },
  ],
};

test("النواقص حسب الموقع والانتظار والبحث، ولا يتكرر المندوب إذا عمل في منطقتين", async ({
  page,
}) => {
  await page.route("**/api/dispatch/areas?*", (route) => route.fulfill({ json: board }));
  await page.goto("/dispatch/areas");
  const totals = page.getByLabel("إجمالي المناطق المعروضة").locator("dd");
  const missing = page.getByRole("button", { name: /^بلا مندوب/ });
  const priority = page.getByRole("button", { name: /^بلا أولوية/ });
  const rank = page.getByRole("button", { name: /^رتّب / });
  const search = page.getByRole("searchbox", { name: "اسم المنطقة أو المندوب" });
  await expect(totals).toHaveText(["5", "34", "2"]);
  await expect(missing).toContainText("2");
  await expect(priority).toContainText("1");
  await page.getByRole("combobox", { name: "ترتيب المناطق" }).selectOption("coverage");
  await expect(rank.first()).toHaveAccessibleName("رتّب المنصور");
  await expect(rank.last()).toHaveAccessibleName("رتّب الكرادة");
  if (process.env.PREVIEW40)
    await page.screenshot({ path: `${process.env.PREVIEW40}/dispatch40.png` });
  await page.getByRole("combobox", { name: "الموقع", exact: true }).selectOption("outskirts");
  await expect(totals).toHaveText(["3", "8", "2"]);
  await expect(missing).toContainText("1");
  await page.getByRole("button", { name: "فيها شحنات تنتظر" }).click();
  await expect(missing).toContainText("0");
  await expect(totals).toHaveText(["2", "8", "2"]);
  await priority.click();
  await expect(totals).toHaveText(["1", "5", "1"]);
  await expect(rank).toHaveAccessibleName("رتّب أبو غريب");
  await search.fill("اليُوسفيه");
  await expect(page.getByText("لا منطقة بهذا الاختيار.")).toBeVisible();
  await expect(totals).toHaveText(["0", "0", "0"]);
  await page.getByRole("button", { name: "مسح التصفية" }).click();
  await expect(totals).toHaveText(["5", "34", "2"]);
  await expect(rank.first()).toHaveAccessibleName("رتّب الكرادة");
  await page.setViewportSize({ width: 360, height: 740 });
  await search.fill("احمد");
  await expect(totals).toHaveText(["2", "22", "2"]);
  await expect(page.getByText(/البحث وشرط الانتظار للعرض فقط/)).toBeVisible();
  await expect(rank).toHaveCount(2);
  await search.fill("اليُوسفيه");
  await expect(rank).toHaveAccessibleName("رتّب اليوسفية");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});
