import { formatDateTime, type Me, SYSTEM_PERMISSION, type SystemRecovery } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { ADMIN } from "./helpers.ts";

test.use({ storageState: ADMIN.session });
const endpoint = "/api/system/recovery";
const checkedAt = "2026-08-10T22:14:00.000Z";
const snapshot: SystemRecovery = {
  checkedAt,
  backup: {
    status: "current",
    okAt: "2026-08-10T20:30:00.000Z",
    failingSince: null,
    maxAgeMinutes: 1620,
  },
  archive: {
    status: "failed",
    okAt: "2026-08-10T21:49:00.000Z",
    failingSince: "2026-08-10T21:52:00.000Z",
    maxAgeMinutes: 15,
  },
  restoreTest: {
    status: "overdue",
    okAt: "2026-07-02T11:40:00.000Z",
    failingSince: null,
    maxAgeMinutes: 50400,
  },
};
const panel = (page: Page) => page.locator("#system-recovery");
async function capture(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready.then(() => true));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  if (process.env.PREVIEW108)
    await page.screenshot({ path: `${process.env.PREVIEW108}/${name}.png` });
}

test("يقرأ مسؤول الشركة المؤشرات الحقيقية من خادم الاختبار دون تنفيذ مهام", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const response = page.waitForResponse((r) => new URL(r.url()).pathname === endpoint);
  await page.goto("/settings");
  const result = await response;
  expect(result.request().method()).toBe("GET");
  expect(result.status()).toBe(200);
  const actual: SystemRecovery = await result.json();
  await expect(panel(page).getByRole("listitem")).toHaveCount(3);
  await expect(panel(page).locator("time").first()).toHaveAttribute("datetime", actual.checkedAt);
  await capture(page, "recovery-local");
});

for (const width of [1440, 360]) {
  test(`المؤشرات مستقلة ويفشل تحديثها بلا إبقاء حالة خضراء · ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 360 ? 860 : 920 });
    const me: Me = await (await page.request.get("/api/auth/me")).json();
    const requests: string[] = [];
    await page.route(`**${endpoint}`, (route) => {
      requests.push(route.request().method());
      expect(route.request().headers()["x-expected-user-id"]).toBe(me.user.id);
      if (requests.length === 2)
        return route.fulfill({
          status: 503,
          json: { code: "offline", message: "private error detail" },
        });
      if (requests.length === 3) {
        const training = { ...snapshot.backup, status: "training", okAt: null };
        return route.fulfill({
          json: {
            checkedAt,
            backup: training,
            restoreTest: training,
            archive: { ...training, status: "not_enabled" },
          },
        });
      }
      return route.fulfill({ json: snapshot });
    });
    await page.goto("/settings");
    const card = panel(page);
    const checks = card.getByRole("listitem");
    await expect(checks.filter({ hasText: "النسخ الاحتياطي" })).toContainText("ضمن المهلة");
    await expect(checks.filter({ hasText: "أرشفة التغييرات" })).toContainText("تعطّل");
    await expect(checks.filter({ hasText: "تجربة الاستعادة" })).toContainText("متأخر");
    await expect(card.locator("time[datetime='2026-08-10T21:52:00.000Z']")).toContainText(
      formatDateTime(snapshot.archive.failingSince ?? ""),
    );
    await expect(card.locator("time").first()).toHaveText(formatDateTime(checkedAt));
    // الإعدادات أولاً، وما تعطّل من النسخ بسطر فوقها يوصل إلى تفاصيله
    const trouble = page.locator('main a[href="#system-recovery"]');
    await expect(trouble).toHaveText("أرشفة التغييرات: تعطّل، تجربة الاستعادة: متأخر");
    const places = await Promise.all(
      [trouble, page.locator('main li a[href="/settings/prices"]'), card].map(
        async (part) => (await part.boundingBox())?.y ?? 0,
      ),
    );
    expect(places).toEqual([...places].sort((a, b) => a - b));
    await capture(page, width === 360 ? "recovery-mobile" : "recovery");
    const refresh = card.getByRole("button", { name: "تحديث حالة النسخ" });
    await refresh.click();
    await expect(card.getByRole("alert")).toContainText("تعذّر التحقق");
    await expect(card).not.toContainText("private error detail");
    await expect(checks).toHaveCount(0);
    await refresh.click();
    await expect(card.getByText("نسخة تدريب")).toHaveCount(2);
    await expect(card.getByText("غير مفعّل")).toBeVisible();
    await expect(card.getByText("ضمن المهلة")).toHaveCount(0);
    await expect(trouble).toHaveCount(0);
    expect(requests).toEqual(["GET", "GET", "GET"]);
  });
}

for (const scope of ["branch", "company"] as const) {
  test(`لا يستعلم عن النسخ عند غياب أحد شرطي الإدارة · ${scope}`, async ({ page }) => {
    const me: Me = await (await page.request.get("/api/auth/me")).json();
    const requests: string[] = [];
    page.on("request", (r) => {
      if (new URL(r.url()).pathname === endpoint) requests.push(r.url());
    });
    await page.route("**/api/auth/me", (r) =>
      r.fulfill({
        json: {
          ...me,
          user: {
            ...me.user,
            scope,
            branchId: scope === "branch" ? 1 : null,
            permissions: [
              "dashboard.use",
              "prices.read",
              ...(scope === "branch" ? [SYSTEM_PERMISSION] : []),
            ],
          },
        },
      }),
    );
    await page.goto("/settings");
    await expect(page.locator('main a[href="/settings/prices"]').last()).toBeVisible();
    await expect(panel(page)).toHaveCount(0);
    expect(requests).toEqual([]);
  });
}
