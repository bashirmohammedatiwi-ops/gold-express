import { expect, type Page, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
const merchant = { id: 32, name: "تاجر الملفات", branchId: 7, branchName: "النجف", isActive: true };
const outside = { ...merchant, id: 802, name: "المتجر البعيد", branchId: 9, branchName: "البصرة" };
const stopped = { ...merchant, id: 801, name: "المتجر المتوقف", isActive: false };
const local = { ...merchant, id: 803, name: "متجر النخيل" };

async function pick(page: Page, stores: (typeof merchant)[]) {
  await page.route(/\/api\/merchants(\?|$)/, (r) =>
    r.fulfill({ json: { items: [merchant], nextCursor: null } }),
  );
  await page.route("**/api/merchants/32", (r) => r.fulfill({ json: { ...merchant, stores } }));
  await page.goto("/shipments/files");
  await page
    .getByRole("button", { name: /تاجر الملفات/ })
    .first()
    .click();
}
for (const width of [1440, 360])
  test(`يرفع للمتجر المؤهل وحده ويقفل التغيير أثناء الرفع ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    let release = () => {};
    const wait = new Promise<void>((resolve) => {
      release = resolve;
    });
    const calls: URLSearchParams[] = [];
    await page.route(/\/api\/shipment-uploads\?/, async (r) => {
      if (r.request().method() !== "POST") return r.continue();
      calls.push(new URL(r.request().url()).searchParams);
      await wait;
      await r.fulfill({
        status: 422,
        json: { code: "invalid", message: "ملف تجريبي", fields: { file: "ملف تجريبي" } },
      });
    });
    await pick(page, [outside, stopped, local]);
    const panel = page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: "ملف جديد" }) })
      .last();
    const input = panel.getByLabel("ملف الشحنات", { exact: true });
    await expect(panel.getByText("متجر النخيل", { exact: true })).toBeVisible();
    await expect(panel.getByText(/المتجر البعيد|المتجر المتوقف/)).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    if (process.env.PREVIEW62)
      await page.screenshot({
        path: `${process.env.PREVIEW62}/${width === 360 ? "phone" : "desktop"}62.png`,
      });
    try {
      await input.setInputFiles({
        name: "file.csv",
        mimeType: "text/csv",
        buffer: Buffer.from("A,B"),
      });
      await expect(panel.getByRole("button", { name: "تغيير", exact: true })).toBeDisabled();
      await expect.poll(() => calls.length).toBe(1);
      expect(calls[0]?.get("expectedOriginBranchId")).toBe("7");
      expect(calls[0]?.get("store")).toBe("803");
      expect(calls[0]?.get("merchantId")).toBe("32");
    } finally {
      release();
    }
    await expect(panel.getByText("ملف تجريبي")).toBeVisible();
    await expect(panel.getByRole("button", { name: "تغيير", exact: true })).toBeEnabled();
  });

test("لا يرجع لفرع التاجر إذا كانت المتاجر النشطة خارج الإقليم", async ({ page }) => {
  await page.route("**/api/auth/me", async (r) => {
    const response = await r.fetch();
    const me = await response.json();
    Object.assign(me.user, { scope: "region", branchId: null, regionId: 3 });
    await r.fulfill({ response, json: me });
  });
  await page.route("**/api/branches", (r) =>
    r.fulfill({
      json: [
        { id: 7, regionId: 3, name: "النجف" },
        { id: 9, regionId: 4, name: "البصرة" },
      ],
    }),
  );
  await pick(page, [outside, stopped]);
  await expect(page.getByText("لا يوجد متجر نشط ضمن نطاق عملك.")).toBeVisible();
  await expect(page.getByLabel("ملف الشحنات", { exact: true })).toHaveCount(0);
});

test("صلاحية الكتابة وحدها لا تطلب دليل التجار", async ({ page }) => {
  await page.route("**/api/auth/me", async (r) => {
    const response = await r.fetch();
    const me = await response.json();
    me.user.permissions = ["dashboard.use", "shipments.write"];
    await r.fulfill({ response, json: me });
  });
  const requested: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/merchants")) requested.push(r.url());
  });
  await page.goto("/shipments/files");
  await expect(page.getByText(/تحتاج صلاحية قراءة التجار لاختيار تاجر/)).toBeVisible();
  await expect(page.getByLabel("التاجر", { exact: true })).toHaveCount(0);
  expect(requested).toEqual([]);
});

test("لا يفتح حساب التاجر من السجل ولا ينشئ من يملك الكتابة وحدها", async ({ page }) => {
  await page.route("**/api/auth/me", async (r) => {
    const response = await r.fetch();
    const me = await response.json();
    me.user.permissions = ["dashboard.use", "shipments.write"];
    await r.fulfill({ response, json: me });
  });
  const file = {
    id: 620,
    merchantId: 32,
    name: "تجربة.csv",
    merchantName: "تاجر تجريبي",
    branchName: "النجف",
    byName: "المكتب",
    mayOpen: true,
    createdAt: new Date().toISOString(),
    created: 0,
    refused: 0,
    doubtful: 0,
    ready: 1,
    rows: 1,
    issues: [],
    missing: [],
    columns: [],
  };
  await page.route(/\/api\/shipment-uploads(\?|$)/, (r) =>
    r.fulfill({ json: { items: [file], nextCursor: null } }),
  );
  await page.route("**/api/shipment-uploads/620", (r) => r.fulfill({ json: file }));
  await page.route("**/api/shipment-uploads/620/lines?*", (r) =>
    r.fulfill({ json: { items: [], nextCursor: null } }),
  );
  await page.goto("/shipments/files");
  await expect(page.getByText("تاجر تجريبي")).toBeVisible();
  await expect(page.locator('a[href="/merchants/32"]')).toHaveCount(0);
  await page.getByRole("link", { name: "تجربة.csv" }).click();
  await expect(page.getByText(/يمكنك مراجعة الأسطر وتصحيحها/)).toBeVisible();
  await expect(page.getByRole("button", { name: /^أنشئ/ })).toHaveCount(0);
});
