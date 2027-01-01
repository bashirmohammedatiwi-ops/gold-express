import {
  formatMoney,
  type OwnMerchantList,
  type OwnMoney,
  type OwnShipmentList,
} from "@dahab/shared";
import { expect, test } from "@playwright/test";
import { shotAll } from "../helpers.ts";
import { codeAfter, firstTime, openSection, own, PARTNER } from "./merchant.ts";

test.use({ storageState: PARTNER.session });

/** له حساب عندنا قبل المنصة، وسألته في بيانات التجربة أن تعمل باسمه */
const ASKED = { phone: "07821000031", name: "دار الكتاب النجف" };

test("الشريك يجد تاجره، ويقرأ أين طلباته وكم له", async ({ page }) => {
  await page.goto("/");
  await openSection(page, "التجار");
  await expect(page.getByRole("link", { name: "عطور الياسمين" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "عمولتك من أجورنا" })).toBeVisible();
  // اختبار الإدارة قد غيّرها قبل هذا
  await expect(page.getByText(/^(10% من أجرة|750 د.ع عن) كل طلب/).first()).toBeVisible();
  await shotAll(page, "partner");

  // التاجر، ثم مكان من أماكن طلباته، ثم طلب منها
  await page.getByRole("link", { name: "عطور الياسمين" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "عطور الياسمين" })).toBeVisible();
  await shotAll(page, "partner-shop");
  const places = page.getByRole("navigation", { name: "أين الطلبات" });
  const withCourier = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      /^\/api\/merchant-app\/partner\/merchants\/\d+\/shipments$/.test(url.pathname) &&
      url.searchParams.get("place") === "courier"
    );
  });
  await places.getByRole("link", { name: /مع المندوب/ }).click();
  const loaded = await withCourier;
  expect(loaded.ok()).toBe(true);
  const { items }: OwnShipmentList = await loaded.json();
  const order = items[0];
  if (!order) throw new Error("لا يوجد طلب مع المندوب لتاجر الشريك");
  // القائمة السابقة تبقى حتى تصل هذه
  await expect(page.locator("tbody tr", { hasText: "عند الشركة" })).toHaveCount(0);
  await page.locator(`tbody a[href$="/${order.number}"]`).first().click();
  await expect(page.getByText(/^خرج به/)).toBeVisible();
  await expect(page.getByText("الصافي له")).toBeVisible();
  // يقرأ ولا يغيّر
  await expect(page.getByRole("button", { name: "عندي مشكلة" })).toHaveCount(0);
  await expect(page.getByText(/عندك|إليك/)).toHaveCount(0);
  await shotAll(page, "partner-order");
  await page.getByRole("link", { name: "إلى التاجر" }).click();

  // ماله: كل مبلغ يفتح طلباته
  await page.getByRole("link", { name: /لم يُدفع له بعد/ }).click();
  await expect(page.getByText("يخرج ماله في كشوفك من «المال»، وأنت تدفع له.")).toBeVisible();
  await page.getByRole("button", { name: /عند المندوبين/ }).click();
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await shotAll(page, "partner-shop-money");
});

test("يبحث برقم طلب ولا يعرف لمن هو، فيفتح صاحبه على الطلب نفسه", async ({ page }) => {
  await page.goto("/partner");
  const { items } = await own<OwnMerchantList>(page, "/partner/merchants");
  const shop = items.find(({ name }) => name === "مفروشات الرافدين");
  const orders = await own<OwnShipmentList>(
    page,
    `/partner/merchants/${shop?.merchantId}/shipments`,
  );
  const number = orders.items[0]?.number ?? "";
  await page.getByRole("searchbox").fill(number);
  await expect(page.getByRole("link", { name: "عطور الياسمين" })).toHaveCount(0);
  await page.getByRole("link", { name: "مفروشات الرافدين" }).click();
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await page.locator("tbody a").first().click();
  await expect(page.getByText(number)).toBeVisible();
});

