import { expect, test } from "@playwright/test";
import { ADMIN, MANAGER } from "./helpers.ts";

test.use({ storageState: ADMIN.session });

test("الموظف يغيّر موضع الأقسام وتبقى شاشة العمل وما كتبه", async ({ page }) => {
  await page.goto("/");
  const search = page.getByLabel("البحث عن شحنة", { exact: true });
  await search.fill("12");
  const here = page.url();
  await page.getByRole("button", { name: "استخدم الشريط العلوي" }).click();
  await expect(search).toHaveValue("12");
  await expect(page).toHaveURL(here);
  await page.reload();
  const side = page.getByRole("button", { name: "استخدم الشريط الجانبي" });
  await expect(side).toBeVisible();
  const sections = page.getByRole("navigation", { name: "الأقسام", exact: true });
  await sections.getByRole("button", { name: "شاشات إدخال البيانات" }).click();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+k");
  const finder = page.getByRole("dialog");
  await finder.locator("input").fill("الشحنات");
  await expect(finder.getByRole("option").filter({ hasText: "جميع الطلبات" })).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(finder).toBeHidden();
  await side.click();
  await page.reload();
  await expect(page.getByRole("button", { name: "استخدم الشريط العلوي" })).toBeVisible();
});

test.describe("مدير الفرع على الهاتف", () => {
  test.use({ storageState: MANAGER.session, viewport: { width: 360, height: 780 } });
  test("عنوان الرئيسية في سطر والبحث تحته", async ({ page }) => {
    await page.goto("/");
    const title = page.getByRole("heading", { level: 1 });
    const search = page.getByLabel("البحث عن شحنة", { exact: true });
    await expect(title).toBeVisible();
    await expect(search).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const bounds = await title.evaluate((element) => ({
      height: element.getBoundingClientRect().height,
      line: Number.parseFloat(getComputedStyle(element).lineHeight),
      bottom: element.getBoundingClientRect().bottom,
    }));
    expect(bounds.height).toBeLessThanOrEqual(bounds.line + 1);
    expect(await search.evaluate((element) => element.getBoundingClientRect().top)).toBeGreaterThan(
      bounds.bottom,
    );
  });

  test("تحت الإبهام عمل من يقف: توزيعه وعملياته، والإدخال في المزيد", async ({ page }) => {
    await page.goto("/");
    const bar = page.getByRole("navigation", { name: "الأقسام", exact: true }).last();
    await expect(bar.getByRole("link")).toHaveText([
      "الرئيسية",
      "الطلبات",
      "العمليات",
      "الأسطول",
      /^المزيد/,
    ]);
    await bar.getByRole("link", { name: /^المزيد/ }).click();
    await expect(page.getByRole("link", { name: "إدخال البيانات" }).first()).toBeVisible();
  });

  test("يبدّل موضع الأقسام من المزيد ويعود إليها", async ({ page }) => {
    await page.goto("/menu");
    await page.getByRole("button", { name: "استخدم الشريط العلوي" }).click();
    await page.goto("/");
    await expect(page.locator("main h1").first()).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
    await page.getByRole("button", { name: "استخدم الشريط الجانبي" }).click();
    await expect(page.getByRole("link", { name: /^المزيد(?: ينتظرك .+)?$/ })).toBeVisible();
  });
});

test("الموظف يكثّف جدول الشحنات ويثبّت عنوانه ويحفظ العرض", async ({ page }) => {
  await page.goto("/shipments");
  const row = page.locator("main tbody tr").first();
  await expect(row).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const normal = await row.evaluate((el) => el.clientHeight);
  await page.getByRole("button", { name: "استخدم العرض المكثف" }).click();
  await expect(page.locator("main thead").first()).toHaveCSS("position", "sticky");
  expect(await row.evaluate((el) => el.clientHeight)).toBeLessThan(normal);
  await page.reload();
  await page.getByRole("button", { name: "استخدم العرض المريح" }).click();
  await expect(page.locator("main thead").first()).toHaveCSS("position", "static");
});

test.describe("أسماء أقسام الفرع", () => {
  test.use({ storageState: MANAGER.session });
  test("يفصل إدخال البيانات عن إدارة الطلبات ويجد الشاشة باسمها السابق", async ({ page }) => {
    await page.goto("/");
    const menu = page.getByRole("navigation", { name: "الأقسام", exact: true });
    for (const name of [
      "الرئيسية",
      "إدخال البيانات",
      "إدارة الطلبات",
      "العمليات",
      "الأسطول",
      "القسم المالي",
      "التقارير",
      "إدارة التجار",
      "الإعدادات",
    ]) {
      await expect(menu.getByRole("link", { name: new RegExp(`^${name}`) }).first()).toBeVisible();
    }
    await menu.getByRole("link", { name: "إدخال البيانات" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("إدخال الطلبات");
    await menu.getByRole("link", { name: "إدخال أكسل" }).click();
    await expect(page).toHaveURL(/shipments\/files$/);
    await expect(menu.getByRole("link", { name: "إدخال البيانات" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await menu.getByRole("link", { name: "إدارة الطلبات" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("جميع الطلبات");
    await page.keyboard.press("Control+k");
    const finder = page.getByRole("dialog");
    await finder.getByRole("combobox").fill("شحنات من ملف");
    await expect(finder.getByRole("option").first()).toHaveAttribute("href", "/shipments/files");
  });
});

test.describe("البحث بالأسماء السابقة", () => {
  test.use({ storageState: ADMIN.session });
  test("عناوين التقارير والعمليات الجديدة تحتفظ بمرادفاتها", async ({ page }) => {
    await page.goto("/reports");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.keyboard.press("Control+k");
    const finder = page.getByRole("dialog");
    for (const [previous, title, href] of [
      ["منفيست التوصيل", "كشوف التوزيع", "/manifests"],
      ["سجل المسح", "سجل فحص الباركود", "/scans"],
      ["الشحنات المدخلة", "تقرير المدخلات", "/reports/entered"],
      ["الواصلة والراجعة", "الناجح والراجع", "/reports/outcomes"],
      ["التجار المتوقفون", "التجار غير النشطين", "/reports/merchants"],
      ["الموقف المالي", "المركز المالي", "/reports/position"],
      ["مراتب مستخدمي النظام", "الأدوار والصلاحيات", "/settings/roles"],
    ] as const) {
      await finder.getByRole("combobox").fill(previous);
      const option = finder.getByRole("option").filter({ hasText: title });
      await expect(option).toHaveAttribute("href", href);
    }
  });
});
