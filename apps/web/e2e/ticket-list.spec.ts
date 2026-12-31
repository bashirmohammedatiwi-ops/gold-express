import { shipmentNumber } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });

const time = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
const ticket = {
  id: 6901,
  topic: "courier_waiting",
  priority: "urgent",
  status: "open",
  channel: "phone",
  asker: "customer",
  askerName: "حيدر علي",
  branchName: "الكرادة",
  number: null,
  text: "",
  ownerName: "سارة حسن",
  isMine: false,
  dueAt: time(-17),
  openedAt: time(-60),
  closedAt: null,
  caseId: null,
  rating: null,
};

async function setup(page: Page) {
  const requests: URLSearchParams[] = [];
  await page.route("**/api/ticket-counts*", (route) =>
    route.fulfill({
      json: {
        views: { mine: 1, open: 3, waiting: 1, in_case: 0, bad: 0, closed: 0 },
        late: 2,
        rated: { good: 12, bad: 1 },
      },
    }),
  );
  await page.route("**/api/tickets?*", (route) => {
    const params = new URL(route.request().url()).searchParams;
    requests.push(params);
    if (params.get("topic") === "return")
      return route.fulfill({
        status: 403,
        json: { code: "forbidden", message: "تعذّر عرض تذاكر الإرجاع" },
      });
    if (params.get("view") === "waiting")
      return route.fulfill({ json: { items: [], nextCursor: null } });
    const items = [
      ticket,
      {
        ...ticket,
        id: 6902,
        askerName: "مصطفى محمد",
        topic: "approval",
        priority: "high",
        isMine: true,
        dueAt: time(-5),
      },
      {
        ...ticket,
        id: 6903,
        askerName: "آية كريم",
        topic: "pickup",
        priority: "normal",
        ownerName: null,
        dueAt: time(120),
      },
    ].filter(
      (row) =>
        (!params.has("late") || row.id !== 6903) && (params.get("view") !== "mine" || row.isMine),
    );
    return route.fulfill({ json: { items, nextCursor: null } });
  });
  return requests;
}
for (const width of [1440, 360]) {
  test(`مواعيد الدعم وتصفية المتأخر من تذاكري ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 960 });
    const requests = await setup(page);
    await page.goto("/tickets");
    const late = page.getByRole("button", { name: "المتأخرة فقط" });
    const soon = page.getByRole("link", { name: /آية كريم/ });
    await expect(soon).toBeVisible();
    await expect(page.getByText("عاجل", { exact: true })).toBeVisible();
    await expect(page.locator("table time")).toHaveCount(3);
    await expect(page.getByText(/^تأخرت/)).toHaveCount(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    if (process.env.PREVIEW69)
      await page.screenshot({
        path: `${process.env.PREVIEW69}/${width === 360 ? "phone" : "desktop"}69.png`,
      });
    await late.click();
    await expect(late).toHaveAttribute("aria-pressed", "true");
    await expect(soon).toHaveCount(0);
    await expect(page.getByRole("link", { name: /حيدر علي/ })).toBeVisible();
    expect(requests.at(-1)?.get("late")).toBe("true");
    await page.getByRole("button", { name: "عندي", exact: true }).click();
    await expect(page.getByRole("link", { name: /حيدر علي/ })).toHaveCount(0);
    await expect(page.getByRole("link", { name: /مصطفى محمد/ })).toBeVisible();
    expect(requests.at(-1)?.get("view")).toBe("mine");
    expect(requests.at(-1)?.get("late")).toBe("true");
    await page.getByRole("button", { name: "تنتظر صاحبها", exact: true }).click();
    await expect(page.getByText("لا ننتظر رداً من أحد.")).toBeVisible();
    await expect(late).toHaveCount(0);
    expect(requests.at(-1)?.has("late")).toBe(false);
  });
}
test("لا تظهر بيانات العرض السابق أو التنزيل بعد رفض التصفية", async ({ page }) => {
  await setup(page);
  await page.goto("/tickets");
  const old = page.getByRole("link", { name: /آية كريم/ });
  await expect(old).toBeVisible();
  await page.getByRole("combobox", { name: "الموضوع" }).selectOption("return");
  await expect(page.getByText("تعذّر عرض تذاكر الإرجاع")).toBeVisible();
  await expect(old).toHaveCount(0);
  await expect(page.getByRole("button", { name: "تنزيل Excel أو PDF" })).toHaveCount(0);
  await page.getByRole("button", { name: "إزالة الفلاتر" }).click();
  await expect(old).toBeVisible();
});
test("رفض رابط غير متوافق ثم الرجوع إلى التذاكر دون توسيع النطاق تلقائياً", async ({ page }) => {
  const requests = await setup(page);
  await page.goto("/tickets?view=closed&late=true&branchId=9");
  const reset = page.getByRole("button", { name: "العودة إلى تذاكر الدعم" });
  await expect(reset).toBeVisible();
  expect(requests).toHaveLength(0);
  await expect(page.getByRole("button", { name: "تنزيل Excel أو PDF" })).toHaveCount(0);
  await reset.click();
  await expect(page.getByRole("link", { name: /آية كريم/ })).toBeVisible();
  expect(requests.at(-1)?.has("branchId")).toBe(false);
  expect(requests.at(-1)?.has("late")).toBe(false);
});
test("المراجعة بلا دليل فروع تحتفظ برقم الشحنة وموضوعها وموعدها في التنزيل", async ({ page }) => {
  const requests = await setup(page);
  const reads: string[] = [];
  await page.route("**/api/auth/me", async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    data.user.permissions = ["dashboard.use", "audit.read"];
    await route.fulfill({ response, json: data });
  });
  page.on("request", (r) => reads.push(new URL(r.url()).pathname));
  const numeric = shipmentNumber(695);
  const arabic = numeric.replace(/[0-9]/g, (n) => "٠١٢٣٤٥٦٧٨٩"[Number(n)] ?? n);
  await page.goto(`/tickets?view=open&topic=pickup&branchId=٢&late=true&number=${arabic}`);
  const button = page.getByRole("button", { name: "تنزيل Excel أو PDF" });
  await expect(button).toBeVisible();
  expect(Object.fromEntries(requests.at(-1) ?? [])).toEqual({
    view: "open",
    topic: "pickup",
    branchId: "2",
    late: "true",
    number: numeric,
  });
  expect(reads).not.toContain("/api/branches");
  await expect(page.getByRole("button", { name: /افتح طلباً/ })).toHaveCount(0);
  await page.route("**/api/exports/tickets?*", (route) =>
    route.fulfill({ status: 403, json: { code: "forbidden", message: "اختبار" } }),
  );
  await button.click();
  const downloading = page.waitForRequest("**/api/exports/tickets?*");
  await page.getByRole("dialog").getByRole("button", { name: /Excel/ }).click();
  const params = new URL((await downloading).url()).searchParams;
  params.delete("format");
  expect(Object.fromEntries(params)).toEqual(Object.fromEntries(requests.at(-1) ?? []));
});

test("لا يعيد طلب صفحات الأرشيف تلقائياً ويمكن تحديثها من البداية", async ({ page }) => {
  await page.clock.install();
  const reads: string[] = [];
  await page.route("**/api/tickets?*", (route) => {
    const cursor = new URL(route.request().url()).searchParams.get("cursor") ?? "";
    reads.push(cursor);
    return route.fulfill({
      json: {
        items: [{ ...ticket, id: cursor ? 6902 : 6901 }],
        nextCursor: cursor ? null : "next",
      },
    });
  });
  await page.goto("/tickets");
  await page.getByRole("button", { name: "عرض المزيد" }).click();
  const reset = page.getByRole("button", { name: "تحديث من البداية" });
  await expect(reset).toBeVisible();
  await page.clock.fastForward(31000);
  await expect(page.locator("tbody tr")).toHaveCount(2);
  await reset.click();
  await expect(page.locator("tbody tr")).toHaveCount(1);
  expect(reads).toEqual(["", "next", ""]);
});
test("التحديث الدوري لا يغلق نافذة التنزيل", async ({ page }) => {
  await page.clock.install();
  const requests = await setup(page);
  await page.goto("/tickets");
  await page.getByRole("button", { name: "تنزيل Excel أو PDF" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await page.clock.fastForward(31000);
  await expect.poll(() => requests.length).toBeGreaterThan(1);
  await expect(dialog).toBeVisible();
});
