import { expect, test } from "@playwright/test";
import {
  ADMIN,
  enterPassword,
  MANAGER,
  openSection,
  SUPPORT_PHONE,
  shot,
  showAllDecisions,
} from "./helpers.ts";

test("الدعم يوقف موظف تاجر بطلب صاحبه، ولا يوقف صاحب الحساب", async ({ page }) => {
  await enterPassword(page, SUPPORT_PHONE);
  await openSection(page, "إدارة التجار");
  await page.getByRole("searchbox").first().fill("أزياء ليان النجف");
  await page
    .getByRole("link", { name: /أزياء ليان النجف/ })
    .first()
    .click();
  const team = page.locator("section", { hasText: "من يعمل بحسابه" });
  await expect(team.getByText("صاحب الحساب")).toBeVisible();
  await expect(team.getByRole("button", { name: /إيقاف أزياء/ })).toHaveCount(0);
  await shot(page, "merchant-team", true);
  await team.getByRole("button", { name: "إيقاف سيف رائد" }).click();
  await page.getByLabel(/كيف تأكدت/).fill("اتصل من رقمه المسجل عندنا");
  await shot(page, "merchant-team-stop");
  await page.getByRole("button", { name: "أوقفه الآن" }).click();
  await expect(team.getByText("أوقفناه بطلب التاجر")).toBeVisible();
});

test("المدير يعرف أن نظام تاجر توقف، والدعم يوقف مفتاحه بطلبه", async ({ browser, page }) => {
  const context = await browser.newContext({ storageState: MANAGER.session });
  const manager = await context.newPage();
  await manager.goto("/");
  await showAllDecisions(manager);
  await expect(manager.getByText(/أنظمة تجار توقف ربطها معنا/)).toBeVisible();
  await manager.getByRole("link", { name: "اتصل بالتاجر" }).click();
  await expect(manager.getByText("توقف لاستعمال غريب")).toBeVisible();
  await expect(manager.getByRole("button", { name: /إيقاف مفتاح/ })).toHaveCount(0);

  await enterPassword(page, SUPPORT_PHONE);
  await page.waitForURL((url) => url.pathname !== "/login");
  await page.goto(new URL(manager.url()).pathname);
  const systems = page.locator("section", { hasText: "أنظمة مربوطة بحسابه" });
  await shot(page, "merchant-keys", true);
  await systems.getByRole("button", { name: "إيقاف مفتاح متجر الموقع" }).click();
  await page.getByLabel(/ومن طلب ذلك/).fill("اتصل من رقمه المسجل، ومبرمجه ترك العمل");
  await shot(page, "merchant-keys-stop");
  await page.getByRole("button", { name: "أوقفه الآن" }).click();
  await expect(systems).toHaveCount(0);
});

test("توقفت الرموز عن صاحب حساب: يفتحها له الدعم من صفحة التاجر", async ({ page }) => {
  for (let i = 0; i < 11; i++) {
    // الرفض بعد الخامسة يُحسب أيضاً، فيصل حد اليوم
    await page.request.post("/api/merchant-app/auth/code", { data: { phone: "07821000030" } });
  }
  await enterPassword(page, SUPPORT_PHONE);
  await openSection(page, "إدارة التجار");
  await page.getByRole("searchbox").first().fill("أزياء ليان النجف");
  await page
    .getByRole("link", { name: /أزياء ليان النجف/ })
    .first()
    .click();
  const team = page.locator("section", { hasText: "من يعمل بحسابه" });
  await expect(team.getByText("توقفت عنه الرموز اليوم")).toBeVisible();
  await shot(page, "merchant-team-codes", true);
  await team.getByRole("button", { name: "افتح الرموز" }).click();
  await page.getByLabel(/كيف تأكدت/).fill("اتصل من رقمه المسجل عندنا");
  await shot(page, "merchant-team-codes-open");
  await page.getByRole("dialog").getByRole("button", { name: "افتح الرموز" }).click();
  await expect(team.getByText("توقفت عنه الرموز اليوم")).toHaveCount(0);
});

test("رقم موظف عندنا طُلب في فريق تاجر ينتظر الإدارة", async ({ browser }) => {
  const context = await browser.newContext({ storageState: ADMIN.session });
  const page = await context.newPage();
  await page.goto("/");
  await openSection(page, "الموظفون");
  await page.getByRole("link", { name: "أرقام عند التجار" }).click();
  await expect(page.getByText("فريق التاجر أزياء ليان النجف")).toBeVisible();
  await shot(page, "shared-phones");
  await page.getByRole("button", { name: "رفض" }).click();
  await page.getByLabel("سبب الرفض").fill("مندوبه يستلم من هذا التاجر");
  await page.getByRole("dialog").getByRole("button", { name: "رفض" }).click();
  await expect(page.getByText("مرفوض")).toBeVisible();
  await page.getByRole("button", { name: "اسمح به الآن" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "أوافق" }).click();
  await expect(page.getByText("مسموح")).toBeVisible();
  await context.close();
});
