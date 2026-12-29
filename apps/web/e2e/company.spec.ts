import { expect, test } from "@playwright/test";
import { resetRequestCounts } from "../../api/test/e2e-database.ts";
import { ADMIN, enterPassword, MANAGER, openSection, shot } from "./helpers.ts";

test.beforeAll(resetRequestCounts);

test.describe("الإدارة العامة", () => {
  test.use({ storageState: ADMIN.session });

  test("ترى كل الفروع وتفتح فرعاً جديداً", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText(/فرع ميسان بلا مدير|فروع بلا مدير/)).toBeVisible();
    await expect(page.getByRole("heading", { name: "أين النقد الآن (د.ع)" })).toBeVisible();
    await expect(page.getByRole("region", { name: "لوحات الأقسام" })).toContainText("المتابعة");
    await shot(page, "home-company", true);

    // المتابعة والقضايا قسمان عند الإدارة، ولكل واحد شاشاته
    await openSection(page, "المتابعة");
    await expect(page.getByRole("heading", { name: "مهام المتابعة", level: 1 })).toBeVisible();
    await openSection(page, "القضايا");
    await expect(page.getByRole("heading", { name: "القضايا", level: 1 })).toBeVisible();
    await expect(page.getByRole("list", { name: "شاشات القضايا" })).not.toContainText("الدعم");
    await shot(page, "cases-company");

    await openSection(page, "الفروع");
    // ثمانية عشر فرعاً في بيانات التجربة، وفرع يفتحه اختبار الإقفال إن سبق هذا
    const rows = page.locator("tbody tr");
    await expect(rows.first()).toBeVisible();
    const response = await page.request.get("/api/branches");
    expect(response.ok()).toBe(true);
    const branches: { id: number }[] = await response.json();
    const all = branches.length;
    expect(all).toBeGreaterThanOrEqual(18);
    const allButton = page.getByRole("button", { name: /^الكل/ });
    await expect(allButton).toHaveText(`الكل ${all}`);
    // الشاشة تعرض عشرين فرعاً في الصفحة
    await expect(rows).toHaveCount(Math.min(all, 20));
    // عددها يتبع ساعة التشغيل: قبل السادسة صباحاً يُسأل عن يوم قبل أمس
    const unclosed = page.getByRole("button", { name: /^لم ينتهِ يومها/ });
    const count = Number((await unclosed.innerText()).replace(/\D/g, ""));
    expect(count).toBeGreaterThan(0);
    expect(count).toBeLessThan(all);
    await unclosed.click();
    await expect(rows).toHaveCount(Math.min(count, 20));
    await allButton.click();
    await expect(rows).toHaveCount(Math.min(all, 20));
    await shot(page, "branches");
    await page.getByRole("link", { name: "فرع جديد" }).click();
    const form = page.locator("form");
    await form.getByLabel("اسم الفرع").fill("فرع المشخاب");
    await form.getByLabel("الرمز").fill("njf");
    await form.getByLabel("المحافظة").selectOption("najaf");
    await form.getByLabel("الإقليم").selectOption({ label: "إقليم الفرات الأوسط" });
    await form.getByRole("button", { name: "فتح الفرع" }).click();
    await expect(form.getByText("رمز الفرع مستعمل")).toBeVisible();
    await form.getByLabel("الرمز").fill("kfa");
    await shot(page, "branch-new");
    await form.getByRole("button", { name: "فتح الفرع" }).click();
    await page.waitForURL(/\/branches\/\d+$/);
    await page.goto("/branches");
    await page.getByLabel("اسم الفرع أو رمزه").fill("المشخاب");
    await page.getByRole("link", { name: "فتح فرع المشخاب" }).click();
    await page.getByRole("link", { name: "تعديل الفرع" }).click();
    await form.getByRole("radio", { name: /^لا يستقبلها الآن/ }).check();
    await form.getByLabel("السبب").fill("ننتظر المندوبين");
    await shot(page, "branch-pause");
    await form.getByRole("button", { name: "حفظ التعديل" }).click();
    await expect(page.getByText("لا يستقبل شحنات جديدة")).toBeVisible();

    // فرع يعمل لا يعود إلى «لم يبدأ»، والسبب تحت الاختيار نفسه
    await page.goto("/branches");
    await page.getByRole("link", { name: "فتح فرع النجف" }).click();
    await page.getByRole("link", { name: "تعديل الفرع" }).click();
    await form.getByRole("radio", { name: /^لم يبدأ/ }).check();
    await form.getByRole("button", { name: "حفظ التعديل" }).click();
    await expect(
      form.getByRole("group", { name: "عمله في هذا النظام" }).getByRole("alert"),
    ).toHaveText(/بدأ العمل في هذا الفرع/);

    await page.goto("/settings/audit");
    await expect(page.locator("ol").getByText("فرع المشخاب").first()).toBeVisible();
    await shot(page, "settings-audit");
  });
});

