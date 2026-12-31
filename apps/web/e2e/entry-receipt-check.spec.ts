import { expect, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
const pinned = "/shipments/entry?merchantId=32&governorate=najaf";
const lookup = "**/api/shipments/entries/receipt?*";
const reference = "ص ٦٠ / 315 + A";
const number = "1000023584";

for (const phone of [false, true]) {
  test(
    phone
      ? "تصحيح الوصل المكرر على الهاتف دون فقد بقية الحقول"
      : "تصحيح الوصل المكرر بلوحة المفاتيح دون حفظ أو بحث عام",
    async ({ page }) => {
      const width = phone ? 360 : 1440;
      await page.setViewportSize({ width, height: phone ? 800 : 960 });
      const calls: URLSearchParams[] = [];
      const unexpected: string[] = [];
      page.on("request", (request) => {
        const { pathname } = new URL(request.url());
        if (
          pathname === "/api/shipments" ||
          (pathname === "/api/shipments/entries" && request.method() === "POST")
        )
          unexpected.push(pathname);
      });
      await page.route("**/api/shipments/entries?*", (r) =>
        r.fulfill({ json: { count: 0, last: null } }),
      );
      await page.route(lookup, (r) => {
        const params = new URL(r.request().url()).searchParams;
        calls.push(params);
        return r.fulfill({
          json: { number: params.get("reference") === reference ? number : null },
        });
      });
      await page.goto(pinned);
      const receipt = page.getByLabel("رقم الوصل", { exact: true });
      const tel = page.getByLabel("هاتف الزبون", { exact: true });
      await expect(receipt).toBeFocused();
      await receipt.fill(`  ${reference}  `);
      await receipt.press("Enter");
      await expect(tel).toBeFocused();
      await tel.fill("0770");
      const duplicate = page.getByText("مسجل من قبل في", { exact: true });
      await expect(duplicate).toBeVisible();
      const store = page.getByLabel("المتجر", { exact: true });
      expect(calls).toHaveLength(1);
      expect(Object.fromEntries(calls[0] ?? [])).toEqual({
        merchantId: "32",
        reference,
        ...((await store.count()) ? { storeId: await store.inputValue() } : {}),
      });
      const link = page.getByRole("link", { name: new RegExp(number) });
      await expect(link).toHaveAttribute("href", `/shipments/${number}`);
      await expect(link).toHaveAttribute("rel", "noreferrer");
      const correct = page.getByRole("button", { name: "صحّح رقم الوصل" });
      await duplicate.evaluate((el) => el.scrollIntoView({ block: "center" }));
      await expect(correct).toBeInViewport({ ratio: 1 });
      await expect(link).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
      if (process.env.PREVIEW60)
        await page.screenshot({
          path: `${process.env.PREVIEW60}/${phone ? "phone" : "desktop"}60.png`,
        });
      if (phone) await correct.click();
      else {
        await tel.press("Shift+Tab");
        await expect(correct).toBeFocused();
        await page.keyboard.press("Enter");
      }
      await expect(receipt).toBeFocused();
      await page.keyboard.type("B60");
      await expect(receipt).toHaveValue("B60");
      await expect(link).toHaveCount(0);
      await receipt.press("Enter");
      await expect(page.getByText("لم نجد وصلاً مطابقاً.")).toBeVisible();
      await expect(tel).toHaveValue("0770");
      expect(calls).toHaveLength(2);
      expect(unexpected).toEqual([]);
    },
  );
}

test("يلغي فحص الوصل السابق بمجرد تعديل الرقم", async ({ page }) => {
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(lookup, async (route) => {
    const stale = new URL(route.request().url()).searchParams.get("reference") === "OLD";
    if (stale) await gate;
    await route.fulfill({ json: { number: stale ? number : null } });
  });
  await page.goto(pinned);
  const receipt = page.getByLabel("رقم الوصل", { exact: true });
  await expect(receipt).toBeFocused();
  const cancelled = page.waitForEvent("requestfailed", (r) => r.url().includes("reference=OLD"));
  try {
    await receipt.fill("OLD");
    await receipt.press("Enter");
    await expect(page.getByText("جارٍ التحقق من رقم الوصل…")).toBeVisible();
    await receipt.fill("NEW");
    await receipt.press("Enter");
    await expect(page.getByText("لم نجد وصلاً مطابقاً.")).toBeVisible();
  } finally {
    release();
  }
  await cancelled;
  await expect(page.getByText("مسجل من قبل في")).toHaveCount(0);
});
