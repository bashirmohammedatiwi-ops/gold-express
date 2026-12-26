import { expect, test } from "@playwright/test";
import { ADMIN, enterPassword, openSection, SUPPORT_PHONE, shot } from "./helpers.ts";

test("الدعم يوقف موظف تاجر بطلب صاحبه، ولا يوقف صاحب الحساب", async ({ page }) => {
  await enterPassword(page, SUPPORT_PHONE);
  await openSection(page, "التجار");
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

test("رقم موظف عندنا طُلب في فريق تاجر ينتظر الإدارة", async ({ browser }) => {
  const context = await browser.newContext({ storageState: ADMIN.session });
  const page = await context.newPage();
  await page.goto("/");
  await openSection(page, "الفريق");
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
