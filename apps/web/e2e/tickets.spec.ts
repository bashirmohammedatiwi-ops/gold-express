import { expect, test } from "@playwright/test";
import { enterPassword, MANAGER, SUPPORT_PHONE, shot } from "./helpers.ts";

test.describe.configure({ mode: "serial" });

test.describe("موظف الدعم", () => {
  test.beforeEach(async ({ page }) => {
    await enterPassword(page, SUPPORT_PHONE);
    await expect(page).toHaveURL(/follow-ups\/task$/);
  });

  test("يسجل مكالمة ويقول موعد الرد، ثم يجيب عن الأعجل أولاً", async ({ page }) => {
    await page.goto("/support");
    await expect(
      page.getByRole("heading", { level: 1, name: "المندوب عند الزبون الآن" }),
    ).toBeVisible();
    await shot(page, "support-now");
    await page.getByRole("button", { name: "سجل مكالمة" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "الزبون" }).click();
    await dialog.getByLabel("ماذا يريد؟").selectOption({ label: "شيء آخر" });
    await dialog.getByLabel("اسمه").fill("حيدر كاظم");
    await dialog.getByLabel("هاتفه").fill("07701234567");
    await dialog.getByLabel("ماذا قال؟").fill("هددني المندوب بسلاح عند الباب");
    await shot(page, "ticket-open");
    await dialog.getByRole("button", { name: "احفظ" }).click();
    await expect(page.getByRole("dialog")).toContainText("أولويتها: طارئ");
    await shot(page, "ticket-opened");
    await page.getByRole("button", { name: "تم" }).click();

    await page.getByRole("button", { name: /أظهر رقمه/ }).click();
    await expect(page.getByRole("link", { name: /اتصل/ })).toHaveAttribute("href", /^tel:07\d{9}$/);
    await page.getByLabel("الجواب الذي قلته له").fill("المبلغ في الوصل هو الصحيح، وأكده التاجر");
    await page.getByRole("button", { name: "أجبته" }).click();
    await expect(page.getByRole("status")).toContainText("هذه التذكرة التالية");
  });

  test("شكوى على مدير الفرع تصل الإدارة، ولا يراها هو", async ({ page, browser }) => {
    const boss = await browser.newContext({ storageState: MANAGER.session });
    const { fullName } = (await (await boss.request.get("/api/auth/me")).json()).user;
    await page.goto("/support");
    await page.getByRole("button", { name: "سجل مكالمة" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "الزبون" }).click();
    await dialog.getByLabel("ماذا يريد؟").selectOption({ label: "شكوى على شخص" });
    await dialog.getByLabel("اسمه").fill("سعاد مهدي");
    await dialog.getByLabel("هاتفه").fill("07701234568");
    await dialog.getByLabel(/على من/).fill(fullName);
    await dialog
      .getByRole("button", { name: /مدير فرع/ })
      .first()
      .click();
    await dialog.getByLabel("ماذا قال؟").fill("رفض أن يسمع شكواي");
    await shot(page, "ticket-complaint");
    await dialog.getByRole("button", { name: "احفظ" }).click();
    const opened = await page.getByRole("heading", { name: /سُجلت برقم/ }).innerText();
    const url = `/api/tickets/${opened.match(/\d+/)?.[0]}`;
    expect((await page.request.get(url)).status()).toBe(200);
    expect((await boss.request.get(url)).status()).toBe(404);
    await boss.close();
  });

  test("ما فيه خسارة لا يُجاب عنه، ويصير قضية", async ({ page }) => {
    await page.goto("/support");
    // العاجل أولاً: تغيير تعذر، والمخزن ينتظر جواب التاجر
    await expect(page.getByRole("heading", { level: 1, name: "تغيير في شحنة" })).toBeVisible();
    await page.getByLabel("الجواب الذي قلته له").fill("المحل يفتح غداً، والعنوان صحيح");
    await page.getByRole("button", { name: "أجبته" }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: "شحنة تالفة أو ناقصة" }),
    ).toBeVisible();
    await expect(page.getByLabel("الجواب الذي قلته له")).toHaveCount(0);
    await shot(page, "support-loss");
    await page.getByRole("button", { name: "افتح قضية" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("نوعها").selectOption({ label: "وصلت تالفة أو ناقصة" });
    await dialog.getByLabel("ماذا حدث؟").fill("وصل نصف الطلب");
    await shot(page, "ticket-case");
    await dialog.getByRole("button", { name: "افتح القضية" }).click();
    await expect(page.getByRole("status")).toContainText("هذه التذكرة التالية");
  });
});

test.describe("المدير", () => {
  test.use({ storageState: MANAGER.session });

  test("تصله الطارئة، وينظر في التقييم السيئ", async ({ page }) => {
    await page.goto("/tickets");
    await expect(page.getByRole("link", { name: /شيء آخر.*حيدر كاظم/ })).toBeVisible();
    await shot(page, "tickets");
    await page.getByRole("button", { name: /تقييم سيئ/ }).click();
    await page.getByRole("link", { name: /سؤال عن سطر في الكشف/ }).click();
    await page.getByRole("button", { name: "نظرت في التقييم" }).click();
    await shot(page, "ticket-review");
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("ماذا فعلنا بعده؟").fill("كلمته واعتذرنا");
    await dialog.getByRole("button", { name: "احفظ" }).click();
    await expect(page.getByRole("button", { name: "نظرت في التقييم" })).toHaveCount(0);
  });
});