test.describe("مدير الفرع", () => {
  test.use({ storageState: MANAGER.session });

  test("يصل إلى الشاشات والأفعال القليلة من قوائمها", async ({ page }) => {
    await page.goto("/money");
    await page.getByRole("link", { name: "إنهاء يوم الفرع" }).click();
    await expect(page).toHaveURL(/\/branch-days$/);
    await expect(page.getByRole("heading", { name: "إنهاء يوم الفرع", level: 1 })).toBeVisible();

    await page.goto("/couriers");
    await page
      .getByRole("button", { name: /^تعديل/ })
      .first()
      .click();
    await shot(page, "courier-menu");
    await page.getByRole("menuitem", { name: "حمولته ومناطقه" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
  });

  test("يرى فرعه فقط، ويضيف موظفة ثم يوقفها فتخرج فوراً", async ({ page, browser }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("فرع النجف");
    await expect(page.getByRole("link", { name: "الفروع", exact: true })).toHaveCount(0);
    await shot(page, "home-branch", true);

    await openSection(page, "الموظفون");
    await expect(page.locator("tbody tr").first()).toBeVisible();
    for (const row of await page.locator("tbody tr").all()) {
      await expect(row).toContainText("فرع النجف");
    }
    await shot(page, "users");
    await page.getByRole("button", { name: "مستخدم جديد" }).click();
    const form = page.getByRole("dialog");
    const roles = await form.getByLabel("الدور").locator("option").allTextContents();
    expect(roles).not.toContain("مدير فرع");
    expect(roles).not.toContain("مدير عام");
    await form.getByLabel("الاسم الكامل").fill("هدى سالم الموسوي");
    await form.getByLabel("رقم الموبايل").fill("٠٧٨٠ ٥٥٥ ٠٠١١");
    await form.getByLabel("الدور").selectOption({ label: "عمليات ومخزن" });
    await shot(page, "user-new");
    await form.getByRole("button", { name: "إضافة المستخدم" }).click();
    const temporary = (await form.locator("code").textContent()) ?? "";
    expect(temporary).toMatch(/^\w{4}-\w{4}-\w{4}$/);
    await page.getByRole("button", { name: "سلّمتها، إغلاق" }).click();

    // الموظفة من جهازها: كلمة مؤقتة ثم كلمة خاصة، ولا ترى الموظفين
    const device = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const staff = await device.newPage();
    await enterPassword(staff, "07805550011", temporary);
    await staff.getByLabel("كلمة السر الحالية").fill(temporary);
    await staff.getByLabel("كلمة السر الجديدة").fill("huda-najaf-2026");
    await staff.getByRole("button", { name: "حفظ كلمة السر" }).click();
    await expect(staff.getByRole("navigation", { name: "الأقسام" })).toBeVisible();
    await expect(staff.getByRole("link", { name: "الموظفون" })).toHaveCount(0);

    await page.getByLabel("الاسم أو رقم الموبايل").fill("هدى سالم");
    await expect(page.locator("tbody tr")).toHaveCount(1);
    await page.getByRole("link", { name: /ملف هدى سالم الموسوي/ }).click();
    await expect(page.getByRole("heading", { name: "الدخول والحماية" })).toBeVisible();
    await shot(page, "user");
    // يخرجه من كل أجهزته، فلا يكفي أن تلمسه اليد
    await page.getByRole("button", { name: "أصدر مؤقتة" }).click();
    await expect(form.getByText("يخرج الآن من كل أجهزته")).toBeVisible();
    await form.getByRole("button", { name: "رجوع" }).click();
    await expect(form).toBeHidden();
    await page.getByRole("button", { name: "تعديل" }).click();
    await form.getByLabel("الحالة").selectOption("false");
    await form.getByRole("button", { name: "حفظ التعديل" }).click();
    // الكلمة نفسها خيار في النموذج، فلا تُسأل عنها قبل أن يُغلق
    await expect(form).toBeHidden();
    await expect(page.getByText("متوقف", { exact: true })).toBeVisible();
    await staff.reload();
    await expect(staff).toHaveURL(/\/login$/);
    await device.close();
  });
});
