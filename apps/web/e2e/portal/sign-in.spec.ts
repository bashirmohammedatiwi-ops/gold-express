import { expect, test } from "@playwright/test";
import { ADMIN, PASSWORD, shotAll } from "../helpers.ts";
import { ACCOUNTANT, codeAfter, enter, OWNER, PACKING, signIn } from "./merchant.ts";

/** لوحة الموظفين على المنفذ نفسه باسم آخر */
const staffSite = (baseURL: string | undefined) => (baseURL ?? "").replace("portal.", "");

test("يدخل صاحب الحساب من جهاز جديد بكلمته ورمز هاتفه", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "بوابة التاجر" })).toBeVisible();
  await shotAll(page, "sign-in");
  const code = await codeAfter(OWNER.phone, () => enter(page, OWNER.phone));
  await expect(page.getByRole("heading", { name: "اكتب الرمز" })).toBeVisible();
  await shotAll(page, "sign-in-code");
  await page.getByLabel("الرمز", { exact: true }).fill("000000");
  await page.getByRole("button", { name: "ادخل" }).click();
  await expect(page.getByLabel("الرمز", { exact: true })).toHaveAttribute("aria-invalid", "true");
  await page.getByLabel("الرمز", { exact: true }).fill(code);
  await page.getByRole("button", { name: "ادخل" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "أزياء ليان النجف" })).toBeVisible();
  await page.context().storageState({ path: OWNER.session });
});

test("ويدخل موظفوه، ومن نسي كلمته يختار غيرها برمز هاتفه", async ({ page, browser }) => {
  for (const { phone, session } of [PACKING, ACCOUNTANT]) {
    const context = await browser.newContext();
    const other = await context.newPage();
    await signIn(other, phone);
    await context.storageState({ path: session });
    await context.close();
  }
  await page.goto("/login");
  await page.getByRole("button", { name: "أول مرة، أو نسيت كلمة السر" }).click();
  await page.getByLabel("رقم الموبايل").fill("07700000022");
  const code = await codeAfter("07700000022", () =>
    page.getByRole("button", { name: "أرسل الرمز" }).click(),
  );
  await page.getByLabel("الرمز", { exact: true }).fill(code);
  await page.getByLabel("كلمة السر الجديدة").fill(PASSWORD);
  await shotAll(page, "sign-in-forgot");
  await page.getByRole("button", { name: "احفظ وادخل" }).click();
  await expect(page.getByRole("navigation", { name: "الأقسام" }).first()).toBeVisible();
  // تسجيل الخروج يعيده إلى الدخول
  await page.getByRole("button", { name: "خروج" }).first().click();
  await expect(page.getByRole("heading", { name: "بوابة التاجر" })).toBeVisible();
});

test("لا تختلط الجلستان، ولا تُفتح شاشة على غير اسمها", async ({ browser, baseURL }) => {
  const staff = staffSite(baseURL);
  const admin = await browser.newContext({ storageState: ADMIN.session });
  const merchant = await browser.newContext({ storageState: OWNER.session });

  // الموظف الداخل ليس داخلاً في البوابة، والتاجر الداخل ليس داخلاً في اللوحة
  const inPortal = await admin.newPage();
  await inPortal.goto(`${baseURL}/`);
  await expect(inPortal).toHaveURL(/portal\..*\/login$/);
  const inStaff = await merchant.newPage();
  await inStaff.goto(`${staff}/`);
  await expect(inStaff.getByRole("heading", { name: "تسجيل الدخول" })).toBeVisible();

  // شاشات كل طرف غير موجودة أصلاً على اسم الآخر، ولو كُتب رابطها باليد
  for (const [page, address] of [
    [inStaff, `${baseURL}/shipments`],
    [inStaff, `${baseURL}/users`],
    [inStaff, `${baseURL}/portal/orders`],
    [inPortal, `${staff}/portal`],
    [inPortal, `${staff}/portal/orders`],
    [inPortal, `${staff}/portal/login`],
  ] as const) {
    const response = await page.goto(address);
    expect(response?.status(), address).toBe(404);
    await expect(page.getByText("لا صفحة بهذا الرابط")).toBeVisible();
  }
  await admin.close();
  await merchant.close();
});
