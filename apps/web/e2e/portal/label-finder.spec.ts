import type { OwnShipmentList } from "@dahab/shared";
import { expect, test } from "@playwright/test";
import { fitsPhone } from "../helpers.ts";
import { OWNER, own } from "./merchant.ts";

test.use({ storageState: OWNER.session });

test("الملصق يفتح رقماً مطابقاً وحده ولو كان الطلب خارج القائمة", async ({ page }) => {
  await page.goto("/orders?place=back");
  const { items } = await own<OwnShipmentList>(page, "/shipments?place=yours");
  const first = items[0];
  if (!first) throw new Error("no order in demo");
  await page.getByRole("button", { name: "اقرأ ملصقاً" }).click();
  const input = page.getByLabel("رقم الملصق أو الوصل");
  await input.fill("1".repeat(121));
  await expect(page.getByText(/الرمز أطول/)).toBeVisible();
  await expect(page.getByRole("dialog").getByRole("button", { name: "ابحث" })).toBeDisabled();
  await input.fill("TEST-MISSING-888");
  await input.press("Enter");
  await expect(page.getByText(/ماكو طلب بهذا الرقم/)).toBeVisible();
  const arabic = first.number.replace(/\d/g, (d) => String.fromCharCode(1632 + Number(d)));
  await input.fill(arabic);
  await input.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/orders/${first.number}$`));
  await page.goBack();
  await expect(page).toHaveURL(/orders\?place=back$/);
});

test("المطّلع يقرأ الرقم دون إجراءات الطباعة أو النقل", async ({ page }) => {
  await page.route("**/api/merchant-app/me", async (route) => {
    const response = await route.fetch();
    const me = await response.json();
    await route.fulfill({
      response,
      json: { ...me, current: { ...me.current, job: "viewer", powers: [] } },
    });
  });
  await page.goto("/");
  const group = page.getByRole("region", { name: "اختصارات الطلبات" });
  await expect(group.getByRole("button", { name: "اقرأ ملصقاً" })).toBeVisible();
  await expect(group.getByRole("link")).toHaveCount(0);
  await page.goto("/orders");
  const { items } = await own<OwnShipmentList>(page, "/shipments?place=yours");
  const first = items[0];
  if (!first) throw new Error("no order in demo");
  await expect(page.getByText(`#${first.number}`, { exact: true })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /حدد/ })).toHaveCount(0);
});

test("تكرار رقم الوصل يعرض الاختيارات ويحافظ على نطاق المتجر", async ({ page }) => {
  await page.goto("/orders");
  const { items } = await own<OwnShipmentList>(page, "/shipments?place=yours");
  const available = items.slice(0, 2);
  expect(available).toHaveLength(2);
  const matches = available.map((item) => ({ ...item, reference: "TEST-012" }));
  await page.route("**/api/merchant-app/shipments?code=*", (route) =>
    route.fulfill({ json: { items: matches, nextCursor: null } }),
  );
  await page.goto("/orders?storeId=1");
  await page.getByRole("button", { name: "اقرأ ملصقاً" }).click();
  const dialog = page.getByRole("dialog");
  const input = dialog.getByLabel("رقم الملصق أو الوصل");
  await input.fill("TEST-012");
  const request = page.waitForRequest((r) => r.url().includes("shipments?code="));
  await input.press("Enter");
  expect(new URL((await request).url()).searchParams.get("storeId")).toBe("1");
  await expect(dialog.getByRole("link")).toHaveCount(2);
  await fitsPhone(page, "portal-label-choice");
  await input.fill("اختبار");
  await expect(dialog.getByRole("link")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});
