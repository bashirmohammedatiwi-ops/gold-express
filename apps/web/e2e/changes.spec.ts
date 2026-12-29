import { expect, test } from "@playwright/test";
import { enterPassword, MANAGER, SUPPORT_PHONE, shot } from "./helpers.ts";

test.describe.configure({ mode: "serial" });

test("الدعم يغير العنوان من التذكرة، ويبقى ينتظر من بيده الشحنة", async ({ page }) => {
  await enterPassword(page, SUPPORT_PHONE);
  await expect(page).toHaveURL(/follow-ups\/task$/);
  await page.goto("/tickets?topic=change");
  await page
    .getByRole("link", { name: /تغيير في شحنة/ })
    .last()
    .click();
  await page.getByRole("button", { name: "طلب تغيير" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "الزبون" }).click();
  await dialog.getByLabel("ماذا يتغير؟").selectOption({ label: "العنوان" });
  await dialog.getByLabel("العنوان الجديد").fill("مجمع الأطباء، الطابق الأول، عيادة 7");
  await shot(page, "change-ask");
  await dialog.getByRole("button", { name: "غيّرها" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const waiting = page.getByRole("list", { name: "لم تنتهِ" });
  await expect(waiting).toContainText("مجمع الأطباء");
  await shot(page, "change-ticket");
});

test("المتابعة تسجل جواب المندوب بعد مكالمة، ويرجع القديم إذا كان عند الزبون", async ({ page }) => {
  await enterPassword(page, SUPPORT_PHONE);
  await expect(page).toHaveURL(/follow-ups\/task$/);
  await page.goto("/changes");
  const card = page.getByRole("listitem").filter({ hasText: "عمارة النور" });
  await card.getByRole("button", { name: "تعذر" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("السبب").selectOption({ label: "أنا عند الزبون الآن" });
  await dialog.getByLabel("ماذا قال في المكالمة؟").fill("واقف عند بابه الآن");
  await shot(page, "change-trouble");
  await dialog.getByRole("button", { name: "احفظ السبب" }).click();
  await expect(card).toHaveCount(0);
  await page.getByRole("button", { name: "كلها" }).click();
  await expect(card).toContainText("بقيت القيمة القديمة");
});

test.describe("المدير والمخزن", () => {
  test.use({ storageState: MANAGER.session });

  test("يؤكد ما في المخزن، ويرى ما تعذر", async ({ page }) => {
    await page.goto("/store");
    await expect(page.getByText(/ينتظر تأكيدك|بانتظار تأكيدك/)).toBeVisible();
    await shot(page, "store-changes");
    await page.locator('a[href="/changes"]', { hasText: "افتحها" }).click();
    const card = page.getByRole("listitem").filter({ hasText: "باب أسود" });
    await shot(page, "changes");
    await card.getByRole("button", { name: "شاهدت التغيير" }).click();
    await expect(card).toHaveCount(0);
    await page.getByRole("button", { name: "تعذرت" }).click();
    const stuck = page.getByRole("listitem").filter({ hasText: "سوق الصفارين" });
    await expect(stuck).toContainText("تحتاج سؤال التاجر");
    await stuck.getByRole("link").click();
    await expect(page.getByRole("heading", { name: "طلبات التغيير" })).toBeVisible();
    await shot(page, "change-shipment", true);
  });

  test("ما يحتاج قراراً يقول لماذا قبل الحفظ", async ({ page }) => {
    await page.goto("/changes?view=stuck");
    await page.getByRole("listitem").filter({ hasText: "سوق الصفارين" }).getByRole("link").click();
    await page.getByRole("button", { name: "طلب تغيير" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("ماذا يتغير؟").selectOption({ label: "إلغاء الشحنة" });
    await expect(dialog).toContainText("فتعود إلى التاجر راجعة");
    await shot(page, "change-cancel");
    await dialog.getByLabel("سبب الإلغاء").fill("المحل مغلق، والتاجر يريدها");
    await dialog.getByRole("button", { name: "أعدها إلى التاجر" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("list", { name: "لم تنتهِ" })).toContainText("إلغاء الشحنة");
  });
});

test("التاجر طلب إيقاف شحنته من تطبيقه: المتابعة ترفضه بسبب يقرؤه", async ({ page }) => {
  await enterPassword(page, SUPPORT_PHONE);
  await expect(page).toHaveURL(/follow-ups\/task$/);
  await page.goto("/changes?view=asked");
  const card = page.getByRole("listitem").filter({ hasText: "الزبون اشترى من مكان آخر" });
  await shot(page, "change-asked");
  await card.getByRole("button", { name: "لا يُقبل" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("لماذا؟ يقرؤه التاجر").fill("الزبون يؤكد أنه يريدها اليوم");
  await shot(page, "change-refuse");
  await dialog.getByRole("button", { name: "أخبر التاجر" }).click();
  await expect(card).toHaveCount(0);
  await page.getByRole("button", { name: "كلها" }).click();
  await expect(card).toContainText("لم تقبله المتابعة");
});

test("المتابعة تطلب مبلغاً أقل، ولا يتغير قبل موافقة التاجر", async ({ page }) => {
  await enterPassword(page, SUPPORT_PHONE);
  await expect(page).toHaveURL(/follow-ups\/task$/);
  await page.goto("/changes");
  await page.getByRole("button", { name: "كلها" }).click();
  await page
    .getByRole("listitem")
    .filter({ hasText: "اتصل قبل الوصول بنصف ساعة" })
    .getByRole("link")
    .click();
  await page.getByRole("button", { name: "طلب من الزبون" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("ما يدفعه الزبون").fill("20000");
  await dialog.getByLabel("لماذا؟").selectOption({ label: "السعر المتفق أقل" });
  await shot(page, "amount-ask");
  await dialog.getByRole("button", { name: "اطلب موافقة التاجر" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText(/ينتظر رد التاجر/)).toBeVisible();
  await expect(page.getByRole("button", { name: /رمز الموافقة/ })).toBeVisible();
  await shot(page, "amount-waiting", true);
});

test("وافق التاجر والمندوب بلا إنترنت: يقرأ له الموظف الرمز كبيراً", async ({ page }) => {
  // الموافقة تصل من هاتف التاجر، وطريقها كله مجرَّب في courier-day.spec.ts. هنا الشاشة وحدها
  await page.route("**/api/shipments/*/amounts", async (route) => {
    const response = await route.fetch();
    const answer = await response.json();
    const [last, ...past] = answer.items;
    const approved = { ...last, status: "approved", way: "app", answeredByName: "ليث" };
    await route.fulfill({
      response,
      json: { ...answer, items: [approved, ...past], givesCode: true },
    });
  });
  await page.route("**/amounts/approval-code", (route) =>
    route.fulfill({ json: { code: "048213" } }),
  );
  await enterPassword(page, SUPPORT_PHONE);
  await expect(page).toHaveURL(/follow-ups\/task$/);
  await page.goto("/changes");
  await page.getByRole("button", { name: "كلها" }).click();
  await page
    .getByRole("listitem")
    .filter({ hasText: "اتصل قبل الوصول بنصف ساعة" })
    .getByRole("link")
    .click();
  await page.getByRole("button", { name: /المندوب بلا إنترنت/ }).click();
  await expect(page.getByRole("status").filter({ hasText: "اقرأه للمندوب" })).toContainText(
    "048213",
  );
  await shot(page, "approval-code", true);
});
