import type { Case, CaseCounts } from "@dahab/shared";
import { expect, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session, viewport: { width: 360, height: 780 } });

test("الأرشيف يطلب عدد كل الفترات والنوع المختار فقط عند فتحه", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname === "/api/case-counts") requests.push(url.search);
  });
  await page.goto("/cases?view=working");
  const tab = page.getByRole("button", { name: "أُغلقت", exact: true });
  await expect(tab).toBeVisible();
  expect(requests.some((query) => query.includes("view=closed"))).toBe(false);
  await tab.click();
  const archive = page.getByRole("heading", { name: "أرشيف القضايا المغلقة" });
  await expect(archive).toBeVisible();
  await expect(page.getByText(/المعروض .* من .*كل الفترات/)).toBeVisible();
  const selected = page
    .getByRole("group", { name: "حالة القضية" })
    .getByRole("button", { pressed: true });
  await expect(selected).toHaveText(/^أُغلقت/);
  await expect(selected).toBeInViewport({ ratio: 1 });
  const dir = process.env.PREVIEW41;
  if (dir) await page.screenshot({ path: `${dir}/archive41.png` });
  await page.getByRole("button", { name: /^تصفية/ }).click();
  const filtered = (path: string) =>
    page.waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        url.pathname === path &&
        url.searchParams.get("view") === "closed" &&
        url.searchParams.get("kind") === "duplicate_order"
      );
    });
  const [counts, rows] = await Promise.all([
    filtered("/api/case-counts"),
    filtered("/api/cases"),
    page.getByRole("combobox", { name: "النوع", exact: true }).selectOption("duplicate_order"),
  ]);
  const { views } = (await counts.json()) as CaseCounts;
  const { items } = (await rows.json()) as { items: Case[] };
  await expect(
    page.getByText(`المعروض ${items.length} من ${views.closed.toLocaleString("en")} · كل الفترات`),
  ).toBeVisible();
  await page.getByRole("button", { name: /^عند الموظفين/ }).click();
  await expect(archive).toHaveCount(0);
});
