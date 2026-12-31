import { expect, test } from "@playwright/test";
import { ADMIN } from "./helpers.ts";

test.use({ storageState: ADMIN.session });
test("تستمر قائمة المرشحين بعد الثامن والصفحة الأولى ولا يظهر بحث قديم أثناء التحميل", async ({
  page,
}) => {
  const cursor = crypto.randomUUID();
  const people = Array.from({ length: 13 }, (_, i) => ({
    id: crypto.randomUUID(),
    fullName: `موظف التجربة ${i + 1}`,
    phone: "07700000043",
    role: "operations",
    roleLabel: "عمليات",
    isActive: true,
    manageable: true,
    branchId: 7,
    branchName: "فرع النجف",
    stationName: "المحطة الأولى",
  }));
  const paths: string[] = [];
  let release = () => {};
  const gate = new Promise<void>((done) => {
    release = done;
  });
  await page.route("**/api/users?*", async (route) => {
    const url = new URL(route.request().url());
    paths.push(url.searchParams.get("coverEligible") ?? "");
    const second = url.searchParams.get("cursor") === cursor;
    if (url.searchParams.has("q")) {
      await gate;
      return route.fulfill({ json: { items: [], nextCursor: null } });
    }
    return route.fulfill({
      json: {
        items: second ? people.slice(12) : people.slice(0, 12),
        nextCursor: second ? null : cursor,
      },
    });
  });
  await page.goto("/users/covers");
  await page.getByRole("button", { name: "تغطية جديدة" }).click();
  const dialog = page.getByRole("dialog");
  const rows = dialog.getByRole("listitem");
  await expect(rows).toHaveCount(12);
  const dir = process.env.PREVIEW43;
  if (dir) await page.screenshot({ path: `${dir}/candidates43.png` });
  await page.setViewportSize({ width: 360, height: 780 });
  await dialog.getByRole("button", { name: "عرض المزيد" }).click();
  await expect(rows).toHaveCount(13);
  await expect(rows.last()).toContainText("موظف التجربة 13");
  await expect(rows.last()).toContainText("المحطة الأولى");
  expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  const search = dialog.getByLabel("الاسم أو رقم الموبايل");
  await expect(search).toBeInViewport();
  if (dir) {
    await search.evaluate((el) => el.closest("[data-dialog]")?.scrollTo(0, 0));
    await page.screenshot({ path: `${dir}/mobile43.png` });
  }
  const request = page.waitForRequest(/\/api\/users\?.*q=/);
  await search.fill("لا يوجد");
  await request;
  await expect(rows).toHaveCount(0);
  release();
  await expect(dialog.getByText(/لا يوجد موظف مؤهل/)).toBeVisible();
  expect(paths).toEqual(["true", "true", "true"]);
});
test("تختفي الأسماء إذا رفض الخادم قراءة الصفحة التالية", async ({ page }) => {
  await page.route("**/api/users?*", (route) => {
    if (new URL(route.request().url()).searchParams.has("cursor"))
      return route.fulfill({
        status: 403,
        json: { code: "forbidden", message: "تعذّر عرض المرشحين" },
      });
    return route.fulfill({
      json: {
        items: [
          { id: crypto.randomUUID(), fullName: "موظف التجربة", isActive: true, manageable: true },
        ],
        nextCursor: crypto.randomUUID(),
      },
    });
  });
  await page.goto("/users/covers");
  await page.getByRole("button", { name: "تغطية جديدة" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("موظف التجربة")).toBeVisible();
  await dialog.getByRole("button", { name: "عرض المزيد" }).click();
  await expect(dialog.getByText("موظف التجربة")).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "عرض المزيد" })).toHaveCount(0);
});
