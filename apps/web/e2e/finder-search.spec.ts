import { expect, test } from "@playwright/test";
import { createShipment, MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
test("البحث برقم عربي يعيد استخدام المعاينة بلا تحميل الفروع والمندوبين", async ({ page }) => {
  const n = await createShipment(page);
  const arabic = n.replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩".charAt(Number(d)));
  const hits: string[] = [];
  page.on("request", (r) => {
    const p = new URL(r.url()).pathname;
    if (
      p === "/api/shipments" ||
      p === "/api/branch-names" ||
      /^\/api\/branches\/\d+\/couriers$/.test(p)
    )
      hits.push(p);
  });
  await page.goto("/users");
  const s = page.getByLabel("البحث عن شحنة", { exact: true });
  await s.fill(arabic);
  const region = page.getByRole("region", { name: "أول النتائج" });
  await expect(region.locator(`a[href="/shipments/${n}"]`).first()).toBeVisible();
  expect(hits).toEqual(["/api/shipments"]);
  await s.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/shipments/${n}$`));
  expect(hits.filter((p) => p === "/api/shipments")).toHaveLength(1);
});

test("الإرسال الفوري ينتظر دليل الفروع ولا يفتح بحثاً ألغاه الموظف", async ({ page }) => {
  let resume = () => {};
  const gate = new Promise<void>((done) => {
    resume = done;
  });
  await page.route("**/api/branch-names", async (route) => {
    await gate;
    await route.continue();
  });
  await page.goto("/users");
  const s = page.getByLabel("البحث عن شحنة", { exact: true });
  const pending = page.waitForRequest("**/api/branch-names");
  await s.fill("راجعة النجف");
  await s.press("Enter");
  await pending;
  await s.press("Escape");
  const loaded = page.waitForResponse("**/api/branch-names");
  resume();
  await loaded;
  await page.waitForLoadState("networkidle");
  await expect(page).toHaveURL(/\/users$/);
  await s.fill("راجعة النجف");
  await s.press("Enter");
  await expect(page).toHaveURL(/atBranchId=/);
  await expect(page).toHaveURL(/direction=return/);
});

test("إذا طابق الرقم وصلاً واحداً تُفتح الشحنة التي ظهرت في المعاينة", async ({ page }) => {
  const shipment = await createShipment(page);
  const alias = await createShipment(page);
  await page.goto("/users");
  await page.route("**/api/shipments?*", async (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.get("q") !== alias) return route.continue();
    url.searchParams.set("q", shipment);
    const response = await route.fetch({ url: url.href });
    return route.fulfill({ response });
  });
  const s = page.getByLabel("البحث عن شحنة", { exact: true });
  await s.fill(alias);
  await expect(
    page
      .getByRole("region", { name: "أول النتائج" })
      .locator(`a[href="/shipments/${shipment}"]`)
      .first(),
  ).toBeVisible();
  await s.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/shipments/${shipment}$`));
});
