import { expect, test } from "@playwright/test";
import { shot } from "./helpers.ts";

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