test("يضيف تاجراً جديداً فيعمل فوراً، ومن له حساب عندنا يُسأل هو أولاً", async ({
  page,
  browser,
  baseURL,
}) => {
  await page.goto("/partner");
  await page.getByRole("button", { name: "أضف تاجراً" }).click();
  await page.getByLabel("اسم متجره").fill("ساعات دجلة");
  // لا يصادف رقماً سبق ربطه بتاجر آخر في اختبارات الإدارة.
  const phone = `0784${String(Date.now()).slice(-7)}`;
  await page.getByLabel("هاتف صاحبه").fill(phone);
  await page.getByLabel("المحافظة").selectOption("najaf");
  await page.getByLabel("المنطقة").selectOption("حي السلام");
  await page.getByLabel("أين نستلم منه؟").fill("شارع السوق، قرب المصرف");
  await shotAll(page, "partner-add");
  await page.getByRole("button", { name: "أضفه" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "ساعات دجلة" })).toBeVisible();
  await expect(page.getByText("لا طلب له عندنا الآن.")).toBeVisible();

  // من سُئل قبل: لا يرى الشريك منه غير ما كتبه هو
  await page.goto("/partner?view=waiting");
  await expect(page.getByText(ASKED.name)).toBeVisible();
  await expect(page.getByRole("link", { name: ASKED.name })).toHaveCount(0);

  // صاحبه يقرأ ما يستطيعه الشريك، ويوافق برمز هاتفه
  const context = await browser.newContext({
    ...{ baseURL: baseURL ?? "", storageState: { cookies: [], origins: [] } },
  });
  const his = await context.newPage();
  await firstTime(his, ASKED.phone);
  await expect(his.getByText("منصة سوق دجلة يطلب أن يعمل باسمك")).toBeVisible();
  await his.getByRole("button", { name: "راجعه وأجب" }).click();
  const code = await codeAfter(ASKED.phone, () =>
    his.getByRole("button", { name: "أوافق", exact: true }).click(),
  );
  await his.getByLabel(/الرمز/).fill(code);
  await shotAll(his, "partner-consent");
  await his.getByRole("button", { name: "أوافق", exact: true }).click();
  await expect(his.getByRole("dialog")).toHaveCount(0);
  await context.close();

  await page.goto("/partner");
  await page.getByRole("link", { name: ASKED.name }).click();
  // له حساب قبل المنصة، فماله له هو
  await expect(page.getByText("يخرج له هو", { exact: true })).toBeVisible();
});

test("كشف الشريك: ما وصل لتجاره وعمولته معاً، وكل سطر يدل على طلبه", async ({ page }) => {
  await page.goto("/money");
  const { available } = await own<OwnMoney>(page, "/money");
  expect(available).toBeGreaterThan(0);
  await page.getByRole("button", { name: /^اطلب/ }).click();
  await shotAll(page, "partner-ask-money");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /أرسل|اطلب/ })
    .click();
  await page.locator('a[href^="/money/payouts/"]').first().click();
  await expect(page.getByRole("heading", { level: 1, name: /كشف/ })).toBeVisible();
  await expect(page.getByText(/عمولتك عن طلب تاجرك/).first()).toBeVisible();
  await expect(page.getByText("عطور الياسمين").first()).toBeVisible();
  await shotAll(page, "partner-payout");
  // سطر العمولة يفتح التاجر صاحب الطلب
  await page.locator('a[href^="/partner?q="]').first().click();
  await expect(page).toHaveURL(/\/partner\?q=\d+/);
  await page.getByRole("link", { name: /مفروشات الرافدين|عطور الياسمين/ }).click();
  await expect(page.locator("tbody tr")).toHaveCount(1);
  // الرئيسية تقول ما طلبه وأين وصل، لا «جاهز لك: 0» كأن ماله ضاع
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "المال الذي طلبته" })).toBeVisible();
  await expect(page.getByText(formatMoney(available), { exact: true })).toBeVisible();
  await expect(page.getByText("يراجعه الفرع الآن.")).toBeVisible();

  // الإلغاء يُسأل عنه: ضغطة بالخطأ تُضيع دوره
  await page.goto("/money");
  const cancel = page.getByRole("button", { name: "ألغِ طلب المال" });
  await cancel.click();
  const sure = page.getByRole("dialog", { name: /^إلغاء طلب/ });
  await expect(sure).toContainText(formatMoney(available));
  await shotAll(page, "portal-cancel-money");
  await sure.getByRole("button", { name: "لا", exact: true }).click();
  await expect(sure).toHaveCount(0);
  expect((await own<OwnMoney>(page, "/money")).open).not.toBeNull();
  await cancel.click();
  await sure.getByRole("button", { name: "نعم، ألغه" }).click();
  await expect(sure).toHaveCount(0);
  await expect(cancel).toHaveCount(0);
  expect((await own<OwnMoney>(page, "/money")).open).toBeNull();
});

test("الشريك يبحث عن قسم بلوحة المفاتيح ويرجع إلى نفس الشاشة", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: /ابحث عن قسم/ }).first()).toBeVisible();
  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog");
  const field = dialog.getByLabel("اسم القسم");
  await field.fill("تجار");
  const link = dialog.getByRole("link").first();
  await expect(link).toBeVisible();
  await field.press("ArrowDown");
  await expect(link).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});
