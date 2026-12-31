import type { StoreWorkItem } from "@dahab/shared";
import { expect, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session, viewport: { width: 360, height: 780 } });
const job: StoreWorkItem = {
  kind: "to_merchant",
  subject: "المتجر الأول",
  subjectId: "123",
  done: 0,
  waiting: 3,
  at: null,
  isLate: false,
  toBranchId: null,
};
const stock: StoreWorkItem = { ...job, kind: "stocktake", subject: null, subjectId: null };

test("فشل التحديث يعلّق المسح والجرد ويحفظ البحث، ورفض الوصول يخفي القائمة", async ({ page }) => {
  await page.clock.install();
  let status = 200;
  let subject = "المتجر الأول";
  await page.route("**/api/store-work?*", (route) =>
    route.fulfill({
      status,
      json:
        status === 200
          ? [{ ...job, subject }, { ...job, subjectId: "124", subject: "آخر" }, stock]
          : { code: "rejected", message: "لم يعد الفرع متاحاً" },
    }),
  );
  await page.goto("/store");
  const search = page.getByLabel("ابحث عن فرع أو مندوب أو تاجر");
  await search.fill("المتجر");
  const refresh = page.getByRole("button", { name: /^آخر تحديث/ });
  const first = page
    .getByRole("list", { name: "أعمال الخارج" })
    .getByRole("button", { name: /سلّم راجع المتجر الأول/ });
  const count = page.getByRole("button", { name: "جرد المخزن" });
  await expect(first).toBeEnabled();
  status = 429;
  await refresh.click();
  await expect(page.getByText(/القائمة السابقة للقراءة فقط/)).toBeVisible();
  await expect(first).toBeDisabled();
  await expect(count).toBeDisabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  if (process.env.PREVIEW49) await page.screenshot({ path: `${process.env.PREVIEW49}/desk49.png` });
  status = 200;
  subject = "المتجر الثاني";
  await refresh.click();
  await expect(search).toHaveValue("المتجر");
  await expect(first).toHaveCount(0);
  await expect(
    page
      .getByRole("list", { name: "أعمال الخارج" })
      .getByRole("button", { name: /سلّم راجع المتجر الثاني/ }),
  ).toBeEnabled();
  await expect(count).toBeEnabled();
  status = 403;
  await refresh.click();
  await expect(page.getByText("لم يعد الفرع متاحاً")).toBeVisible();
  await expect(page.getByText(/المتجر الثاني/)).toHaveCount(0);
  await expect(count).toHaveCount(0);
  status = 429;
  await page.clock.fastForward(31000);
  await expect(page.getByRole("button", { name: "حاول مرة ثانية" })).toBeVisible();
  await expect(page.getByText(/المتجر الثاني/)).toHaveCount(0);
  await expect(search).toHaveCount(0);
});

test("نقرتان فوريتان لا تفتحان مسحين ويزول القفل بعد رفض الطلب", async ({ page }) => {
  await page.route("**/api/store-work?*", (route) => route.fulfill({ json: [job, stock] }));
  const starts: string[] = [];
  let release = () => {};
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/scan-sessions", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    starts.push(route.request().postDataJSON().kind);
    await wait;
    await route.fulfill({
      status: 409,
      json: { code: "conflict", message: "المسح غير متاح الآن" },
    });
  });
  await page.goto("/store");
  const start = page.getByRole("button", { name: /^ابدأ: سلّم راجع/ });
  await expect(start).toBeEnabled();
  const count = page.getByRole("button", { name: "جرد المخزن" });
  try {
    await start.evaluate((button: HTMLButtonElement) => {
      button.click();
      button.click();
    });
    await expect.poll(() => starts).toEqual(["to_merchant"]);
    await expect(page.getByText(/جارٍ فتح المسح/)).toBeVisible();
    await expect(count).toBeDisabled();
  } finally {
    release();
  }
  await expect(page.getByText("المسح غير متاح الآن")).toBeVisible();
  await expect(start).toBeEnabled();
  await count.click();
  await expect(page.getByText(/تعذّر فتح المسح · جرد المخزن/)).toBeVisible();
  await expect.poll(() => starts).toEqual(["to_merchant", "stocktake"]);
});
test("توقف فتح رحلة أثناء فشل تحديث قائمة الوجهات", async ({ page }) => {
  await page.clock.install();
  let failed = false;
  await page.route("**/api/store-work?*", (route) =>
    failed
      ? route.fulfill({ status: 429, json: { code: "later", message: "حاول لاحقاً" } })
      : route.fulfill({
          json: [{ ...job, kind: "load", subject: "بغداد", subjectId: null, toBranchId: 8 }],
        }),
  );
  await page.goto("/store");
  await page.getByRole("button", { name: /^افتح رحلة:/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator('select[name="driverId"]').selectOption({ index: 1 });
  const start = dialog.getByRole("button", { name: "افتحها وابدأ التحميل" });
  await expect(start).toBeEnabled();
  failed = true;
  await page.clock.fastForward(31000);
  await expect(dialog.getByText(/توقّف فتح الرحلة/)).toBeVisible();
  await expect(start).toBeDisabled();
});
