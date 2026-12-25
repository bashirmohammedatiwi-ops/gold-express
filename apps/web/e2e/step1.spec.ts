import { expect, type Page, test } from "@playwright/test";
import { authenticatorCode } from "./totp.ts";

const PASSWORD = "dahab-demo-2026";
const shot = (page: Page, name: string) =>
  process.env.SHOTS
    ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png` })
    : Promise.resolve();

async function enterPassword(page: Page, phone: string, password = PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("رقم الموبايل").fill(phone);
  await page.getByLabel("كلمة السر").fill(password);
  await page.getByRole("button", { name: "دخول" }).click();
}

async function setUpMfa(page: Page): Promise<string[]> {
  await page.getByRole("button", { name: "ابدأ الإعداد" }).click();
  await expect(page.getByAltText("رمز QR لإعداد التحقق بخطوتين")).toBeVisible();
  await shot(page, "02-mfa");
  await page.getByText("اكتب المفتاح يدوياً").click();
  const secret = (await page.locator("details code").textContent()) ?? "";
  await page.getByLabel("الرمز", { exact: true }).fill(authenticatorCode(secret.trim()));
  await page.getByRole("button", { name: "تفعيل" }).click();
  await expect(page.getByText("احفظ هذه الرموز الاحتياطية")).toBeVisible();
  const codes = await page.locator("main li").allTextContents();
  await page.getByRole("button", { name: "حفظتها، افتح النظام" }).click();
  return codes;
}

test("الإدارة العامة ترى كل الفروع، ومدير الفرع يرى فرعه فقط", async ({ page, browser }) => {
  await page.goto("/users");
  await expect(page).toHaveURL(/\/login$/);
  await shot(page, "01-login");

  await enterPassword(page, "07700000001", "wrong-password");
  await expect(page.getByText("رقم الموبايل أو كلمة السر غير صحيحة")).toBeVisible();
  await enterPassword(page, "07700000001");
  const codes = await setUpMfa(page);
  expect(codes).toHaveLength(8);
  await expect(page.getByText("يحتاج انتباهك")).toBeVisible();
  await expect(page.getByText("فرع ميسان بلا مدير")).toBeVisible();
  await shot(page, "03-home-hq");

  await page.getByRole("navigation").getByRole("link", { name: "الفروع" }).click();
  await expect(page.locator("tbody tr")).toHaveCount(18);
  await shot(page, "04-branches-hq");
  await page.getByRole("button", { name: "فرع جديد" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("اسم الفرع").fill("فرع الكوفة");
  await dialog.getByLabel("الرمز").fill("njf");
  await dialog.getByLabel("المحافظة").selectOption("najaf");
  await dialog.getByLabel("الإقليم").selectOption({ label: "إقليم الفرات الأوسط" });
  await dialog.getByRole("button", { name: "فتح الفرع" }).click();
  await expect(dialog.getByText("رمز الفرع مستعمل")).toBeVisible();
  await dialog.getByLabel("الرمز").fill("kfa");
  await shot(page, "05-new-branch");
  await dialog.getByRole("button", { name: "فتح الفرع" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator("tbody tr")).toHaveCount(19);

  // مدير الفرع، من جهاز آخر
  const other = await browser.newContext({ locale: "ar-IQ" });
  const manager = await other.newPage();
  await enterPassword(manager, "07700000003");
  await setUpMfa(manager);
  await expect(manager.getByText("يحتاج انتباهك")).toBeVisible();
  await shot(manager, "06-home-branch");
  await manager.getByRole("navigation").getByRole("link", { name: "الفروع" }).click();
  await expect(manager.locator("tbody tr")).toHaveCount(1);
  await expect(manager.getByRole("button", { name: "فرع جديد" })).toHaveCount(0);

  await manager.getByRole("navigation").getByRole("link", { name: "المستخدمون" }).click();
  await expect(manager.locator("tbody tr").first()).toBeVisible();
  for (const row of await manager.locator("tbody tr").all()) {
    await expect(row).toContainText("فرع النجف");
  }
  await shot(manager, "07-users-branch");

  await manager.getByRole("button", { name: "مستخدم جديد" }).click();
  const form = manager.getByRole("dialog");
  const roles = await form.getByLabel("الدور").locator("option").allTextContents();
  expect(roles).toEqual(["عمليات ومخزن", "محاسب", "متابعة ودعم", "مندوب أو سائق", "تاجر"]);
  await form.getByLabel("الاسم الكامل").fill("هدى سالم الموسوي");
  await form.getByLabel("رقم الموبايل").fill("٠٧٨٠ ٥٥٥ ٠٠١١");
  await form.getByLabel("الدور").selectOption({ label: "عمليات ومخزن" });
  await shot(manager, "08-new-user");
  await form.getByRole("button", { name: "إضافة المستخدم" }).click();
  const temporary = (await manager.getByRole("dialog").locator("code").textContent()) ?? "";
  expect(temporary).toMatch(/^\w{4}-\w{4}-\w{4}$/);
  await manager.getByRole("button", { name: "سلّمتها، إغلاق" }).click();

  // الموظفة الجديدة: كلمة مؤقتة ثم كلمة خاصة، ولا ترى المستخدمين
  const third = await browser.newContext({ locale: "ar-IQ" });
  const staff = await third.newPage();
  await enterPassword(staff, "07805550011", temporary);
  await staff.getByLabel("كلمة السر الحالية").fill(temporary);
  await staff.getByLabel("كلمة السر الجديدة").fill("huda-najaf-2026");
  await staff.getByRole("button", { name: "حفظ كلمة السر" }).click();
  await expect(staff.getByRole("heading", { name: "أهلاً هدى" })).toBeVisible();
  await expect(staff.getByRole("link", { name: "المستخدمون" })).toHaveCount(0);

  // المدير يوقفها فتخرج فوراً
  await manager.getByLabel("الاسم أو رقم الموبايل").fill("هدى سالم");
  await expect(manager.locator("tbody tr")).toHaveCount(1);
  await manager.getByRole("button", { name: "تعديل هدى سالم الموسوي" }).click();
  await manager.getByRole("dialog").getByLabel("الحالة").selectOption("false");
  await manager.getByRole("button", { name: "حفظ التعديل" }).click();
  await expect(manager.locator("tbody tr")).toContainText("متوقف");
  await staff.reload();
  await expect(staff).toHaveURL(/\/login$/);

  // السجل عند الإدارة
  await page.getByRole("navigation").getByRole("link", { name: "سجل التغييرات" }).click();
  await expect(page.locator("ol").getByText("هدى سالم الموسوي").first()).toBeVisible();
  await expect(page.locator("ol").getByText("فرع الكوفة").first()).toBeVisible();
  await shot(page, "09-audit");

  // الدخول ثانية برمز احتياطي
  await page.getByRole("button", { name: "خروج" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await enterPassword(page, "07700000001");
  await page.getByLabel("الرمز", { exact: true }).fill(codes[0] ?? "");
  await page.getByRole("button", { name: "متابعة" }).click();
  await expect(page.getByText("يحتاج انتباهك")).toBeVisible();
  await page.goto("/account");
  await expect(page.getByText("هذا الجهاز")).toBeVisible();
  await shot(page, "10-account");
});

test("المندوب لا يدخل لوحة التحكم", async ({ page }) => {
  await enterPassword(page, "07700000006");
  await expect(page.getByText("حسابك فعّال بدور «مندوب أو سائق»")).toBeVisible();
  await expect(page.getByRole("navigation")).toHaveCount(0);
});

test("الشاشة الصغيرة بلا تمرير أفقي", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await enterPassword(page, "07700000004");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("أهلاً");
  for (const path of ["/", "/branches", "/account"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, path).toBe(0);
  }
  await shot(page, "11-mobile");
});
