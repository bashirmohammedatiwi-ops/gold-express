import { expect, test } from "@playwright/test";
import { ADMIN, MANAGER } from "./helpers.ts";

test.describe("قائمة الموظفين", () => {
  test.use({ storageState: MANAGER.session });
  test("تنتظر أدلة الأدوار والفروع فتح الشروط ويعمل اختصار الدخول دونها", async ({ page }) => {
    const directories: string[] = [];
    page.on("request", (r) => {
      const path = new URL(r.url()).pathname;
      if (["/api/branches", "/api/roles"].includes(path)) directories.push(path);
    });
    await page.goto("/users?status=active");
    await expect(page.locator("tbody tr").first()).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(directories).toEqual([]);
    const group = page.getByRole("group", { name: "متابعة الحسابات" });
    const pending = group.getByRole("button", { name: "لم يدخلوا بعد" });
    const result = page.waitForResponse((r) => {
      const url = new URL(r.url());
      return url.pathname === "/api/users" && url.searchParams.get("pending") === "first_login";
    });
    await pending.click();
    expect(new URL((await result).url()).searchParams.get("status")).toBe("active");
    await expect(pending).toHaveAttribute("aria-pressed", "true");
    expect(directories).toEqual([]);
    await page.getByRole("button", { name: "مسح البحث والشروط" }).click();
    await expect(page).toHaveURL(/\/users$/);
    await page.getByRole("button", { name: "بالدور أو الفرع" }).click();
    await expect(
      page.getByRole("dialog").getByLabel("الدور").locator('option[value="accountant"]'),
    ).toHaveCount(1);
    expect(directories.filter((x) => x === "/api/roles")).toHaveLength(1);
  });
  test("البحث المكتوب يبقى لمن فتح ملف موظف ورجع", async ({ page }) => {
    await page.goto("/users");
    const search = page.getByLabel("الاسم أو رقم الموبايل");
    const name = (await page.locator("tbody tr td").first().innerText()).split("\n")[0] ?? "";
    await search.fill(name);
    await expect(page).toHaveURL(/q=/);
    await page.locator("tbody tr a").first().click();
    await page.getByRole("link", { name: "رجوع إلى الموظفين" }).click();
    await expect(page).toHaveURL(/\/users\?q=/);
    await expect(search).toHaveValue(name);
  });
  test("يخفي الصفوف والتنزيل القديمين حتى يكتمل البحث", async ({ page }) => {
    await page.goto("/users");
    const file = page.getByRole("button", { name: "تنزيل Excel أو PDF" });
    await file.click();
    await expect(page.getByRole("dialog").getByText(/أرقام هواتف الموظفين كاملة/)).toBeVisible();
    await page.keyboard.press("Escape");
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(/\/api\/users\?.*q=/, async (route) => {
      await gate;
      await route.fulfill({ json: { items: [], nextCursor: null } });
    });
    const requested = page.waitForRequest(/\/api\/users\?.*q=/);
    await page.getByLabel("الاسم أو رقم الموبايل").fill("لا نتيجة");
    await requested;
    await expect(page.locator("tbody tr")).toHaveCount(0);
    await expect(file).toHaveCount(0);
    release();
    await expect(page.getByText("لا موظف بهذا البحث.")).toBeVisible();
    await expect(file).toHaveCount(0);
    await page.getByRole("button", { name: "مسح البحث والشروط" }).click();
    await expect(file).toBeVisible();
  });
});

test.describe("دليل الموظفين", () => {
  test.use({ storageState: ADMIN.session });
  test("يستطيع القارئ وحده إلغاء شرط الفرع بلا طلب دليله", async ({ page }) => {
    await page.route("**/api/auth/me", async (route) => {
      const response = await route.fetch();
      const me = await response.json();
      await route.fulfill({
        response,
        json: {
          ...me,
          user: { ...me.user, role: "staff_reader", permissions: ["dashboard.use", "users.read"] },
        },
      });
    });
    const hits: string[] = [];
    page.on("request", (r) => {
      if (new URL(r.url()).pathname === "/api/branches") hits.push("branch");
    });
    await page.goto("/users?branchId=7");
    await page.getByRole("button", { name: "فرع محدد" }).click();
    await page.getByRole("button", { name: "إزالة تصفية الفرع" }).click();
    await expect(page).toHaveURL(/\/users$/);
    await page.getByRole("button", { name: "اعرض", exact: true }).click();
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("button", { name: "موظف جديد" })).toHaveCount(0);
    expect(hits).toEqual([]);
  });
  test("تبقى متابعة الحسابات قابلة للقراءة على الهاتف والحاسوب", async ({ page }) => {
    await page.goto("/users");
    await expect(page.locator("tbody tr").first()).toBeVisible();
    const dir = process.env.PREVIEW42;
    await page.waitForLoadState("networkidle");
    if (dir) await page.screenshot({ path: `${dir}/staff42.png` });
    await page.setViewportSize({ width: 360, height: 780 });
    await expect(page.getByRole("group", { name: "متابعة الحسابات" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    if (dir) await page.screenshot({ path: `${dir}/staff-mobile42.png` });
  });
});

test.describe("ملف الموظف", () => {
  test.use({ storageState: ADMIN.session });
  test("يبحث القارئ في صلاحيات الدور ولا تصله أزرار التعديل حتى لو وصله مؤشر إدارة قديم", async ({
    page,
  }) => {
    await page.route("**/api/auth/me", async (route) => {
      const response = await route.fetch();
      const me = await response.json();
      await route.fulfill({
        response,
        json: {
          ...me,
          user: { ...me.user, role: "reader", permissions: ["dashboard.use", "users.read"] },
        },
      });
    });
    await page.route(/\/api\/users\?id=/, async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      await route.fulfill({
        response,
        json: { ...body, items: body.items.map((u: object) => ({ ...u, manageable: true })) },
      });
    });
    await page.goto("/users?role=branch_manager");
    await page.getByRole("link", { name: /^ملف / }).first().click();
    const search = page.getByLabel("ابحث في صلاحيات الموظف");
    await expect(search).toBeVisible();
    await expect(page.getByRole("button", { name: /^(تعديل|أصدر مؤقتة|أعطِه تغطية)$/ })).toHaveCount(
      0,
    );
    await search.fill("رؤيه الموظفين");
    await expect(page.getByText("رؤية الموظفين", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "الحساسة فقط" }).click();
    await expect(page.getByText("لا توجد صلاحيات مطابقة")).toBeVisible();
    await search.fill("users.write");
    await expect(page.getByText("إضافة الموظفين وتعديلهم", { exact: true })).toBeVisible();
    const dir = process.env.PREVIEW42;
    if (dir) {
      await search.fill("");
      await page.getByRole("heading", { name: "صلاحيات الدور الأساسي" }).scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${dir}/permissions42.png`, fullPage: true });
    }
  });
});
