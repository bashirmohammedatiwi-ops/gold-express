import { expect, test } from "@playwright/test";
import { MANAGER, shot, showAllDecisions } from "./helpers.ts";

test.use({ storageState: MANAGER.session });

test("طلب متأخر يظهر في الرئيسية، فيُسند إلى مندوب، ويُسجل طلب لتاجر اتصل", async ({ page }) => {
  await page.goto("/");
  await showAllDecisions(page);
  await expect(page.getByText("طلبات استلام فات موعدها")).toBeVisible();
  await page.goto("/pickups");
  await shot(page, "pickups");
  await page.getByRole("button", { name: "متأخرة" }).click();
  const late = page.getByRole("row").filter({ hasText: "المكان مغلق" });
  await late.getByRole("button", { name: "أسند مندوباً" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("المندوب").selectOption({ index: 1 });
  await shot(page, "pickup-assign");
  await dialog.getByRole("button", { name: "أسنده إليه" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("button", { name: "غيّر المندوب" })).toBeVisible();

  await page.getByRole("button", { name: "طلب استلام" }).click();
  await dialog.getByLabel("التاجر", { exact: true }).fill("دار الكتاب");
  await dialog.getByRole("button", { name: "دار الكتاب النجف" }).click();
  await dialog.getByLabel("متى نستلمها؟").selectOption({ index: 1 });
  await shot(page, "pickup-ask");
  await dialog.getByRole("button", { name: "سجّل الطلب" }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole("button", { name: "تنتظر الاستلام" }).click();
  await expect(page.getByRole("row").filter({ hasText: "دار الكتاب النجف" })).toHaveCount(1);
});

test("الراجع يخرج مع مندوب، ثم يستلمه تاجر بلا تطبيق فيُكتب اسمه", async ({ page }) => {
  await page.goto("/handovers");
  await shot(page, "handovers");
  await page.getByLabel("النوع").selectOption({ label: "تسليم الراجع" });
  await page
    .getByRole("link", { name: /^فتح الكشف/ })
    .first()
    .click();
  await page.getByRole("button", { name: "أرسله مع مندوب" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("المندوب").selectOption({ index: 1 });
  await dialog.getByRole("button", { name: "أعطه له" }).click();
  await expect(page.getByRole("button", { name: "غيّر المندوب" })).toBeVisible();
  await shot(page, "handover");
  await page.getByRole("button", { name: "استلمه التاجر بلا تطبيق" }).click();
  await dialog.getByLabel("اسمه").fill("أبو حسن");
  await dialog.getByRole("button", { name: "أؤكد 3" }).click();
  await expect(page.getByText("أبو حسن، بلا تطبيق")).toBeVisible();
  await expect(page.getByRole("button", { name: "استلمه التاجر بلا تطبيق" })).toHaveCount(0);
});

test("شحنة غالية عند التاجر: يرى المدير صورتها وختمها، ويبقى قراره في صفحتها", async ({ page }) => {
  await page.goto("/");
  await showAllDecisions(page);
  await expect(page.getByText(/قيمتها عالية|عالية القيمة/).first()).toBeVisible();
  await page.goto("/pickups");
  const waiting = page.getByRole("listitem").filter({ hasText: "ساعات الغري" });
  await expect(waiting).toContainText("1,600,000");
  await expect(waiting.getByRole("img")).toBeVisible();
  await shot(page, "value-check");
  const number = (await waiting.getByRole("link").textContent()) ?? "";
  await waiting.getByRole("button", { name: "وافق على أخذها" }).click();
  await expect(waiting).toHaveCount(0);
  await page.goto(`/shipments/${number}`);
  await expect(page.getByText("عند استلامها من التاجر")).toBeVisible();
  await expect(page.getByText(/^وافق،/)).toBeVisible();
  await shot(page, "shipment-pickup-check");
});
