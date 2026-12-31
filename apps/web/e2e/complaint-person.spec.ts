import type { Me } from "@dahab/shared";
import { expect, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });

for (const width of [1440, 360]) {
  test(`اختيار المشكو منه بالمعرّف عند تطابق الاسم والدور ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 980 });
    const { user }: Me = await (await page.request.get("/api/auth/me")).json();
    const writes: unknown[] = [];
    const name = "سالم علي";
    const phone = "07700008100";
    const text = "أريد مراجعة طريقة تعامل المندوب أثناء تسليم الطلب.";
    const respondBy = new Date(Date.now() + 60 * 60_000).toISOString();
    await page.route("**/api/ticket-counts*", (route) =>
      route.fulfill({
        json: {
          views: { mine: 0, open: 0, waiting: 0, in_case: 0, bad: 0, closed: 0 },
          late: 0,
          rated: { good: 0, bad: 0 },
        },
      }),
    );
    await page.route(/\/api\/tickets(?:\?.*)?$/, (route) => {
      const request = route.request();
      if (request.method() === "GET")
        return route.fulfill({ json: { items: [], nextCursor: null } });
      expect(request.method()).toBe("POST");
      writes.push(request.postDataJSON());
      return route.fulfill({ json: { id: 8801, priority: "normal", respondBy } });
    });
    const people = [
      "أحمد كريم",
      "أحمد كريم",
      "أحمد حسن",
      "أحمد سالم",
      "أحمد محمود",
      "أحمد فاضل",
      "أحمد طه",
      "أحمد جاسم",
    ].map((name, index) => ({
      name,
      role: "مندوب توصيل",
      id: `88000000-0000-4000-8000-0000aa88bb0${index + 1}`,
    }));
    const searches: (string | null)[] = [];
    await page.route("**/api/case-people*", (route) => {
      const request = route.request();
      expect(request.headers()["x-expected-user-id"]).toBe(user.id);
      searches.push(new URL(request.url()).searchParams.get("q"));
      return route.fulfill({ json: people });
    });
    await page.goto("/tickets");
    await page.getByRole("button", { name: "افتح طلباً من مكالمة" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "الزبون", exact: true }).click();
    await dialog.getByLabel("ماذا يريد؟").selectOption("complaint");
    await dialog.getByLabel("اسمه", { exact: true }).fill(name);
    await dialog.getByLabel("هاتفه", { exact: true }).fill(phone);
    await dialog.getByLabel("ماذا قال؟").fill(text);
    const search = dialog.getByLabel(/على من/);
    await search.fill("   أحمد   ");
    const limit = dialog.getByText(/أول 8/);
    await expect(limit).toBeVisible();
    expect(searches).toEqual(["أحمد"]);
    const namesakes = dialog.getByRole("button", { name: /أحمد كريم/ });
    await expect(namesakes).toHaveCount(2);
    await expect(namesakes.filter({ hasText: /aa88bb01/i })).toBeVisible();
    const selected = namesakes.filter({ hasText: /aa88bb02/i });
    await expect(selected).toBeVisible();
    await search.evaluate((el) => el.scrollIntoView({ block: "start" }));
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    if (process.env.PREVIEW88)
      await page.screenshot({
        path: `${process.env.PREVIEW88}/${width === 360 ? "phone" : "desktop"}88.png`,
      });
    expect(writes).toHaveLength(0);
    await selected.click();
    await expect(search).toHaveCount(0);
    await dialog.getByRole("button", { name: "احفظ", exact: true }).click();
    await expect(dialog.getByRole("heading", { name: "سُجلت برقم 8801" })).toBeVisible();
    expect(writes).toEqual([
      expect.objectContaining({
        aboutId: "88000000-0000-4000-8000-0000aa88bb02",
        expectedUserId: user.id,
        topic: "complaint",
        asker: "customer",
        name,
        phone,
        text,
      }),
    ]);
  });
}
