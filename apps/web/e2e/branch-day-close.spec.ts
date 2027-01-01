import type { BranchDayNow, Me, Permission } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
const id = "91000000-0000-4000-8000-000000000007";
const name = "ممثل الاختبار";
const day: BranchDayNow = {
  day: "2026-12-30",
  canClose: false,
  closedAt: null,
  boxes: [],
  couriers: [{ courierId: id, courierName: name, state: "waiting", absentCaseId: null }],
};
async function customDay(page: Page, ...permissions: Permission[]) {
  const me: Me = await (await page.request.get("/api/auth/me")).json();
  const { user } = me;
  expect(user.branchId).not.toBeNull();
  await page.route("**/api/auth/me", (route) =>
    route.fulfill({
      json: {
        ...me,
        user: { ...user, role: "custom_day", permissions: ["dashboard.use", ...permissions] },
      },
    }),
  );
  const calls: string[] = [];
  await page.route(/\/api\/branch-days?(\?|$)/, (route) => {
    const req = route.request();
    const url = new URL(req.url());
    calls.push(url.pathname);
    expect(req.method()).toBe("GET");
    expect(req.headers()["x-expected-user-id"]).toBe(user.id);
    expect(url.searchParams.get("branchId")).toBe(String(user.branchId));
    return route.fulfill({
      json: url.pathname === "/api/branch-day" ? day : { items: [], nextCursor: null },
    });
  });
  return { calls, user };
}

test("اعتماد الصندوق وحده لا يسمح بتسجيل انقطاع أو فتح عدّ المندوب", async ({ page }) => {
  const { calls } = await customDay(page, "cash.approve");
  await page.goto("/branch-days");
  await expect(page.getByText(name, { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /أنه.*يوم/ })).toBeDisabled();
  await expect(page.getByRole("button", { name: "سجّل أنه لم يرجع" })).toHaveCount(0);
  await expect(page.getByRole("link", { name })).toHaveCount(0);
  expect(calls).toContain("/api/branch-day");
  expect(calls).toContain("/api/branch-days");
});
test("صاحب قرار الفروق مع قراءة المال يفتح قضية بحسابه دون اعتماد اليوم", async ({ page }) => {
  const { user } = await customDay(page, "money.read", "differences.decide");
  const writes: unknown[] = [];
  await page.route(`**/api/couriers/${id}/absence`, (route) => {
    const req = route.request();
    writes.push([req.method(), req.headers()["x-expected-user-id"], req.postDataJSON()]);
    return route.fulfill({ json: { id: 1 } });
  });
  await page.goto("/branch-days");
  await expect(page.getByRole("link", { name })).toBeVisible();
  await expect(page.getByRole("button", { name: /أنه.*يوم/ })).toHaveCount(0);
  await page.getByRole("button", { name: "سجّل أنه لم يرجع" }).click();
  const dialog = page.getByRole("dialog");
  const note = "اتصلنا بالمندوب ولم يجب";
  await dialog.getByRole("textbox").fill(note);
  await dialog.getByRole("button", { name: "سجّل انقطاعه" }).click();
  await expect(dialog).toHaveCount(0);
  expect(writes).toEqual([["POST", user.id, { note }]]);
});
test("فلتر فرع آخر يوقف قراءة اليوم والسجل معاً", async ({ page }) => {
  const { calls, user } = await customDay(page, "money.read");
  await page.goto(`/branch-days?branchId=${user.branchId === 1 ? 2 : 1}`);
  await expect(page.getByText("الفرع في الرابط غير متاح ضمن نطاقك.")).toBeVisible();
  expect(calls).toEqual([]);
});

test("عند رفض التحديث بعد الإغلاق تختفي الحركة واسم الموظف ويبقى زر إعادة المحاولة", async ({
  page,
}) => {
  const { user } = await customDay(page, "money.read", "cash.approve");
  const reason = "تسوية عهدة تجريبية";
  const by = "مؤشر الصندوق التجريبي";
  const paths: string[] = [];
  let cleared = false;
  await page.route(/\/api\/(box-checks|box-flags|box-moves|old-cash)(\/|\?|$)/, (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    expect(req.headers()["x-expected-user-id"]).toBe(user.id);
    paths.push(path);
    if (path === "/api/old-cash") return route.fulfill({ json: [] });
    if (path === "/api/box-flags/987/clear") {
      expect(req.method()).toBe("POST");
      cleared = true;
      return route.fulfill({ json: { ok: true } });
    }
    expect(req.method()).toBe("GET");
    expect(url.searchParams.get("branchId")).toBe(String(user.branchId));
    if (path === "/api/box-flags") {
      if (cleared)
        return route.fulfill({ status: 403, json: { code: "forbidden", message: "رفض التحديث" } });
      return route.fulfill({
        json: {
          items: [{ id: 987, reason, flaggedByName: by, amount: 9187654, canClear: true }],
          nextCursor: null,
        },
      });
    }
    return route.fulfill({ json: { items: [], nextCursor: null } });
  });
  await page.goto("/box");
  await expect(page.getByText(reason, { exact: false })).toBeVisible();
  await expect(page.getByText(by, { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "واضحة، أغلقها" }).click();
  await expect(page.getByRole("button", { name: "إعادة تحميل التوضيحات" })).toBeVisible();
  await expect(page.getByText(reason, { exact: false })).toHaveCount(0);
  await expect(page.getByText(by, { exact: false })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "واضحة، أغلقها" })).toHaveCount(0);
  expect(paths).toEqual(
    expect.arrayContaining([
      "/api/box-flags/987/clear",
      "/api/box-checks",
      "/api/box-moves",
      "/api/old-cash",
    ]),
  );
});
