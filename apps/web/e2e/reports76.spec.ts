import type { Me } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
async function openReports(page: Page, read = true) {
  await page.clock.install();
  const me: Me = await (await page.request.get("/api/auth/me")).json();
  if (!read) me.user.permissions = me.user.permissions.filter((p) => p !== "shipments.read");
  await page.route("**/api/auth/me", (r) => r.fulfill({ json: me }));
  let state = "open";
  const sample = {
    id: 761,
    courierId: "courier",
    courierName: "سالم علي",
    courierPhone: "07700000000",
    kind: "danger",
    branchName: "فرع التجربة",
    branchId: 7,
    number: "2600000761",
    caseId: 76,
    answeredAt: null,
    answer: null,
    lat: 33,
    lng: 44,
    place: "قرب مدخل المنطقة الصناعية",
    at: new Date(Date.now() - 420000).toISOString(),
  };
  await page.route("**/api/courier-reports?*", (r) => {
    expect(r.request().headers()["x-expected-user-id"]).toBe(me.user.id);
    if (state === "offline")
      return r.fulfill({ status: 503, json: { code: "temporary", message: "انقطاع مؤقت" } });
    if (state === "denied")
      return r.fulfill({ status: 403, json: { code: "forbidden", message: "لا صلاحية" } });
    return r.fulfill({
      json:
        state === "done"
          ? []
          : [
              sample,
              {
                ...sample,
                id: 762,
                courierName: "حسن ناصر",
                courierId: me.user.id,
                kind: "vehicle",
                caseId: 77,
                number: null,
                place: null,
                lat: null,
                lng: null,
              },
            ],
    });
  });
  await page.goto("/couriers");
  const panel = page.locator("section").filter({ hasText: "ينتظرون ردك الآن" });
  await expect(panel).toContainText("اتصل فوراً");
  await expect(panel.getByRole("button", { name: "اكتب الرد" })).toHaveCount(1);
  return {
    panel,
    me,
    set: (value: string) => {
      state = value;
    },
  };
}
test("لا روابط بلا قراءة ولا موقع أو رد عند رفض التحديث", async ({ page }) => {
  const { panel, set } = await openReports(page, false);
  await expect(panel.locator('a[href^="/cases"],a[href^="/shipments"]')).toHaveCount(0);
  await panel.getByText("اكتب الرد").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  set("denied");
  await page.clock.fastForward(31000);
  await expect(page.getByText("أعد تحميل البلاغات")).toBeVisible();
  await expect(panel).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  set("open");
  await page.getByText("أعد تحميل البلاغات").click();
  await expect(panel).toBeVisible();
});
test("تعارض الرد يحدّث البلاغ ولا يعيد إرساله", async ({ page }) => {
  const { panel, me, set } = await openReports(page);
  await expect(panel.locator('a[href^="/cases"]')).toHaveCount(2);
  for (const width of [1440, 360]) {
    await page.setViewportSize({ width, height: 940 });
    await panel.scrollIntoViewIfNeeded();
    await expect.poll(() => panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    if (process.env.PREVIEW76)
      await page.screenshot({
        path: `${process.env.PREVIEW76}/${width === 360 ? "phone" : "desktop"}76.png`,
      });
  }
  let sends = 0;
  await page.route("**/api/courier-reports/761/answer", (r) => {
    sends++;
    expect(r.request().postDataJSON()).toEqual({
      answer: "تم الاتصال",
      expectedUserId: me.user.id,
    });
    set("done");
    return r.fulfill({ status: 404, json: { code: "not_found", message: "البلاغ غير موجود" } });
  });
  await panel.getByText("اكتب الرد").click();
  await page.getByRole("dialog").getByRole("textbox").fill("تم الاتصال");
  await page.getByRole("button", { name: "أرسل الرد" }).click();
  await expect(panel).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(sends).toBe(1);
});
test("يتجدد وقت الانتظار وتعود المسودة بعد انقطاع عابر", async ({ page }) => {
  const { panel, set } = await openReports(page);
  const elapsed = panel.locator("b").filter({ hasText: "منذ" }).first();
  const initial = await elapsed.innerText();
  await page.clock.fastForward(65000);
  await expect(elapsed).not.toHaveText(initial);
  await panel.getByText("اكتب الرد").click();
  const input = page.getByRole("dialog").getByRole("textbox");
  await input.fill("مسودة الاتصال");
  set("offline");
  await page.clock.fastForward(31000);
  const retry = page.getByText("أعد تحميل البلاغات");
  await expect(retry).toBeVisible({ timeout: 8500 });
  await expect(input).toHaveCount(0);
  set("open");
  await retry.click();
  await expect(input).toHaveValue("مسودة الاتصال");
});
