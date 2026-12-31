import type { Me } from "@dahab/shared";
import { expect, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });

test("المشكو منه التاسع بالمعرّف من الهاتف مع تعذّر الصفحة والعودة للبحث", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  const { user }: Me = await (await page.request.get("/api/auth/me")).json();
  const name = "سالم فراس";
  const people = Array.from({ length: 9 }, (_, index) => ({
    id: `90000000-0000-4000-8000-0000aa90bb0${index + 1}`,
    name,
    role: "مندوب توصيل",
  }));
  const writes: unknown[] = [];
  let second = 0;
  await page.route(/\/api\/tickets(?:\?.*)?$/, (route) => {
    const request = route.request();
    if (request.method() === "GET") return route.fulfill({ json: { items: [], nextCursor: null } });
    writes.push(request.postDataJSON());
    return route.fulfill({
      json: {
        id: 9001,
        priority: "normal",
        respondBy: new Date(Date.now() + 3600000).toISOString(),
      },
    });
  });
  await page.route("**/api/case-people*", (route) => {
    expect(route.request().headers()["x-expected-user-id"]).toBe(user.id);
    const params = new URL(route.request().url()).searchParams;
    const q = params.get("q");
    const offset = Number(params.get("offset"));
    if (q === name && offset === 8 && ++second === 1)
      return route.fulfill({ status: 422, json: { code: "invalid", message: "تعذّر البحث" } });
    const rows = q === name ? people : people.slice(0, 8);
    return route.fulfill({ json: rows.slice(offset, offset + 8) });
  });
  await page.goto("/tickets");
  await page.getByRole("button", { name: "افتح طلباً من مكالمة" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "الزبون", exact: true }).click();
  await dialog.getByLabel("ماذا يريد؟").selectOption("complaint");
  await dialog.getByLabel("اسمه", { exact: true }).fill("أحمد حسن");
  await dialog.getByLabel("هاتفه", { exact: true }).fill("07700009001");
  await dialog.getByLabel("ماذا قال؟").fill("لدي شكوى على مندوب التوصيل أثناء استلام الشحنة.");
  const search = dialog.getByLabel(/على من/);
  const next = dialog.getByRole("button", { name: "التالي", exact: true });
  const first = dialog.getByRole("button", { name: /aa90bb01/ });
  const ninth = dialog.getByRole("button", { name: /aa90bb09/ });
  await search.fill("فراس");
  await expect(first).toBeVisible();
  await next.click();
  await expect(dialog.getByText(/انتهت النتائج/)).toBeVisible();
  await dialog.getByRole("button", { name: "السابق", exact: true }).click();
  await expect(first).toBeVisible();
  await next.click();
  await expect(dialog.getByText(/انتهت النتائج/)).toBeVisible();
  await search.fill(name);
  await expect(first).toBeVisible();
  await next.press("Enter");
  await expect(dialog.getByText(/تعذّر البحث/)).toBeVisible();
  await expect(first).toHaveCount(0);
  await dialog.getByRole("button", { name: "أعد المحاولة" }).press("Enter");
  await expect(ninth).toBeVisible();
  await expect(first).toHaveCount(0);
  await expect(dialog.getByText(/تعذّر البحث/)).toHaveCount(0);
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await page.keyboard.press("Tab");
  await expect(ninth).toBeFocused();
  await page.keyboard.press("Enter");
  expect(writes).toHaveLength(0);
  await expect(search).toHaveCount(0);
  await dialog.getByRole("button", { name: "احفظ", exact: true }).click();
  await expect(dialog.getByRole("heading", { name: "سُجلت برقم 9001" })).toBeVisible();
  expect(writes).toEqual([
    expect.objectContaining({ aboutId: people[8]?.id, expectedUserId: user.id }),
  ]);
  expect(second).toBe(2);
});
