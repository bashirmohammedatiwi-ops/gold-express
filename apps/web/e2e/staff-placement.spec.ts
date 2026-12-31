import type { Me, User } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { ADMIN } from "./helpers.ts";

test.use({ storageState: ADMIN.session });
const employee: User = {
  id: "00000000-0000-4000-8000-000000000042",
  fullName: "موظف اختبار",
  phone: "07700000042",
  role: "accountant",
  roleLabel: "محاسب",
  requiresMfa: true,
  mfaEnabled: true,
  isActive: true,
  manageable: true,
  mustChangePassword: false,
  scope: "branch",
  regionId: null,
  regionName: null,
  branchId: 11,
  branchName: "فرع النخيل",
  stationId: 71,
  stationName: "محطة الرافدين",
  lastLoginAt: null,
  createdAt: "2026-05-01T00:00:00Z",
};
const patch = `**/api/users/${employee.id}`;
async function edit(page: Page, record: User = employee) {
  await page.route(`**/api/users?id=${employee.id}*`, (route) =>
    route.fulfill({ json: { items: [record], nextCursor: null } }),
  );
  await page.route(patch, (route) => route.fulfill({ json: employee }));
  await page.goto(`/users/${employee.id}`);
  await page.getByRole("button", { name: "تعديل", exact: true }).click();
  return page.getByRole("dialog");
}

async function limited(page: Page) {
  // يعيد الحفظ قراءة الحساب. نجهز صلاحيات المختبِر مرة واحدة كي لا يبقى
  // طلب خلفي إلى الخادم بعد انتهاء الاختبار وإغلاق الصفحة.
  const response = await page.request.get("/api/auth/me");
  expect(response.ok()).toBe(true);
  const me: Me = await response.json();
  await page.route("**/api/auth/me", (route) =>
    route.fulfill({
      json: {
        ...me,
        user: { ...me.user, permissions: ["dashboard.use", "users.read", "users.write"] },
      },
    }),
  );
  const requested: string[] = [];
  page.on("request", (req) => {
    const path = new URL(req.url()).pathname;
    if (["/api/regions", "/api/stations", "/api/branches"].includes(path)) requested.push(path);
  });
  return requested;
}
async function save(page: Page) {
  const request = page.waitForRequest(patch);
  await page.getByRole("dialog").getByRole("button", { name: "حفظ التعديل" }).click();
  const sent = await request;
  expect((await sent.response())?.ok()).toBe(true);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  return sent.postDataJSON();
}

test("تظهر المحطة والفرع قبل النقل وبعده ولا تُنقل محطة الفرع السابق", async ({ page }) => {
  await page.route("**/api/branches", (route) =>
    route.fulfill({
      json: [
        { id: 11, name: "فرع النخيل", isActive: true },
        { id: 12, name: "فرع الزهور", isActive: true },
        { id: 13, name: "فرع تجريبي", isActive: false },
      ],
    }),
  );
  await page.route("**/api/stations", (route) =>
    route.fulfill({
      json: [
        { id: 71, name: "محطة الرافدين", branchId: 11, isActive: true },
        { id: 72, name: "محطة الشرق", branchId: 12, isActive: true },
        { id: 73, name: "محطة متوقفة", branchId: 12, isActive: false },
      ],
    }),
  );
  const dialog = await edit(page);
  const station = dialog.getByLabel("المحطة (اختياري)", { exact: true });
  const preview = dialog.getByRole("region", { name: "معاينة مكان العمل" });
  await expect(station).toHaveValue("71");
  const branch = dialog.getByLabel("الفرع", { exact: true });
  await branch.selectOption("13");
  await expect(preview).toContainText("فرع تجريبي (متوقف حاليًا)");
  await branch.selectOption("12");
  await expect(station).toHaveValue("");
  await expect(station.locator("option")).toHaveCount(2);
  await expect(preview).toContainText("قبل التعديل · محاسب · فرع النخيل · محطة الرافدين");
  await expect(preview).toContainText("بعد الحفظ · محاسب · فرع الزهور · مقر الفرع");
  await station.selectOption("72");
  await expect(preview).toContainText("فرع الزهور · محطة الشرق");
  if (process.env.PREVIEW42)
    await page.screenshot({ path: `${process.env.PREVIEW42}/placement42.png` });
  expect(await save(page)).toMatchObject({
    placement: { branchId: 12, stationId: 72, regionId: null, scope: "branch" },
  });
});

test("من دون دليل المواقع لا يرسل تعديل الاسم تعييناً ولا يعرض مواقع أخرى", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  const requested = await limited(page);
  const dialog = await edit(page);
  const scope = dialog.getByLabel("النطاق", { exact: true });
  await scope.selectOption("region");
  await expect(dialog.getByLabel("الإقليم", { exact: true })).toHaveValue("");
  await expect(dialog.locator('[name="stationId"]')).toHaveCount(0);
  await scope.selectOption("branch");
  await expect(dialog.getByLabel("الفرع", { exact: true })).toHaveValue("11");
  await expect(dialog.locator('[name="stationId"]')).toHaveValue("71");
  await expect(dialog.getByText(/يبقى الارتباط بها محفوظًا/)).toBeVisible();
  expect(await dialog.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(
    1,
  );
  await dialog.getByLabel("الاسم الكامل").fill("موظف بعد التصحيح");
  expect(await save(page)).toEqual({ fullName: "موظف بعد التصحيح" });
  expect(requested).toEqual([]);
});

test("تحافظ بيانات الهاتف عند تعديلها على المحطة حتى عند تعذر تحميل الدليل", async ({ page }) => {
  await page.route("**/api/branches", (route) =>
    route.fulfill({ json: [{ id: 11, name: "فرع النخيل" }] }),
  );
  await page.route("**/api/stations", (route) =>
    route.fulfill({ status: 403, json: { code: "forbidden", message: "لا يمكن قراءة المحطات" } }),
  );
  const dialog = await edit(page);
  await expect(dialog.locator('[name="stationId"]')).toHaveValue("71");
  await dialog.getByLabel("رقم الموبايل").fill("07700000043");
  expect(await save(page)).toMatchObject({
    phone: "07700000043",
    placement: { branchId: 11, stationId: 71 },
  });
});

test("الإيقاف لا يعيد تعيين موظف في إقليم متوقف عند غياب دليل الأقاليم", async ({ page }) => {
  const requested = await limited(page);
  const dialog = await edit(page, {
    ...employee,
    scope: "region",
    regionId: 63,
    regionName: "إقليم سابق",
    branchId: null,
    branchName: null,
    stationId: null,
    stationName: null,
  });
  await expect(dialog.getByLabel("الإقليم", { exact: true })).toHaveValue("63");
  await dialog.getByLabel("الحالة", { exact: true }).selectOption("false");
  const body = await save(page);
  expect(body.isActive).toBe(false);
  expect(body).not.toHaveProperty("placement");
  expect(requested).toEqual([]);
});
