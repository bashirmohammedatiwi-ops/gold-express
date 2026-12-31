import type { Me } from "@dahab/shared";
import { expect, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });

for (const width of [1440, 360]) {
  test(`استعادة تسجيل المكالمة بالطلب نفسه بعد انقطاع الرد ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 980 });
    const { user }: Me = await (await page.request.get("/api/auth/me")).json();
    const writes: unknown[] = [];
    const name = "سالم علي";
    const phone = "07700008100";
    const text = "أريد معرفة أوقات استقبال الطرود في الفرع يوم الخميس.";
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
      if (writes.length === 1)
        return route.fulfill({
          status: 503,
          json: { code: "unavailable", message: "لم يصل تأكيد حفظ الطلب." },
        });
      return route.fulfill({ json: { id: 8101, priority: "normal", respondBy } });
    });
    await page.goto("/tickets");
    await page.getByRole("button", { name: "افتح طلباً من مكالمة" }).click();
    const dialog = page.getByRole("dialog");
    const shot = async (suffix = "") => {
      expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      if (process.env.PREVIEW81)
        await page.screenshot({
          path: `${process.env.PREVIEW81}/${width === 360 ? "phone" : "desktop"}81${suffix}.png`,
        });
    };
    await dialog.getByRole("button", { name: "الزبون", exact: true }).click();
    await dialog.getByLabel("ماذا يريد؟").selectOption("other");
    await dialog.getByLabel("اسمه", { exact: true }).fill(name);
    await dialog.getByLabel("هاتفه", { exact: true }).fill(phone);
    await dialog.getByLabel("ماذا قال؟").fill(text);
    await shot("-form");
    await dialog.getByRole("button", { name: "احفظ", exact: true }).click();
    const retry = dialog.getByRole("button", { name: "أعد إرسال الطلب نفسه" });
    await expect(retry).toBeEnabled();
    await expect(
      dialog.locator(
        "input:enabled:not([readonly]), textarea:enabled:not([readonly]), select:enabled",
      ),
    ).toHaveCount(0);
    await expect(
      dialog.getByRole("button", { name: "التاجر", exact: true, disabled: false }),
    ).toHaveCount(0);
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({
      requestId: expect.stringMatching(
        /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i,
      ),
      expectedUserId: user.id,
      asker: "customer",
      topic: "other",
      name,
      phone,
      text,
      number: null,
      merchantId: null,
      aboutId: null,
      priority: null,
    });
    await retry.scrollIntoViewIfNeeded();
    await shot();
    await retry.click();
    await expect(dialog.getByRole("heading", { name: "سُجلت برقم 8101" })).toBeVisible();
    await expect(dialog.getByText("موعد أول رد")).toBeVisible();
    await expect(dialog.locator("time")).toHaveAttribute("datetime", respondBy);
    await expect(dialog.getByRole("button", { name: "نسخ رقم الطلب" })).toBeVisible();
    await shot("-success");
    await dialog.getByRole("button", { name: "تم", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    expect(writes).toHaveLength(2);
    expect(writes[1]).toEqual(writes[0]);
  });
}

test("دون قراءة التجار نطلب رقم الشحنة ولا نعرض مهلة الحل كموعد أول رد", async ({ page }) => {
  const me: Me = await (await page.request.get("/api/auth/me")).json();
  const reads: string[] = [];
  await page.route("**/api/auth/me", (route) =>
    route.fulfill({
      json: {
        ...me,
        user: {
          ...me.user,
          permissions: me.user.permissions.filter((p) => p !== "merchants.read"),
        },
      },
    }),
  );
  page.on("request", (r) => {
    if (new URL(r.url()).pathname === "/api/merchants") reads.push(r.url());
  });
  await page.route(/\/api\/tickets$/, (route) => {
    if (route.request().method() !== "POST") return route.continue();
    expect(route.request().postDataJSON()).toMatchObject({ merchantId: null, number: "123456" });
    return route.fulfill({
      status: 201,
      json: {
        id: 8102,
        priority: "normal",
        respondBy: new Date(Date.now() + 3600000).toISOString(),
        reviewStatus: true,
      },
    });
  });
  await page.goto("/tickets");
  await page.getByRole("button", { name: "افتح طلباً من مكالمة" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/لا يتيح دورك/)).toBeVisible();
  await expect(dialog.getByRole("searchbox")).toHaveCount(0);
  await dialog.getByLabel("ماذا يريد؟").selectOption("other");
  await dialog.getByLabel("رقم الشحنة").fill("١٢٣ ٤٥٦");
  await dialog.getByLabel("ماذا قال؟").fill("أريد معرفة موعد الوصول");
  await dialog.getByRole("button", { name: "احفظ", exact: true }).click();
  await expect(dialog.getByText(/تقدّمت معالجته/)).toBeVisible();
  await expect(dialog.locator("time")).toHaveCount(0);
  expect(reads).toEqual([]);
});
