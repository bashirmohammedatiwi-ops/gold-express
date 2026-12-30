import { expect, test } from "@playwright/test";
import { ADMIN, shotAll } from "../helpers.ts";
import { codeAfter, enter, firstTime, signIn } from "../portal/merchant.ts";
import { BOSS, COMPANY, staffSite, WORKER } from "./company.ts";

test("يدخل مدير الشركة من جهاز جديد بكلمته ورمز هاتفه", async ({ page }) => {
  await page.goto("/account");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "بوابة شركات التوصيل" })).toBeVisible();
  await shotAll(page, "carrier-sign-in");
  const code = await codeAfter(BOSS.phone, () => enter(page, BOSS.phone));
  await page.getByLabel("الرمز", { exact: true }).fill(code);
  await page.getByRole("button", { name: "ادخل" }).click();
  await expect(page.getByRole("heading", { level: 1, name: COMPANY })).toBeVisible();
  await page.context().storageState({ path: BOSS.session });
});

test("وموظفها، ومن أضافته الإدارة الآن يختار كلمته برمز هاتفه", async ({
  page,
  browser,
  baseURL,
}) => {
  const context = await browser.newContext();
  const other = await context.newPage();
  await signIn(other, WORKER.phone);
  await context.storageState({ path: WORKER.session });
  await context.close();

  // الإدارة تضيف مديراً ثانياً من إعداد الشركة
  const staff = await browser.newContext({
    storageState: ADMIN.session,
    baseURL: staffSite(baseURL),
  });
  const office = await staff.newPage();
  await office.goto("/carriers");
  await office.getByRole("link", { name: `فتح ${COMPANY}` }).click();
  await shotAll(office, "staff-carrier-of-portal");
  await office.getByRole("link", { name: "افتحهم" }).click();
  await office.getByRole("button", { name: "مستخدم جديد" }).click();
  await office.getByLabel("اسمه").fill("زيد قاسم");
  await office.getByLabel("رقم موبايله، يدخل به").fill("0782 900 0029");
  await office.getByRole("radio", { name: /مدير/ }).check();
  await shotAll(office, "staff-carrier-user-new");
  await office.getByRole("button", { name: "أضفه" }).click();
  await expect(office.getByText(/أضفنا زيد قاسم/)).toBeVisible();
  await shotAll(office, "staff-carrier-users");

  await firstTime(page, "07829000029", () => shotAll(page, "carrier-first-time"));
  await expect(page.getByRole("heading", { level: 1, name: COMPANY })).toBeVisible();

  // توقفه الإدارة، فيخرج من جهازه في الحال
  await office.getByRole("button", { name: "أوقف زيد قاسم" }).click();
  await office.getByRole("dialog").getByRole("button", { name: "أوقفه" }).click();
  await expect(office.getByRole("button", { name: "أعده للعمل: زيد قاسم" })).toBeVisible();
  await page.goto("/shipments");
  await expect(page).toHaveURL(/\/login$/);
  await staff.close();
});

test("لا تختلط الجلسات، ولا تُفتح شاشة على غير اسمها", async ({ browser, baseURL }) => {
  const staff = staffSite(baseURL);
  const admin = await (await browser.newContext({ storageState: ADMIN.session })).newPage();
  const boss = await (await browser.newContext({ storageState: BOSS.session })).newPage();
  await admin.goto(`${baseURL}/`);
  await expect(admin).toHaveURL(/carriers\..*\/login$/);
  await boss.goto(`${staff}/`);
  await expect(boss.getByRole("heading", { name: "تسجيل الدخول" })).toBeVisible();

  for (const [page, address] of [
    [boss, `${baseURL}/carriers`],
    [boss, `${baseURL}/orders`],
    [boss, `${baseURL}/carrier-portal/account`],
    [admin, `${staff}/carrier-portal`],
    [admin, `${staff}/carrier-portal/login`],
    [admin, `${staff.replace("//", "//portal.")}/carrier-portal`],
  ] as const) {
    const response = await page.goto(address);
    expect(response?.status(), address).toBe(404);
  }
  await admin.context().close();
  await boss.context().close();
});
