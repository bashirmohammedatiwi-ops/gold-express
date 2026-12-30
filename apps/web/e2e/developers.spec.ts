import { expect, test } from "@playwright/test";
import { fitsPhone, shot } from "./helpers.ts";

test("مبرمج التاجر يقرأ الدليل بلا دخول، بالعربية والإنكليزية، وينسخ مثاله", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/developers");
  await expect(page.getByRole("heading", { name: "أول شحنة" })).toBeVisible();
  await shot(page, "developers");
  const first = page.getByRole("region", { name: "أول شحنة" });
  await first.getByRole("button", { name: "Python" }).click();
  await first.getByRole("button", { name: "نسخ" }).click();
  await expect(first.getByRole("button", { name: "تم النسخ" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("import ");

  await page.getByRole("link", { name: "English" }).click();
  await expect(page.getByRole("heading", { name: "Your first shipment" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Copy" }).first()).toBeVisible();
  await shot(page, "developers-en");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/developers");
  await shot(page, "phone-developers", true);
  const wide = () => document.documentElement.scrollWidth - document.documentElement.clientWidth;
  expect(await page.evaluate(wide)).toBe(0);
  const link = page.getByRole("link", { name: "OpenAPI" });
  const openApi = await page.request.get((await link.getAttribute("href")) ?? "");
  expect((await openApi.json()).paths["/v1/shipments"]).toBeTruthy();
});

test("يقرأ طلباً في عدة طرود، ومن عند الباب، والراجع، وفتح متجر، بأمثلتها", async ({ page }) => {
  await page.goto("/developers");
  const sections = ["طلب في عدة طرود", "المندوب وصورة التسليم", "الراجع وكشوفه", "متاجرك"];
  for (const [i, name] of sections.entries()) {
    const section = page.getByRole("region", { name, exact: true });
    await expect(section.getByRole("heading", { name, exact: true })).toBeVisible();
    await page.goto(`/developers#${await section.getAttribute("id")}`);
    await fitsPhone(page, `link-guide-${i + 1}`);
  }
  await page.goto("/developers/en");
  const orders = page.getByRole("region", { name: "An order in several parcels" });
  await orders.getByRole("button", { name: "Python" }).click();
  await expect(orders.locator("pre").first()).toContainText("/v1/orders");
  await orders.scrollIntoViewIfNeeded();
  await fitsPhone(page, "link-guide-en");
});

test("يعرف المبرمج من صفحة الحال هل العطل عندنا، ولو كان سيرفرنا لا يجيب", async ({ page }) => {
  await page.goto("/developers");
  await page.getByRole("link", { name: "حال الخدمة الآن" }).click();
  await expect(page.getByText("تعمل", { exact: true })).toBeVisible();
  await expect(page.getByText("لا عطل عندنا الآن", { exact: false })).toBeVisible();
  const happened = page.getByRole("listitem").filter({ hasText: "دقيقة" });
  await expect(happened).toHaveCount(2);
  await expect(happened.first()).toContainText("الإشعارات متأخرة");
  await expect(happened.last()).toContainText("متوقفة");
  await shot(page, "link-status");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("link", { name: "English" }).click();
  await expect(page.getByText("Working", { exact: true })).toBeVisible();
  await shot(page, "phone-link-status-en", true);
  const wide = () => document.documentElement.scrollWidth - document.documentElement.clientWidth;
  expect(await page.evaluate(wide)).toBe(0);

  await page.route("**/v1/status*", (route) => route.fulfill({ status: 502, body: "" }));
  await page.goto("/developers/status");
  await expect(page.getByText("الخدمة لا تجيب الآن")).toBeVisible();
  await shot(page, "phone-link-status-down");
});
