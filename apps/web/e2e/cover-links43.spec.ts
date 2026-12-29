import type { Cover, Me } from "@dahab/shared";
import { expect, test } from "@playwright/test";
import { ADMIN } from "./helpers.ts";

test.use({ storageState: ADMIN.session });

const incoming: Cover = {
  id: 101,
  userId: "00000000-0000-4000-8000-000000000101",
  userName: "موظف وافد",
  homeRole: "دعم",
  homePlace: "الفرع الأول",
  role: "accountant",
  roleLabel: "محاسب",
  branchId: 7,
  branchName: "الفرع الثاني",
  startsOn: "2026-01-01",
  endsOn: "2026-01-03",
  reason: "إجازة محاسب",
  givenByName: "مدير اختبار",
  givenAt: "2026-01-01T06:00:00Z",
  state: "past",
  endedAt: null,
  endedByName: null,
  endReason: null,
  canViewUser: false,
  branchInScope: true,
  canEnd: false,
  leavesCash: true,
};

test("تظهر روابط ملف الموظف ويوم الفرع بحسب نطاق كل منهما", async ({ page }) => {
  const outgoing = {
    ...incoming,
    id: 102,
    userId: "00000000-0000-4000-8000-000000000102",
    userName: "موظف محلي",
    branchId: 8,
    canViewUser: true,
    branchInScope: false,
  };
  await page.route("**/api/covers?state=past", (route) =>
    route.fulfill({ json: { items: [incoming, outgoing], nextCursor: null } }),
  );
  await page.goto("/users/covers?state=past");
  await expect(page.getByText(incoming.userName, { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: incoming.userName })).toHaveCount(0);
  await expect(page.getByRole("link", { name: outgoing.userName })).toHaveAttribute(
    "href",
    `/users/${outgoing.userId}`,
  );
  await expect(page.getByRole("link", { name: "بقي نقد في صندوقه هناك" })).toHaveAttribute(
    "href",
    "/branch-days?branchId=7",
  );
  await expect(page.getByText("بقي نقد في صندوقه هناك")).toHaveCount(2);
});

test("القارئ يرى التنبيه دون رابط مالي أو زر إنهاء بصلاحيات قديمة", async ({ page }) => {
  await page.route("**/api/auth/me", async (route) => {
    const response = await route.fetch();
    const me: Me = await response.json();
    await route.fulfill({
      response,
      json: { ...me, user: { ...me.user, permissions: ["dashboard.use", "users.read"] } },
    });
  });
  await page.route("**/api/covers", (route) =>
    route.fulfill({
      json: {
        items: [incoming, { ...incoming, id: 103, state: "live", canEnd: true }],
        nextCursor: null,
      },
    }),
  );
  await page.goto("/users/covers");
  await expect(page.getByText("بقي نقد في صندوقه هناك")).toBeVisible();
  await expect(page.getByRole("link", { name: "بقي نقد في صندوقه هناك" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "أنهِها الآن" })).toHaveCount(0);
});
