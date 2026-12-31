import { expect, test } from "@playwright/test";
import { helpAt } from "../src/features/help/screens.ts";
import { summaries, summaryAt } from "../src/features/help/summary.ts";
import { ADMIN } from "./helpers.ts";

test("يبقى شرح كل شاشة مطابقاً للفهرس عند الفصل والوراثة", () => {
  for (const key of Object.keys(summaries)) {
    const path = key.replaceAll("*", "12345");
    expect(summaryAt(path)?.path).toBe(key);
    const full = helpAt(path);
    expect(full?.lines[0]).toBe(summaryAt(path)?.about);
    expect(full?.lines.every(Boolean)).toBe(true);
    expect(full?.example).toBeTruthy();
  }
  expect(summaryAt("/shipments/files/12/log")?.path).toBe("/shipments/files/*");
  expect(summaryAt("/unknown")).toBeUndefined();
});
test.use({ storageState: ADMIN.session });
test("يعمل تبديل القائمة عند منع حفظ التفضيلات ويُحمّل الشرح عند الطلب", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (k === "menu") throw new DOMException("blocked", "SecurityError");
      set.call(this, k, v);
    };
  });
  await page.goto("/users");
  await page.getByRole("button", { name: "اطوِ القائمة" }).click();
  await page.getByRole("button", { name: "افتح القائمة" }).click();
  await page.getByRole("button", { name: "استخدم الشريط العلوي" }).click();
  await expect(page.getByRole("button", { name: "استخدم الشريط الجانبي" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  const scripts: string[] = [];
  page.on("request", (req) => {
    if (req.resourceType() === "script") scripts.push(req.url());
  });
  const button = page.getByRole("button", { name: "شرح الشاشة" });
  for (let i = 0; i < 2; i++) {
    await button.click();
    await expect(page.getByRole("dialog", { name: "شرح الشاشة" })).toContainText("مثال:");
    await page.keyboard.press("Escape");
    await expect(button).toBeFocused();
  }
  expect(scripts).toHaveLength(1);
  expect(errors).toEqual([]);
});

import type { MemberNow } from "../src/features/portal/queries.ts";
import { memberFirstDay } from "../src/features/portal/shell/nav.ts";

test("يبقى دليل المتجر المتوقف للطلبات السابقة من دون إدخال أو استيراد", () => {
  const me = {
    job: "order_entry",
    isPartner: false,
    isMerchantActive: false,
    powers: [],
  } as unknown as MemberNow;
  expect(memberFirstDay(me).map((step) => step.href)).toEqual(["/orders", "/orders"]);
  expect(memberFirstDay({ ...me, isMerchantActive: true }).map((step) => step.href)).toEqual(
    expect.arrayContaining(["/orders/new", "/uploads"]),
  );
});
