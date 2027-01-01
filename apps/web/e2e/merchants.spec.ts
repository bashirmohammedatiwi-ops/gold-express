import type { MerchantActivity, MerchantFile } from "@dahab/shared";
import { expect, test } from "@playwright/test";
import { ADMIN, MANAGER, shotAll } from "./helpers.ts";

test.use({ storageState: ADMIN.session });

test("تاجر نثق به وأُعفي من المتابعة: السبب في ملفه وفي القائمة", async ({ page }) => {
  await page.goto("/merchants/32");
  await page.getByRole("button", { name: "تعديل", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("الحالة").selectOption({ label: "موثوق" });
  await dialog.getByLabel("لماذا نثق به؟").fill("معنا منذ سنتين بلا مشكلة");
  await dialog.getByLabel("شحناته المتعثرة").selectOption({ label: "لا يتصل بها أحد" });
  await dialog.getByLabel("سبب الإعفاء من المتابعة").fill("طلب ألا نتصل بزبائنه");
  await shotAll(page, "merchant-standing");
  await dialog.getByRole("button", { name: "حفظ التعديل" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("معفى: طلب ألا نتصل بزبائنه")).toBeVisible();
  await page.goto("/merchants");
  await page.getByRole("button", { name: "الموثوقون" }).click();
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody tr")).toContainText("بلا متابعة: طلب ألا نتصل بزبائنه");
  await shotAll(page, "merchants-trusted");
});

test("تاجر كُتب مرتين: يُضم، ورقمه الثاني يفتح الحساب الباقي", async ({ page }) => {
  const phone = `0782${String(Date.now()).slice(-7)}`;
  await page.goto("/merchants");
  await page.getByRole("button", { name: "تاجر جديد" }).click();
  const adding = page.getByRole("dialog");
  await adding.getByLabel("اسم التاجر أو المتجر").fill("دار الكتب النجف");
  await adding.getByLabel("رقم الموبايل").fill(phone);
  await adding.getByLabel("الفرع المسؤول").selectOption({ label: "فرع النجف" });
  await adding.getByRole("button", { name: "إضافة التاجر" }).click();
  await expect(page).toHaveURL(/\/merchants\/\d+$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("دار الكتب النجف");

  await page.goto("/merchants/32");
  await page.getByRole("button", { name: "ضم حساب مكرر" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("التاجر", { exact: true }).fill(phone);
  await dialog.getByRole("button", { name: "دار الكتب النجف" }).click();
  await expect(dialog.getByText("تبقى باسمه كما هي")).toBeVisible();
  await dialog.getByLabel("كيف عرفت أنه التاجر نفسه؟").fill("اتصل بنا وقال إن الرقمين له");
  await shotAll(page, "merge-dialog");
  await dialog.getByRole("button", { name: "ضمّه إلى دار الكتاب النجف" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("ضُم إليه دار الكتب النجف")).toBeVisible();
  await shotAll(page, "merge-kept");

  await page.goto(`/merchants?q=${phone}`);
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody tr")).toContainText("دار الكتاب النجف");
  await page.goto("/merchants/32");
  await page.getByText("ضُم إليه دار الكتب النجف").click();
  await expect(page.getByText("ضُم هذا الحساب إلى")).toBeVisible();
  await shotAll(page, "merge-closed");
});

test.describe("مدير الفرع", () => {
  test.use({ storageState: MANAGER.session });
  test("يختار مندوباً لمكان بلا مندوب", async ({ page }) => {
    await page.goto("/merchants/places?lacks=courier");
    const row = page.locator("tbody tr").first();
    const name = await row.getByRole("link").innerText();
    await shotAll(page, "places");
    await row.getByRole("button", { name: "اختر مندوباً" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("المندوب").selectOption({ index: 1 });
    await shotAll(page, "places-courier");
    await dialog.getByRole("button", { name: "حفظ المندوب" }).click();
    await expect(dialog).toBeHidden();
    await page.getByRole("button", { name: "الكل", exact: true }).click();
    const done = page.locator("tbody tr").filter({ hasText: name }).first();
    await expect(done.getByRole("button", { name: "غيّر المندوب" })).toBeVisible();
  });
});

test("ملف التاجر يقول كم يرسل، ولماذا يرجع عليه، وكم ربحنا منه", async ({ page }) => {
  await page.goto("/merchants/31");
  await expect(page.getByRole("heading", { name: "ما أرسله كل أسبوع" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "ما رجع عليه" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "ربحنا منه" })).toBeVisible();
  await shotAll(page, "merchant-activity");

  await page.getByRole("link", { name: "كل شحنة وربحها" }).click();
  await expect(page.getByRole("navigation", { name: "أين أنت" })).toContainText("كل الفروع");
  await expect(page.locator("tbody tr").first()).toBeVisible();
  await shotAll(page, "merchant-profit-lines");
});

test("من نزل عن معتاده يُنبَّه عنه في رأس ملفه", async ({ page }) => {
  // بيانات التجربة أيام قليلة، والمعتاد يحتاج أسابيع. القاعدة نفسها يفحصها اختبار السيرفر
  await page.route("**/api/merchants/31/activity", async (route) => {
    const response = await route.fetch();
    const activity: MerchantActivity = await response.json();
    const sent = [58, 61, 40, 66, 70, 63, 12, 68, 71, 64, 59, 21];
    await route.fulfill({
      json: {
        ...activity,
        weeks: activity.weeks.map((week, index) => ({ ...week, sent: sent[index], returned: 3 })),
        fading: { kind: "fewer", usual: 63, last: 21 },
      },
    });
  });
  await page.goto("/merchants/31");
  await expect(page.getByText("قد يتوقف. اتصل به واعرف السبب")).toBeVisible();
  await expect(page.getByText("وأرسل في آخر سبعة أيام 21 شحنة")).toBeVisible();
  await page.getByRole("link", { name: /أرسل 12، ورجع منها 3/ }).focus();
  await shotAll(page, "merchant-fading");
});

test("تاجر له أربعون متجراً: أولها ثم البحث، ولا يُدفن فريقه تحتها", async ({ page }) => {
  await page.route(/\/api\/merchants\/31$/, async (route) => {
    const response = await route.fetch();
    const file: MerchantFile = await response.json();
    const stores = Array.from({ length: 40 }, (_, index) => ({
      id: 9000 + index,
      name: `فرع السوق رقم ${index + 1}`,
      branchId: file.branchId,
      branchName: file.branchName,
      address: null,
      isActive: true,
    }));
    await route.fulfill({ response, json: { ...file, stores } });
  });
  await page.goto("/merchants/31");
  const rows = page.getByRole("row", { name: /فرع السوق رقم/ });
  await expect(rows).toHaveCount(8);
  await expect(rows.nth(1)).toContainText("رقم 2");
  await page.getByLabel("ابحث عن متجر باسمه").fill("رقم 40");
  await expect(rows).toHaveCount(1);
  await page.getByLabel("ابحث عن متجر باسمه").fill("");
  await page.getByRole("button", { name: /^اعرض كل متاجره/ }).click();
  await expect(rows).toHaveCount(40);
});
