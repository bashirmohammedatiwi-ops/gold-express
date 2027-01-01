import type { StoreWorkItem } from "@dahab/shared";
import { expect, test } from "@playwright/test";
import { ADMIN, MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session, viewport: { width: 360, height: 780 } });

const intake: StoreWorkItem = {
  kind: "receive",
  subject: null,
  subjectId: null,
  at: null,
  toBranchId: null,
  done: 0,
  waiting: 0,
  isLate: false,
};
const arrivals = Array.from(
  { length: 28 },
  (_, i): StoreWorkItem => ({
    ...intake,
    kind: "arrive",
    subject: "فرع الشمال",
    subjectId: String(500 + i),
    done: 1,
    waiting: 2,
  }),
);
const returns = Array.from(
  { length: 27 },
  (_, i): StoreWorkItem => ({
    ...intake,
    kind: "to_merchant",
    subject: `متجر ${100 + i}`,
    subjectId: String(100 + i),
    waiting: 4,
  }),
);

test("عمل طويل يعرض الجهتين على دفعات مستقلة ويبحث حتى آخر سطر", async ({ page }) => {
  let reads = 0;
  await page.route("**/api/store-work?*", (route) => {
    reads++;
    return route.fulfill({ json: [...arrivals, intake, ...returns] });
  });
  await page.goto("/store");
  const incoming = page.getByRole("list", { name: "أعمال الوارد" });
  const outgoing = page.getByRole("list", { name: "أعمال الخارج" });
  const rows = incoming.getByRole("listitem");
  const more = page.getByRole("button", { name: /عرض المزيد من الوارد/ });
  await expect(rows).toHaveCount(12);
  await expect(incoming.getByRole("button", { name: /أدخل ما وصل من التجار/ })).toBeEnabled();
  await expect(outgoing.getByRole("listitem")).toHaveCount(12);
  await expect(more).toHaveAccessibleName(/بقي 16$/);
  await more.scrollIntoViewIfNeeded();
  if (process.env.PREVIEW50)
    await page.screenshot({ path: `${process.env.PREVIEW50}/column50.png` });
  await more.press("Enter");
  await expect(rows).toHaveCount(24);
  await expect(rows.nth(12).getByRole("button")).toBeFocused();
  await expect(outgoing.getByRole("listitem")).toHaveCount(12);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await more.click();
  await expect(rows).toHaveCount(28);
  await expect(incoming.getByRole("button", { name: /رحلة 527/ })).toHaveCount(1);
  await expect(more).toHaveCount(0);
  await page.getByRole("button", { name: "طيّ أعمال الوارد" }).click();
  await expect(rows).toHaveCount(12);
  await expect(rows.first().getByRole("button")).toBeFocused();
  await more.click();
  const filters = page.getByRole("group", { name: "تصفية أعمال المسح" });
  await filters.getByRole("button", { name: /^وارد/ }).click();
  await expect(rows).toHaveCount(12);
  await more.click();
  const search = page.getByLabel("ابحث عن فرع أو مندوب أو تاجر");
  await search.fill("الشمال");
  await expect(rows).toHaveCount(12);
  await search.fill("٥٢٧");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("رحلة 527");
  await filters.getByRole("button", { name: /^الكل/ }).click();
  await search.fill("متجر ١٢٦");
  await expect(outgoing.getByRole("button", { name: /متجر 126/ })).toBeEnabled();
  expect(reads).toBe(1);
});

test("عدد الأعمال واحد في رأس الشاشة وفي التصفية، وخروج المندوبين بضغطة", async ({ page }) => {
  const courier: StoreWorkItem = {
    ...intake,
    kind: "go_out",
    subject: "حسين التجريبي",
    subjectId: "0190a000-0000-7000-8000-000000000001",
    waiting: 9,
  };
  await page.route("**/api/store-work?*", (route) =>
    route.fulfill({ json: [intake, ...returns.slice(0, 4), courier] }),
  );
  await page.goto("/store");
  await expect(page.getByText("أعمال بانتظار المخزن")).toBeVisible();
  const filters = page.getByRole("group", { name: "تصفية أعمال المسح" });
  // «أدخل ما وصل من التجار» سطر ثابت، ولا شيء ينتظر فيه
  await expect(filters.getByRole("button", { name: /^الكل/ })).toHaveText("الكل5");
  await filters.getByRole("button", { name: /^خروج المندوبين/ }).click();
  const outgoing = page.getByRole("list", { name: "أعمال الخارج" });
  await expect(outgoing.getByRole("listitem")).toHaveCount(1);
  await expect(outgoing).toContainText("خرّج حسين التجريبي");
});

test.describe("قراءة الإدارة", () => {
  test.use({ storageState: ADMIN.session, viewport: { width: 1440, height: 900 } });
  test("توسيع قائمة الفرع لا يتيح المسح وينقل التركيز إلى السطر الجديد", async ({ page }) => {
    const writes: string[] = [];
    page.on("request", (r) => {
      if (r.method() === "POST" && r.url().includes("/api/scan-sessions")) writes.push(r.url());
    });
    await page.route("**/api/store-work?*", (route) =>
      route.fulfill({ json: [...arrivals, intake, ...returns] }),
    );
    await page.goto("/store?branchId=7");
    const outgoing = page.getByRole("list", { name: "أعمال الخارج" });
    const rows = outgoing.getByRole("listitem");
    await expect(rows).toHaveCount(12);
    await expect(rows.first().getByRole("button")).toBeDisabled();
    if (process.env.PREVIEW50)
      await page.screenshot({ path: `${process.env.PREVIEW50}/office50.png`, fullPage: true });
    const more = page.getByRole("button", { name: /عرض المزيد من الخارج/ });
    await more.press("Enter");
    await expect(rows).toHaveCount(24);
    await expect(rows.nth(12)).toBeFocused();
    await expect(rows.nth(12).getByRole("button")).toBeDisabled();
    await more.click();
    await expect(rows).toHaveCount(27);
    await expect(rows.nth(24)).toBeFocused();
    await expect(outgoing.locator("button:enabled")).toHaveCount(0);
    expect(writes).toEqual([]);
  });
});
