import { expect, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });

const q = "نخيل";
const columns = "merchant,status";
const conditions = { status: "at_warehouse", direction: "return" };
const url = `/shipments?${new URLSearchParams({ ...conditions, q, columns })}`;

for (const phone of [false, true]) {
  test(
    phone
      ? "الهاتف يمسح النص وحده ويبقي الشروط والأعمدة"
      : "الحاسوب يبحث بالنص وحده ويحتفظ بالأعمدة",
    async ({ page }) => {
      const width = phone ? 360 : 1440;
      await page.setViewportSize({ width, height: 900 });
      await page.route(/\/api\/shipments(\?|$)/, (route) =>
        route.fulfill({ json: { items: [], nextCursor: null } }),
      );
      await page.route(/\/api\/shipments\/totals(\?|$)/, (route) =>
        route.fulfill({ json: { count: 0, isMore: false, amount: null, hidden: 0 } }),
      );
      await page.goto(url);
      const textOnly = page.getByRole("button", { name: "ابحث بالنص فقط" });
      const filtersOnly = page.getByRole("button", { name: "أبقِ الشروط فقط" });
      const reset = page.getByRole("button", { name: "اعرض كل الشحنات" });
      await expect(textOnly).toBeVisible();
      await expect(filtersOnly).toBeVisible();
      await expect(page.getByRole("status")).toHaveText("لا شحنة");
      await page.evaluate(() => document.fonts.ready.then(() => true));
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
      if (process.env.PREVIEW58)
        await page.screenshot({
          path: `${process.env.PREVIEW58}/${phone ? "phone" : "desktop"}58.png`,
        });
      const params = () => Object.fromEntries(new URL(page.url()).searchParams);
      await (phone ? filtersOnly : textOnly).click();
      await expect.poll(params).toEqual(phone ? { ...conditions, columns } : { q, columns });
      await expect(page.getByLabel("البحث عن شحنة")).toHaveValue(phone ? "" : q);
      await expect(textOnly).toHaveCount(0);
      await expect(filtersOnly).toHaveCount(0);
      await reset.click();
      await expect.poll(params).toEqual({ columns });
      await expect(page.getByText("لا توجد شحنات في نطاق عملك حالياً.")).toBeVisible();
      await expect(reset).toHaveCount(0);
    },
  );
}

test("خطأ تحميل النتائج ليس بحثاً فارغاً", async ({ page }) => {
  await page.route(/\/api\/shipments(\?|$)/, (route) =>
    route.fulfill({ status: 503, json: { code: "unavailable", message: "تعذر جلب نتائج البحث" } }),
  );
  await page.goto(url);
  await expect(page.getByText("تعذر جلب نتائج البحث")).toBeVisible();
  await expect(
    page.getByRole("button", { name: /ابحث بالنص فقط|أبقِ الشروط فقط|اعرض كل الشحنات/ }),
  ).toHaveCount(0);
});
