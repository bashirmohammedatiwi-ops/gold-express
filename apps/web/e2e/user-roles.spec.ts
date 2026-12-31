import { expect, type Page, test } from "@playwright/test";
import { ADMIN, MANAGER } from "./helpers.ts";

async function editAccountant(page: Page, regional = false) {
  const id = "00000000-0000-4000-8000-000000000036";
  await page.route(`**/api/users?id=${id}*`, (route) =>
    route.fulfill({
      json: {
        items: [
          {
            id,
            fullName: "موظف اختبار",
            phone: "07700000036",
            role: "accountant",
            roleLabel: "محاسب",
            requiresMfa: true,
            mfaEnabled: true,
            isActive: true,
            manageable: true,
            mustChangePassword: false,
            scope: regional ? "region" : "branch",
            regionId: regional ? 61 : null,
            regionName: regional ? "إقليم سابق" : null,
            branchId: regional ? null : 1,
            branchName: regional ? null : "فرع اختبار",
            stationId: null,
            stationName: null,
            lastLoginAt: null,
            createdAt: "2026-05-01T00:00:00Z",
          },
        ],
        nextCursor: null,
      },
    }),
  );
  await page.goto(`/users/${id}`);
  await page.getByRole("button", { name: "تعديل", exact: true }).click();
  return page.getByRole("dialog");
}

test.describe("اختيار دور الموظف ضمن صلاحيات مدير الفرع", () => {
  test.use({ storageState: MANAGER.session });
  test("لا يُعرض دور يزيل إلزام الخطوتين عن المحاسب في البحث أو الاختيار", async ({ page }) => {
    const dialog = await editAccountant(page);
    const role = dialog.getByLabel("الدور", { exact: true });
    await expect(role).toHaveValue("accountant");
    await expect(role.locator('option[value="operations"]')).toHaveCount(0);
    await dialog.getByText("ابحث عن دور حسب الصلاحية").click();
    await dialog.getByLabel("الصلاحية المطلوبة").selectOption("dashboard.use");
    await expect(dialog.getByRole("button", { name: "اختيار محاسب", exact: true })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "اختيار عمليات ومخزن" })).toHaveCount(0);
  });

  test("البحث لا يبدّل الدور حتى يختار المدير ولا يتيح منح دور أعلى", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto("/users");
    await page.getByRole("button", { name: "موظف جديد" }).click();
    const dialog = page.getByRole("dialog");
    const role = dialog.getByLabel("الدور", { exact: true });
    await role.selectOption("accountant");
    await dialog.getByText("ابحث عن دور حسب الصلاحية").click();
    const permission = dialog.getByLabel("الصلاحية المطلوبة");
    await expect(permission.locator('option[value="system.manage"]')).toHaveCount(0);
    await permission.selectOption("shipments.store");
    await expect(role).toHaveValue("accountant");
    await expect(dialog.getByRole("button", { name: "اختيار محاسب", exact: true })).toHaveCount(0);
    await expect(role.locator('option[value="branch_manager"]')).toHaveCount(0);
    await dialog.getByRole("button", { name: "اختيار عمليات ومخزن" }).click();
    await expect(role).toHaveValue("operations");
    await expect(dialog.locator('[name="scope"]')).toHaveValue("branch");
    const guide = dialog.getByRole("region", { name: "معاينة الوصول" });
    await guide.getByText(/تفاصيل الصلاحيات/).click();
    await expect(guide.getByText("عمل المخزن: الإدخال والوصول والرجوع")).toBeVisible();
    expect(
      await dialog.evaluate((element) => element.scrollWidth - element.clientWidth),
    ).toBeLessThanOrEqual(1);
  });
});

test.describe("معاينة صلاحيات الموظف للإدارة", () => {
  test.use({ storageState: ADMIN.session });
  test("تحتفظ الإدارة بالإقليم الحالي فقط من المتوقفة عند تعديل الحساب", async ({ page }) => {
    await page.route("**/api/regions", (route) =>
      route.fulfill({
        json: [
          { id: 61, name: "إقليم سابق", isActive: false, branchCount: 0 },
          { id: 62, name: "إقليم متوقف", isActive: false, branchCount: 0 },
          { id: 63, name: "إقليم عامل", isActive: true, branchCount: 1 },
        ],
      }),
    );
    const dialog = await editAccountant(page, true);
    const region = dialog.getByLabel("الإقليم", { exact: true });
    await expect(region).toHaveValue("61");
    await expect(region.locator('option[value="62"]')).toHaveCount(0);
    await expect(region.locator('option[value="63"]')).toHaveCount(1);
    const role = dialog.getByLabel("الدور", { exact: true });
    await expect(role.locator('option[value="operations"]')).toHaveCount(1);
    await role.selectOption("region_manager");
    await expect(region.locator('option[value="61"]')).toHaveCount(0);
    await expect(region).toHaveValue("");
    await role.selectOption("accountant");
    await expect(region).toHaveValue("61");
    await dialog.getByLabel("الحالة", { exact: true }).selectOption("false");
    const patch = "**/api/users/00000000-0000-4000-8000-000000000036";
    await page.route(patch, (route) => route.fulfill({ json: {} }));
    const request = page.waitForRequest(patch);
    await dialog.getByRole("button", { name: "حفظ التعديل" }).click();
    const body = (await request).postDataJSON();
    expect(body.isActive).toBe(false);
    expect(body).not.toHaveProperty("placement");
    expect(body).not.toHaveProperty("stoppedRegion");
  });

  test("يبدأ بالنطاق الأضيق وينبّه عند اختيار الشركة دون توريثها لدور آخر", async ({ page }) => {
    await page.goto("/users");
    await page.getByRole("button", { name: "موظف جديد" }).click();
    const dialog = page.getByRole("dialog");
    const role = dialog.getByLabel("الدور", { exact: true });
    await role.selectOption("accountant");
    const scope = dialog.getByLabel("النطاق", { exact: true });
    await expect(scope).toHaveValue("branch");
    await scope.selectOption("company");
    await expect(dialog.getByText(/تنطبق صلاحيات هذا الموظف/)).toBeVisible();
    await expect(dialog.locator('[name="branchId"]')).toHaveCount(0);
    await role.selectOption("support");
    await expect(scope).toHaveValue("branch");
    await expect(dialog.getByText(/تنطبق صلاحيات هذا الموظف/)).toHaveCount(0);
    await expect(dialog.locator('[name="branchId"]')).toBeVisible();
    await role.selectOption("hq_admin");
    await expect(dialog.getByText("التحقق بخطوتين إلزامي")).toBeVisible();
  });
});
