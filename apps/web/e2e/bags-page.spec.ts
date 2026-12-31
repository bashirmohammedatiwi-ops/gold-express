import type { Bag } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { ADMIN, MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
function bag(id: number, status: Bag["status"], out: boolean): Bag {
  return {
    id,
    code: `BG-540${id}`,
    fromBranchId: out ? 7 : 9,
    toBranchId: out ? 9 : 7,
    fromBranchName: out ? "النجف" : "البصرة",
    toBranchName: out ? "البصرة" : "النجف",
    count: 2 * id,
    status,
    tripId: status === "on_trip" ? 19 : null,
    createdAt: "2026-12-29T09:15:00Z",
  };
}
const bags = [
  bag(1, "open", true),
  bag(2, "sealed", false),
  bag(3, "sealed", true),
  bag(4, "on_trip", false),
  bag(5, "open", false),
];
async function setup(page: Page, readOnly = false) {
  const paths: string[] = [];
  page.on("request", (r) => paths.push(new URL(r.url()).pathname));
  await page.route("**/api/auth/me", async (route) => {
    const response = await route.fetch(),
      me = await response.json();
    await route.fulfill({
      response,
      json: {
        ...me,
        user: {
          ...me.user,
          branchId: 7,
          ...(readOnly && { role: "reader", permissions: ["dashboard.use", "shipments.read"] }),
        },
      },
    });
  });
  await page.route(/\/api\/bags(\?|$)/, (route) => route.fulfill({ json: bags }));
  return paths;
}
test("عرض الوارد دون تعبئته والبحث بالأرقام العربية محلياً", async ({ page }) => {
  const paths = await setup(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/bags");
  await expect(page.locator("tbody tr")).toHaveCount(5);
  await expect(page.getByText("أكمل تعبئته")).toHaveCount(1);
  await expect(page.getByText("افتحه للتعديل")).toHaveCount(1);
  if (process.env.PREVIEW54) await page.screenshot({ path: `${process.env.PREVIEW54}/desk54.png` });
  await page.getByRole("button", { name: /^وارد/ }).click();
  await expect(page.locator("tbody tr")).toHaveCount(3);
  await expect(
    page.getByRole("button", { name: /أكمل تعبئته|أخرج منه|افتحه للتعديل/ }),
  ).toHaveCount(0);
  await expect(page.getByRole("link", { name: "رحلة 19" })).toBeVisible();
  await page.getByLabel("حالة الكيس").selectOption("open");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await page.getByLabel("رقم الكيس أو الرحلة أو اسم الفرع").fill("٥٤٠٥");
  await expect(page.getByText("BG-5405")).toBeVisible();
  await page.setViewportSize({ width: 360, height: 780 });
  await page.getByRole("button", { name: "مسح التصفية" }).click();
  await expect(page.locator("tbody tr")).toHaveCount(5);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  if (process.env.PREVIEW54)
    await page.screenshot({ path: `${process.env.PREVIEW54}/phone54.png` });
  expect(paths.filter((p) => p === "/api/bags")).toHaveLength(1);
  expect(paths).not.toContain("/api/branches");
});
test("القراءة بلا أزرار المخزن والرابط المخالف لا يطلب الأكياس", async ({ page }) => {
  const paths = await setup(page, true);
  await page.goto("/bags?branchId=9");
  await expect(page.getByText(/الفرع المحدد غير متاح/)).toBeVisible();
  expect(paths).not.toContain("/api/bags");
  await page.getByText("إزالة تصفية الفرع").click();
  await expect(page.locator("tbody tr")).toHaveCount(5);
  await expect(
    page.getByRole("button", { name: /أكمل تعبئته|أخرج منه|افتحه للتعديل|كيس جديد/ }),
  ).toHaveCount(0);
});
test("فتح ختم كيس الصادر وحده مع التأكيد ومنع الإرسال المكرر", async ({ page }) => {
  const paths = await setup(page);
  await page.route("**/api/bags/3/unseal", (route) => route.fulfill({ json: { ok: true } }));
  await page.goto("/bags");
  await page.getByText("افتحه للتعديل").click();
  await expect(page.getByRole("dialog")).toContainText("BG-5403");
  expect(paths).not.toContain("/api/bags/3/unseal");
  await page
    .getByRole("dialog")
    .locator("form")
    .evaluate((element) => {
      const form = element as HTMLFormElement;
      form.requestSubmit();
      form.requestSubmit();
    });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(paths.filter((p) => p.endsWith("/unseal"))).toEqual(["/api/bags/3/unseal"]);
});
test("فتح كيس ومسحه مرة واحدة بعد عطل في تحديث القائمة", async ({ page }) => {
  const paths = await setup(page);
  await page.route("**/api/branch-names", (route) =>
    route.fulfill({
      json: [
        { id: 7, name: "النجف" },
        { id: 9, name: "البصرة" },
      ],
    }),
  );
  let added = false;
  await page.route("**/api/bags", (route) => {
    if (route.request().method() === "POST") {
      added = true;
      return route.fulfill({ status: 201, json: { id: 54, code: "BG-54" } });
    }
    return added
      ? route.fulfill({ status: 400, json: { message: "تعذر التحديث" } })
      : route.fulfill({ json: bags });
  });
  await page.route("**/api/scan-sessions", (route) =>
    route.fulfill({ status: 201, json: { id: 54009 } }),
  );
  await page.goto("/bags");
  await page.getByText("كيس جديد", { exact: true }).click();
  await page.getByLabel("إلى فرع").selectOption("9");
  await page
    .getByRole("dialog")
    .locator("form")
    .evaluate((element) => {
      const form = element as HTMLFormElement;
      form.requestSubmit();
      form.requestSubmit();
    });
  await expect(page).toHaveURL(/\/scan\/54009/);
  expect(paths.filter((p) => p === "/api/scan-sessions")).toHaveLength(1);
});
test.describe("نطاق الإدارة", () => {
  test.use({ storageState: ADMIN.session });
  test("العودة السريعة لكل الفروع تعرض الأكياس من جديد", async ({ page }) => {
    await page.route("**/api/branches", (route) =>
      route.fulfill({
        json: [
          { id: 7, name: "النجف" },
          { id: 9, name: "البصرة" },
        ],
      }),
    );
    await page.route(/\/api\/bags(\?|$)/, (route) =>
      route.fulfill({
        json: new URL(route.request().url()).searchParams.has("branchId") ? bags.slice(0, 1) : bags,
      }),
    );
    await page.goto("/bags");
    const rows = page.locator("tbody tr");
    await expect(rows).toHaveCount(5);
    const select = page.getByRole("combobox", { name: "الفرع", exact: true });
    await select.selectOption("7");
    await expect(rows).toHaveCount(1);
    await select.selectOption("");
    await expect(rows).toHaveCount(5);
  });
});
