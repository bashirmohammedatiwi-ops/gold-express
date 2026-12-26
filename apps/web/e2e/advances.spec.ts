import type { AdvanceDetail } from "@dahab/shared";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { ADMIN, CASHIER, MANAGER, shot } from "./helpers.ts";

test.use({ storageState: ADMIN.session });

async function openAs(browser: Browser, storageState: string, path: string): Promise<Page> {
  const context = await browser.newContext({ storageState });
  const page = await context.newPage();
  await page.goto(path);
  return page;
}

/** عطور الشرق النجف: لم تُفتح له السلفة في بيانات التجربة */
const MERCHANT = "/merchants/33/money";

test("السلفة: تُفتح للتاجر، ويطلبها فرعه، وتوافق الإدارة، ويسلّمها المحاسب", async ({
  page,
  browser,
}) => {
  const manager = await openAs(browser, MANAGER.session, MERCHANT);
  await expect(manager.getByRole("heading", { name: "دفعاته" })).toBeVisible();
  await expect(manager.getByRole("heading", { name: "السلفة" })).toHaveCount(0);

  await page.goto(MERCHANT);
  await page.getByRole("button", { name: "افتحها له" }).click();
  const terms = page.getByRole("dialog");
  await terms.getByLabel("أعلى سلفة").fill("1000000");
  await terms.getByLabel("السبب").fill("تاجر نعرفه منذ سنوات");
  await terms.getByRole("button", { name: "احفظ" }).click();
  await expect(page.getByText("مفتوحة له، بحد أعلى 1,000,000")).toBeVisible();

  await manager.reload();
  await manager.getByRole("button", { name: "اطلب سلفة" }).click();
  const request = manager.getByRole("dialog");
  await request.getByLabel("المبلغ").fill("20000");
  await request.getByLabel("رأيك في التاجر").fill("شحناته ثابتة");
  await shot(manager, "advance-request");
  await request.getByRole("button", { name: "أرسل الطلب" }).click();
  await expect(manager.getByText("سلفة 20,000")).toBeVisible();
  await expect(manager.getByRole("button", { name: "وافق" })).toHaveCount(0);

  await page.goto("/advances?view=requested");
  await page.getByRole("button", { name: /عطور الشرق/ }).click();
  await expect(page.getByRole("definition").filter({ hasText: "شحناته ثابتة" })).toBeVisible();
  await page.getByText("كيف حُسب السقف").click();
  await shot(page, "advance-decide");
  await page.getByRole("button", { name: "وافق", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "أوافق" }).click();
  await page.goto("/advances?view=approved");
  await expect(page.getByText("جاهزة للصرف").first()).toBeVisible();

  const cashier = await openAs(browser, CASHIER.session, "/payouts");
  await shot(cashier, "advances-to-pay");
  await cashier.getByRole("link", { name: /عطور الشرق النجف، 20,000/ }).click();
  await cashier.getByRole("button", { name: "سلّم السلفة" }).click();
  const pay = cashier.getByRole("dialog");
  await expect(pay.getByText("20,000")).toBeVisible();
  await pay.getByLabel("رقم السند الموقّع").fill("S-120");
  await pay.getByLabel("من استلم المبلغ؟").fill("مهند قاسم");
  await shot(cashier, "advance-pay");
  await pay.getByRole("button", { name: "سلّمتها" }).click();
  await expect(cashier.getByText("بقي عليه 20,000 من 20,000")).toBeVisible();

  await cashier.getByRole("button", { name: "سدد نقداً" }).click();
  await cashier.getByRole("dialog").getByLabel("المبلغ").fill("20000");
  await cashier.getByRole("dialog").getByRole("button", { name: "استلمته" }).click();
  await expect(cashier.getByText("مفتوحة له، بحد أعلى 1,000,000")).toBeVisible();
});

test("الشطب للإدارة وحدها، وبسبب مكتوب", async ({ page, browser }) => {
  await page.goto("/advances?view=open");
  const { items } = await (await page.request.get("/api/advances?view=open")).json();
  const { id, merchantId } = items[0] as AdvanceDetail;
  const manager = await openAs(browser, MANAGER.session, `/merchants/${merchantId}/money`);
  await expect(manager.getByText(/^بقي عليه/)).toBeVisible();
  await expect(manager.getByRole("button", { name: "اشطب الباقي" })).toHaveCount(0);

  // قد يُخصم من شحناته شيء بين فتح الصفحة والضغط، فيُرفض الشطب ويظهر الباقي الجديد
  await expect(async () => {
    await page.goto(`/advances?view=open&id=${id}`);
    await page.getByText("أفعال أخرى").click({ timeout: 5_000 });
    await shot(page, "advance-open");
    await page.getByRole("button", { name: "اشطب الباقي" }).click({ timeout: 5_000 });
    await page.getByRole("dialog").getByLabel("لماذا لا يُسترد؟").fill("أغلق متجره وسافر");
    await page.getByRole("dialog").getByRole("button", { name: "اشطبه" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 3_000 });
  }).toPass({ timeout: 20_000 });
  await page.goto(`/advances?view=done&id=${id}`);
  await expect(page.getByText("شُطب باقيها")).toBeVisible();
  await page.getByText("ما حدث في السلفة").click();
  await expect(page.getByText("أغلق متجره وسافر")).toBeVisible();
  await shot(page, "advance-written-off");
});
