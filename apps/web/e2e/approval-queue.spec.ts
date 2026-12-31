import { expect, type Page, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session, viewport: { width: 360, height: 780 } });
const courierId = "aaea5d45-7064-47f2-8140-4511ec367304";
const day = "2031-01-01";
const url = `/dispatch/scan?courierId=${courierId}&day=${day}`;
const rows = [{ courierId, courierName: "مندوب الاختبار", assigned: 1, load: 20 }];
async function scan(page: Page, n: string) {
  await page.getByLabel("الماسح").fill(n);
  await page.keyboard.press("Enter");
}
test("يمنع روابط اليوم غير الصالح والعمل دون صلاحية قبل طلب المندوبين", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (r) => requests.push(new URL(r.url()).pathname));
  for (const value of ["2031-02-29", "2001-03-04", "bad"]) {
    await page.goto(url.replace(day, value));
    await expect(page.getByText(/اختر يوم توزيع صحيحاً/)).toBeVisible();
  }
  await page.route("**/api/auth/me", async (route) => {
    const response = await route.fetch();
    const me = await response.json();
    me.user.permissions = ["dashboard.use", "branches.read"];
    await route.fulfill({ response, json: me });
  });
  await page.goto(url);
  await expect(page.getByText(/لمشرف التوزيع/)).toBeVisible();
  expect(
    requests.filter((x) => x.startsWith("/api/dispatch") || x.startsWith("/api/couriers")),
  ).toEqual([]);
});
test("لا تعتمد القائمة قبل آخر رد ولا تنتقل المسحات ليوم أو مستخدم آخر", async ({ page }) => {
  await page.route("**/api/dispatch/available?*", (r) => r.fulfill({ json: rows }));
  let release = () => {};
  const blocked = new Promise<void>((resolve) => {
    release = resolve;
  });
  const counts: number[] = [];
  await page.route("**/api/dispatch/pick", async (r) => {
    const { code, picked } = r.request().postDataJSON();
    counts.push(picked);
    if (code === "200") await blocked;
    await r.fulfill({
      json: { number: code, name: "اسم تجريبي", answer: "picked", message: null },
    });
  });
  await page.goto(url);
  const approve = page.getByRole("button", { name: /أسندها إليه/ });
  await scan(page, "100");
  await expect(approve).toBeEnabled();
  try {
    await scan(page, "200");
    await scan(page, "300");
    await expect(approve).toBeDisabled();
    await expect(page.getByRole("button", { name: /^القائمة/ })).toBeDisabled();
    await expect(page.getByText(/جارٍ التحقق من 2/)).toBeVisible();
  } finally {
    release();
  }
  await expect(approve).toHaveText(/3$/);
  expect(counts).toEqual([0, 1, 2]);
  await page.reload();
  await expect(approve).toHaveText(/3$/);
  await page.goto(url.replace(day, "2031-01-02"));
  await expect(approve).toHaveText(/0$/);
  await page.route("**/api/auth/me", async (route) => {
    const response = await route.fetch();
    const me = await response.json();
    me.user.id = "af45dd33-7cb9-4eef-8cab-b29537841011";
    await route.fulfill({ response, json: me });
  });
  await page.goto(url);
  await expect(approve).toHaveText(/0$/);
});
test("نجاح الاعتماد يزيل الشحنة قبل تعذر تحديث المندوبين", async ({ page }) => {
  let failed = false;
  await page.route("**/api/dispatch/available?*", (r) =>
    failed
      ? r.fulfill({ status: 503, json: { code: "retry", message: "تعذر التحديث" } })
      : r.fulfill({ json: rows }),
  );
  await page.route("**/api/dispatch/pick", (r) =>
    r.fulfill({ json: { number: "123456789012", name: null, answer: "picked", message: null } }),
  );
  const result = {
    items: [{ number: "123456789012", outcome: "changes", code: null, message: null }],
    courier: { courierId, courierName: "مندوب الاختبار", before: 1, after: 2, load: 20 },
  };
  await page.route("**/api/shipments/bulk/preview", (r) => r.fulfill({ json: result }));
  await page.route("**/api/shipments/bulk", (r) => {
    failed = true;
    return r.fulfill({ json: result });
  });
  await page.goto(url);
  await scan(page, "123456789012");
  const approve = page.getByRole("button", { name: /أسندها إليه/ });
  await approve.click();
  await page.getByRole("button", { name: /نفّذ على/ }).click();
  const retry = page.getByRole("button", { name: "حاول مرة ثانية" });
  await expect(retry).toBeVisible();
  failed = false;
  await retry.click();
  await expect(approve).toHaveText(/0$/);
});
