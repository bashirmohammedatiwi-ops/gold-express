import { expect, test } from "@playwright/test";
import {
  ADMIN,
  CASHIER,
  COURIER_PHONE,
  enterPassword,
  MANAGER,
  setUpMfa,
  shot,
} from "./helpers.ts";

test("المدير العام يدخل بكلمة السر ورمز، ثم برمز احتياطي", async ({ page }) => {
  await page.goto("/users");
  await expect(page).toHaveURL(/\/login$/);
  await shot(page, "sign-in");

  await enterPassword(page, ADMIN.phone, "wrong-password");
  await expect(page.getByText("رقم الموبايل أو كلمة السر غير صحيحة")).toBeVisible();
  await enterPassword(page, ADMIN.phone);
  const codes = await setUpMfa(page);
  expect(codes).toHaveLength(8);

  await page.getByRole("button", { name: "خروج" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await enterPassword(page, ADMIN.phone);
  await page.getByLabel("الرمز", { exact: true }).fill(codes[0] ?? "");
  await page.getByRole("button", { name: "متابعة" }).click();
  await expect(page.getByRole("navigation", { name: "الأقسام" })).toBeVisible();
  await page.goto("/account");
  await expect(page.getByText("هذا الجهاز")).toBeVisible();
  await shot(page, "account");
  await page.context().storageState({ path: ADMIN.session });
});

for (const [who, { phone, session }] of [
  ["مدير الفرع", MANAGER],
  ["محاسب الفرع", CASHIER],
] as const) {
  test(`${who} يدخل بكلمة السر ورمز`, async ({ page }) => {
    await enterPassword(page, phone);
    await setUpMfa(page);
    await page.context().storageState({ path: session });
  });
}

test("المندوب لا يدخل لوحة التحكم", async ({ page }) => {
  await enterPassword(page, COURIER_PHONE);
  await expect(page.getByText("حسابك فعّال بدور «مندوب أو سائق»")).toBeVisible();
  await expect(page.getByRole("navigation")).toHaveCount(0);
});
