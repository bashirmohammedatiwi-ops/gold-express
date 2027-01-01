import { expect, type Page, test } from "@playwright/test";
import { fitsPhone, MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });

async function selectFirst(page: Page) {
  await page.getByRole("button", { name: "حدد", exact: true }).click();
  const checkbox = page.getByRole("checkbox", { name: /^تحديد / }).first();
  await checkbox.check();
  await expect(checkbox).toBeChecked();
  return checkbox;
}
test("تغيير الأعمدة يحفظ التحديد وتغيير البحث يعزله عن النتائج الجديدة", async ({ page }) => {
  let release = () => {};
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(/\/api\/shipments\?late=true/, async (route) => {
    await wait;
    await route.fulfill({ json: { items: [], nextCursor: null } });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/shipments?status=at_warehouse");
  const checkbox = await selectFirst(page);
  if (process.env.PREVIEW56)
    await page.screenshot({ path: `${process.env.PREVIEW56}/select56.png` });
  await page.getByRole("button", { name: "الأعمدة", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "للمال" }).click();
  await dialog.getByRole("button", { name: "اعرضها" }).click();
  await expect(page.getByRole("columnheader", { name: "للتاجر (د.ع)" })).toBeVisible();
  await expect(checkbox).toBeChecked();
  try {
    await page.getByRole("button", { name: "متأخرة", exact: true }).click();
    await expect(page).toHaveURL(/late=true/);
    await expect(page.locator("tbody tr")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /تنزيل Excel|أسندها إلى مندوب/ })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "الملصقات", exact: true })).toHaveCount(0);
  } finally {
    release();
  }
  await expect(page.getByText(/لا توجد شحنة بهذه الشروط/)).toBeVisible();
});
test("الإلغاء أثناء طلب الصفحة التالية لا يعيد التحديد عند وصولها", async ({ page }) => {
  let release = () => {};
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  let requests = 0;
  const source = await (await page.request.get("/api/shipments")).json();
  await page.route(/\/api\/shipments(\?|$)/, async (route) => {
    const more = new URL(route.request().url()).searchParams.has("cursor");
    requests++;
    if (more) await wait;
    await route.fulfill({
      json: { items: source.items.slice(more ? 1 : 0, more ? 2 : 1), nextCursor: more ? null : 27 },
    });
  });
  await page.goto("/shipments");
  await selectFirst(page);
  try {
    await page.getByRole("button", { name: /حدد أول/ }).click();
    await expect.poll(() => requests).toBe(2);
    await page.getByRole("button", { name: "ألغِ التحديد", exact: true }).click();
  } finally {
    release();
  }
  await expect(page.locator("tbody tr")).toHaveCount(2);
  await expect(page.getByRole("checkbox", { name: /^تحديد / })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "حدد", exact: true })).toBeVisible();
});
test("خطأ المجموع له إعادة محاولة ولا يعرض عينة العشرة آلاف كإجمالي نقد", async ({ page }) => {
  let count = 0;
  await page.route(/\/api\/shipments\/totals(\?|$)/, (route) => {
    return ++count === 1
      ? route.fulfill({ status: 400, json: { message: "تعذّر الحساب" } })
      : route.fulfill({ json: { count: 10000, isMore: true, amount: null, hidden: 9988 } });
  });
  await page.goto("/shipments");
  await page.getByRole("button", { name: "أعد حساب الإجمالي" }).click();
  await expect(page.getByText(/ضيّق البحث/)).toBeVisible();
  await expect(page.getByText(/9,988/)).toHaveCount(0);
  expect(count).toBe(2);
});
test("المشاهدة وحدها لا تعرض تحديد الطلبات أو إجراءاتها", async ({ page }) => {
  await page.route("**/api/auth/me", async (route) => {
    const response = await route.fetch();
    const me = await response.json();
    me.user.permissions = ["dashboard.use", "shipments.read"];
    await route.fulfill({ response, json: me });
  });
  await page.goto("/shipments");
  await expect(page.locator("tbody tr").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /^حدد/ })).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: /^تحديد / })).toHaveCount(0);
  await expect(page.getByRole("group", { name: "إجراءات الشحنات المحددة" })).toHaveCount(0);
});
test("كاتب الشحنات يطبع الملصق دون إسناد أو إجراء جماعي", async ({ page }) => {
  await page.route("**/api/auth/me", async (route) => {
    const response = await route.fetch(),
      me = await response.json();
    await route.fulfill({
      response,
      json: {
        ...me,
        user: {
          ...me.user,
          role: "entry",
          permissions: ["dashboard.use", "shipments.read", "shipments.write"],
        },
      },
    });
  });
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/shipments?open=true");
  await page.getByRole("button", { name: "حدد للطباعة" }).click();
  await page
    .getByRole("checkbox", { name: /^تحديد / })
    .first()
    .check();
  await expect(page.getByRole("link", { name: "الملصقات", exact: true })).toHaveAttribute(
    "href",
    /\/api\/labels\?numbers=\d+/,
  );
  const selection = page.getByRole("group", { name: "إجراءات الشحنات المحددة" });
  await expect(selection.getByRole("button")).toHaveCount(1);
  await expect(selection.getByRole("button")).toHaveAccessibleName("ألغِ تحديدها كلها");
  const link = selection.getByRole("link", { name: "الملصقات", exact: true });
  const size = selection.getByRole("combobox", { name: "ورق الملصقات" });
  await expect(size).toHaveValue("label");
  await expect(size.locator("option")).toHaveText(["10×15 سم", "10×10 سم", "ورق A4"]);
  await expect(link).toHaveAttribute("href", /&paper=label$/);
  await size.selectOption("square");
  await expect(link).toHaveAttribute("href", /&paper=square$/);
  await size.selectOption("a4");
  await expect(link).toHaveAttribute("href", /&paper=a4$/);
  await expect(size).toBeInViewport({ ratio: 1 });
  const file = await page.request.get((await link.getAttribute("href")) ?? "");
  expect(file.status()).toBe(200);
  expect(file.headers()["content-type"]).toContain("application/pdf");
  // يسأل السيرفر أيها بلا ملصق، فيظهر زر واحد لها وحدها
  await page.route("**/api/labels/waiting?*", (route) =>
    route.fulfill({ json: { numbers: ["1000000018"] } }),
  );
  await link.click();
  await expect(selection.getByRole("button", { name: "طُبع الملصق" })).toBeInViewport({ ratio: 1 });
  await fitsPhone(page, "bulk-printed");
  await page.setViewportSize({ width: 360, height: 780 });
  await expect(page.getByRole("button", { name: /أسندها إلى مندوب|حدد شحنات المخزن/ })).toHaveCount(
    0,
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  if (process.env.PREVIEW56)
    await page.screenshot({ path: `${process.env.PREVIEW56}/phone56.png` });
  await page.getByRole("button", { name: "ألغِ التحديد", exact: true }).click();
  await expect(selection).toHaveCount(0);
});
test("اختفاء شحنة عند التحديث يوقف المعاينة المفتوحة", async ({ page }) => {
  const source = await (await page.request.get("/api/shipments")).json();
  let changed = false;
  await page.route(/\/api\/shipments(\?|$)/, (route) =>
    route.fulfill({ json: { items: source.items.slice(changed ? 1 : 0, 2), nextCursor: null } }),
  );
  await page.goto("/shipments");
  await selectFirst(page);
  await page.getByRole("button", { name: "أسندها إلى مندوب" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  changed = true;
  await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
  await expect(dialog.getByRole("alert")).toContainText("تغيّرت الشحنات المعروضة");
  await expect(dialog.getByRole("button", { name: /نفّذ على/ })).toHaveCount(0);
  await dialog.getByText("رجوع إلى القائمة").click();
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.getByRole("checkbox", { name: /^تحديد / })).not.toBeChecked();
});
