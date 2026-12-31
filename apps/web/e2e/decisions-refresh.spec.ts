import { expect, test } from "@playwright/test";
import { ADMIN } from "./helpers.ts";

test.use({ storageState: ADMIN.session });
test("لا يظهر تأكيد انتهاء المهام عند التحميل أو عند عدم اكتمال البحث", async ({ page }) => {
  await page.route("**/api/auth/me", async (route) => {
    const response = await route.fetch();
    const me = await response.json();
    me.user.permissions = ["dashboard.use", "payouts.approve"];
    me.user.role = "limited";
    await route.fulfill({ response, json: me });
  });
  let release = () => {};
  const wait = new Promise<void>((r) => {
    release = r;
  });
  let calls = 0;
  await page.route("**/api/payouts?*", async (route) => {
    calls++;
    if (calls === 1) await wait;
    await route.fulfill({
      json: { items: [{ actions: [] }], nextCursor: calls === 1 ? 11 : null },
    });
  });
  await page.goto("/");
  const empty = page.getByText("لا شيء ينتظر قراراً الآن.");
  await expect(page.getByText(/جارٍ التحقق من المهام المتبقية/)).toBeVisible();
  await expect(empty).toHaveCount(0);
  release();
  const partial = page.getByRole("status").filter({ hasText: "الصفحة الأولى" });
  await expect(partial.getByRole("link")).toHaveAttribute("href", "/payouts?view=approve");
  await expect(empty).toHaveCount(0);
  expect(calls).toBe(1);
  await page.getByTitle("اضغط لتحدّث الأرقام الآن").click();
  await expect(empty).toBeVisible();
  await expect(partial).toHaveCount(0);
});

test("إذا رُفض تحديث نظرة الشركة لا تبقى الأرقام القديمة معروضة", async ({ page }) => {
  await page.clock.install();
  let blocked = false;
  await page.route(/\/api\/overview(\?|$)/, (route) =>
    blocked
      ? route.fulfill({ status: 403, json: { message: "انتهت صلاحية العرض", code: "FORBIDDEN" } })
      : route.continue(),
  );
  await page.goto("/");
  await expect(page.getByText("أرقام اليوم", { exact: true })).toBeVisible();
  await page.waitForLoadState("networkidle");
  blocked = true;
  await page.getByTitle("اضغط لتحدّث الأرقام الآن").click();
  await expect(page.getByText("أرقام اليوم", { exact: true })).toHaveCount(0);
  await expect(page.getByText("تحتاج قرارك", { exact: true })).toHaveCount(0);
  await expect(page.getByText("انتهت صلاحية العرض")).toBeVisible();
  await page.route(/\/api\/overview(\?|$)/, (route) => route.abort("internetdisconnected"));
  await page.clock.fastForward(65000);
  await expect(page.getByRole("button", { name: "حاول مرة ثانية" })).toBeVisible({
    timeout: 12000,
  });
  await expect(page.getByText(/آخر قراءة محفوظة/)).toHaveCount(0);
  await expect(page.getByText("أرقام اليوم", { exact: true })).toHaveCount(0);
  blocked = false;
  await page.unroute(/\/api\/overview(\?|$)/);
  await page.getByRole("button", { name: "حاول مرة ثانية" }).click();
  await expect(page.getByText("أرقام اليوم", { exact: true })).toBeVisible();
});

test("انقطاع الاتصال يبقي آخر جدول دون تأكيد خلو المهام وتعود اللوحة بالاتصال", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByText("تحتاج قرارك", { exact: true })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.route(/\/api\/overview(\?|$)/, (route) => route.abort("internetdisconnected"));
  await page.getByTitle("اضغط لتحدّث الأرقام الآن").click();
  await expect(page.getByText(/آخر قراءة محفوظة/)).toBeVisible({ timeout: 12000 });
  await expect(page.getByText("أرقام اليوم", { exact: true })).toBeVisible();
  await expect(page.getByText("لا شيء ينتظر قراراً الآن.")).toHaveCount(0);
  await page.unroute(/\/api\/overview(\?|$)/);
  await page.getByTitle("اضغط لتحدّث الأرقام الآن").click();
  await expect(page.getByText("تحتاج قرارك", { exact: true })).toBeVisible();
});
