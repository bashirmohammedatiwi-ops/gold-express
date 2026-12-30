import { expect, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
test("البحث السريع عن رقم سطر يطلب الرقم الكامل فقط ويمنع تصحيح نتيجة قديمة", async ({ page }) => {
  const root = "**/api/shipment-uploads/640";
  const seen: string[] = [];
  await page.route(root, (route) =>
    route.fulfill({
      json: {
        id: 640,
        merchantId: 12,
        name: "تجربة البحث.csv",
        merchantName: "دار الكتب",
        ready: 1000,
        rows: 1000,
        readyAmount: 10000000,
        created: 0,
        refused: 0,
        doubtful: 0,
        issues: [],
        columns: [],
        missing: [],
        withoutArea: 0,
      },
    }),
  );
  await page.route(`${root}/lines?*`, (route) => {
    const value = new URL(route.request().url()).searchParams.get("line");
    if (value) seen.push(value);
    return route.fulfill({
      json: {
        items: [
          {
            line: Number(value ?? 2),
            state: "ready",
            fixed: [],
            values: { name: "اختبار", amount: "10000" },
            isAreaKnown: true,
          },
        ],
        nextCursor: null,
      },
    });
  });
  await page.goto("/shipments/files/640");
  const initial = page.getByRole("button", { name: "صحّح السطر 2", exact: true });
  await expect(initial).toBeVisible();
  const search = page.getByRole("searchbox", { name: "رقم السطر في كامل الملف" });
  await search.pressSequentially("1000", { delay: 35 });
  await expect(initial).toHaveCount(0);
  await expect(page.getByRole("button", { name: "صحّح السطر 1000" })).toBeVisible();
  expect(seen).toEqual(["1000"]);
  await search.fill("٠٠٩٩");
  await expect(page.getByRole("button", { name: "صحّح السطر 99" })).toBeVisible();
  await search.fill("٠٩٩");
  await expect(search).toHaveValue("99");
  await expect(page.getByRole("button", { name: "صحّح السطر 99" })).toBeVisible();
  await page.getByRole("button", { name: "ألغِ التصفية" }).click();
  await expect(initial).toBeVisible();
  expect(seen).toEqual(["1000", "99"]);
});
