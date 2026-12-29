import type { Me } from "@dahab/shared";
import { expect, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
const entry = "/shipments/entry?merchantId=32&governorate=najaf";
const lookup = /\/api\/shipments\?.*q=/;

test("يفحص الوصل عند الانتقال فقط، ويخفي التكرار القديم ويعيد الفحص دون حفظ", async ({ page }) => {
  const calls: URLSearchParams[] = [];
  let posts = 0;
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/shipments/entries")) posts++;
  });
  let release = () => {};
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(lookup, async (route) => {
    const params = new URL(route.request().url()).searchParams;
    calls.push(params);
    if (calls.length === 1) {
      await wait;
      return route.fulfill({ status: 422, json: { code: "validation", message: "تعذّر الطلب" } });
    }
    const reference = params.get("q");
    return route.fulfill({
      json: {
        items: [
          { number: "OTHER", merchantId: 40, reference },
          { number: "PARTIAL", merchantId: 32, reference: `${reference}X` },
          { number: "S-48", merchantId: 32, reference },
        ],
        nextCursor: null,
      },
    });
  });
  await page.goto(entry);
  const receipt = page.getByLabel("رقم الوصل", { exact: true });
  await expect(receipt).toBeFocused();
  await receipt.pressSequentially("A48-12");
  expect(calls).toHaveLength(0);
  await receipt.press("Enter");
  await expect(page.getByLabel("هاتف الزبون", { exact: true })).toBeFocused();
  await expect(page.getByText("جارٍ التحقق من رقم الوصل…")).toBeVisible();
  release();
  await expect(page.getByText(/تعذّر التحقق من تكرار الوصل/)).toBeVisible();
  expect(calls).toHaveLength(1);
  expect(calls[0]?.get("merchantId")).toBe("32");
  expect(calls[0]?.get("q")).toBe("A48-12");
  const stores = page.getByLabel("المتجر", { exact: true });
  expect(calls[0]?.get("storeId")).toBe(
    (await stores.count()) ? await stores.inputValue() : "none",
  );
  await page.getByRole("button", { name: "أعد فحص الوصل" }).click();
  const link = page.getByRole("link", { name: "S-48" });
  await expect(link).toHaveAttribute("href", "/shipments/S-48");
  await receipt.fill("A48-13");
  await expect(link).toHaveCount(0);
  await expect(page.getByText("مسجل من قبل في")).toHaveCount(0);
  expect(calls).toHaveLength(2);
  expect(posts).toBe(0);
});

test("لا فحص بصلاحية الكتابة وحدها، وتبقى الحقول قابلة للتحرير", async ({ page }) => {
  let lookups = 0;
  await page.route(lookup, (route) => {
    lookups++;
    return route.fulfill({ json: { items: [], nextCursor: null } });
  });
  await page.route("**/api/auth/me", async (route) => {
    const response = await route.fetch();
    const me: Me = await response.json();
    await route.fulfill({
      response,
      json: {
        ...me,
        user: {
          ...me.user,
          permissions: me.user.permissions.filter((p) => p !== "shipments.read"),
        },
      },
    });
  });
  await page.goto(entry);
  const receipt = page.getByLabel("رقم الوصل", { exact: true });
  await expect(receipt).toBeFocused();
  await receipt.fill("A48-14");
  await receipt.press("Enter");
  await expect(page.getByLabel("هاتف الزبون", { exact: true })).toBeFocused();
  await expect(page.getByRole("button", { name: "احفظ وابدأ التالي" })).toBeEnabled();
  expect(lookups).toBe(0);
  await expect(
    page.locator(
      'header a[href^="/shipments?"],main a[href^="/api/labels"],main a[href^="/shipments/1"]',
    ),
  ).toHaveCount(0);
});

test("الكتابة بلا مرسل لا تفحص الوصل أو تسمح بحفظه", async ({ page }) => {
  const calls: string[] = [];
  page.on("request", (request) => {
    if (
      lookup.test(request.url()) ||
      (request.method() === "POST" && request.url().endsWith("/shipments/entries"))
    )
      calls.push(request.url());
  });
  await page.goto("/shipments/entry");
  const receipt = page.getByLabel("رقم الوصل", { exact: true });
  await receipt.fill("A48-15");
  await receipt.press("Enter");
  await expect(page.getByLabel("هاتف الزبون", { exact: true })).toBeFocused();
  await expect(page.getByRole("button", { name: "احفظ وابدأ التالي" })).toBeDisabled();
  await expect(receipt).toHaveValue("A48-15");
  expect(calls).toEqual([]);
});
