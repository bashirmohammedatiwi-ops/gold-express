import type { OptionalModule, OwnMessages } from "@dahab/shared";
import { expect, test } from "@playwright/test";
import { ADMIN, shotAll } from "../helpers.ts";
import { OWNER, openSection, own } from "./merchant.ts";

test.use({ storageState: OWNER.session });

test("إعلان الإدارة يصل تنبيهاته، ويقرؤه كله في مكانه", async ({ page }) => {
  await page.goto("/");
  await openSection(page, "التنبيهات");
  const row = page.getByRole("button", { name: /الاستلام صباح الخميس/ });
  // قد تدفع إشعارات الشحنات وإعلانات الموظفين إعلان التجربة إلى صفحة لاحقة.
  const more = page.getByRole("button", { name: "عرض المزيد", exact: true });
  await expect(row.or(more).first()).toBeVisible();
  while (!(await row.isVisible()) && (await more.isVisible())) {
    const loaded = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === "/api/merchant-app/notices" &&
        new URL(response.url()).searchParams.has("cursor"),
    );
    await more.click();
    expect((await loaded).ok()).toBe(true);
    await expect(row.or(more).first()).toBeVisible();
  }
  await expect(row).toContainText("ومن يحتاج وقتاً آخر يطلب الاستلام من التطبيق.");
  await shotAll(page, "portal-announcement");
  await page.getByLabel("حالة القراءة").selectOption("unread");
  await page.getByLabel("نوع التنبيه").selectOption({ label: "الإعلانات" });
  const search = page.getByRole("searchbox", { name: "ابحث في التنبيهات" });
  await search.fill("ليس موضوع الإعلان");
  await expect(row).toHaveCount(0);
  await expect(page.getByText("لا تنبيه مطابق في القائمة المحمّلة.")).toBeVisible();
  await search.fill("صباح الخميس");
  await expect(row).toBeVisible();
  await expect(page.getByRole("button", { name: "قرأتها كلها" })).toHaveCount(0);
  await shotAll(page, "merchant-notices");
  await page.getByRole("button", { name: "امسح التصفية" }).click();
  await row.click();
  // قُرئ، ولم يخرج من شاشته
  await expect(row).toHaveCount(0);
  await expect(page.getByText("الاستلام صباح الخميس")).toBeVisible();
  await expect(page).toHaveURL(/\/notices$/);
});

test("يوقف صاحب الحساب رسائلنا عن هاتفه من حسابه، ولا يرى ذلك وهي مطفأة", async ({
  page,
  playwright,
  baseURL,
}) => {
  const origin = (baseURL ?? "").replace("portal.", "");
  const staff = await playwright.request.newContext({
    ...{ baseURL: origin, storageState: ADMIN.session, extraHTTPHeaders: { origin } },
  });
  const turn = async (enabled: boolean) => {
    const data = { branchId: null, enabled, isReady: enabled };
    const answer = await staff.put("/api/modules/phone-messages/switch", { data });
    expect(answer.ok()).toBe(true);
  };
  const response = await staff.get("/api/modules");
  expect(response.ok()).toBe(true);
  const modules: OptionalModule[] = await response.json();
  const messages = modules.find((module) => module.name === "phone-messages");
  if (!messages) throw new Error("لم نجد إعداد رسائل الهاتف");
  const initial = messages.switches.find((setting) => setting.branchId === null)?.enabled ?? false;
  try {
    await turn(false);
    await page.goto("/account");
    expect((await own<OwnMessages>(page, "/phone-messages")).isStopped).toBeNull();
    await expect(page.getByRole("heading", { name: "قواعد طلباتك" })).toBeVisible();
    await expect(page.getByText("إعلاناتنا على هاتفك")).toHaveCount(0);
    await turn(true);
    await page.reload();
    await page.getByRole("button", { name: "أوقفها عن هاتفي" }).click();
    await expect(page.getByText(/لا نرسل إليك رسائل/)).toBeVisible();
    await page.getByText("إعلاناتنا على هاتفك").scrollIntoViewIfNeeded();
    await shotAll(page, "portal-messages");
    await page.getByRole("button", { name: "أعدها إلى هاتفي" }).click();
    await expect(page.getByRole("button", { name: "أوقفها عن هاتفي" })).toBeVisible();
  } finally {
    await turn(initial);
    await staff.dispose();
  }
});
