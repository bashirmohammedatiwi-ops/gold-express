import { expect, test } from "@playwright/test";
import { ADMIN } from "./helpers.ts";

test.use({ storageState: ADMIN.session });
test("لا تُحمّل أدلة المواقع ولا صفحات القائمة قبل طلبها، ويمكن إعادة محاولة النقد منفرداً", async ({
  page,
}) => {
  const paths: string[] = [];
  let retry = false;
  await page.route("**/api/cash-line*", (route) =>
    retry
      ? route.continue()
      : route.fulfill({ status: 422, json: { message: "تعذّر تحديث النقد" } }),
  );
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (url.pathname.startsWith("/api/") || url.searchParams.has("_rsc")) paths.push(url.pathname);
  });
  await page.goto("/");
  const again = page.getByRole("button", { name: "حاول مرة ثانية" });
  await expect(again).toBeVisible();
  await page.waitForLoadState("networkidle");
  for (const path of ["/api/regions", "/api/branches", "/settings", "/merchants"])
    expect(paths).not.toContain(path);
  const before = paths.filter((x) => x === "/api/overview").length;
  retry = true;
  await again.click();
  await expect(page.getByRole("link", { name: "من يحمله" })).toBeVisible();
  expect(paths.filter((x) => x === "/api/overview")).toHaveLength(before);
  await page.getByRole("button", { name: "كل الفروع، اليوم" }).click();
  await expect
    .poll(() => paths.includes("/api/branches") && paths.includes("/api/regions"))
    .toBe(true);
});

test("بعد تصغير الشاشة تبدأ أولوية الفروع من أول فرع وتحتفظ بصفحة الحاسوب", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route("**/api/overview/branches?*", async (route) => {
    const params = new URL(route.request().url()).searchParams;
    if (params.get("show")) return route.continue();
    const response = await route.fetch();
    const body = await response.json();
    body.total = 12;
    body.items = [
      { ...body.items[0], name: `أولوية ${params.get("page")} حجم ${params.get("size")}` },
    ];
    await route.fulfill({ response, json: body });
  });
  await page.goto("/");
  await expect(page.getByText("أولوية 1 حجم 8")).toBeVisible();
  await page.getByRole("button", { name: "التالي", exact: true }).click();
  await expect(page.getByText("أولوية 2 حجم 8")).toBeVisible();
  await page.setViewportSize({ width: 360, height: 780 });
  await expect(page.getByText("أولوية 1 حجم 3")).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByText("أولوية 2 حجم 8")).toBeVisible();
});
