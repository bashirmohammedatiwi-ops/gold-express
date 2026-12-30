import { expect, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
test("طلب استلام لا يفتح موعداً لمتجر خارج الفرع ولا يحفظ قبل الاختيار", async ({ page }) => {
  const calls: string[] = [];
  await page.route("**/api/merchants/32", async (route) => {
    const response = await route.fetch();
    const f = await response.json();
    f.stores = [
      { id: 201, branchId: 5, isActive: true, name: "خارج الفرع" },
      { id: 202, branchId: 7, isActive: true, name: "متجر النجف" },
    ];
    await route.fulfill({ response, json: f });
  });
  await page.route("**/api/pickups/options?*", (route) => {
    calls.push(new URL(route.request().url()).searchParams.get("branchId") ?? "");
    return calls.length === 1
      ? route.fulfill({ status: 503, json: { message: "تعذّر تحميل المواعيد", code: "retry" } })
      : route.continue();
  });
  await page.goto("/pickups");
  await page.getByRole("button", { name: "طلب استلام" }).click();
  const dialog = page.getByRole("dialog");
  const save = dialog.getByRole("button", { name: "سجّل الطلب" });
  await expect(save).toBeDisabled();
  await dialog.getByLabel("التاجر", { exact: true }).fill("دار الكتاب");
  await dialog.getByRole("button", { name: "دار الكتاب النجف" }).click();
  const stores = dialog.getByLabel("من أي متجر؟");
  await expect(stores.locator("option")).toHaveCount(2);
  await expect(stores).not.toContainText("خارج الفرع");
  expect(calls).toEqual([]);
  await stores.selectOption("202");
  await dialog.getByRole("button", { name: "حاول مرة ثانية" }).click();
  await dialog.getByLabel("متى نستلمها؟").selectOption({ index: 1 });
  await expect(save).toBeEnabled();
  expect(calls).toEqual(["7", "7"]);
});
test("كشف الراجع يختفي مع نافذته بعد رفض تحديث النطاق", async ({ page }) => {
  await page.clock.install();
  let denied = false;
  await page.route("**/api/handovers/555", (route) =>
    denied
      ? route.fulfill({ status: 403, json: { code: "denied", message: "لم يعد الكشف متاحاً" } })
      : route.fulfill({
          json: {
            id: 555,
            kind: "return",
            status: "counting",
            branchId: 7,
            branchName: "النجف",
            merchantName: "متجر التجربة",
            courierId: null,
            courierName: null,
            count: 1,
            openedAt: "2026-12-20T10:00:00Z",
            openedByName: "المخزن",
            notReceived: 0,
            flawed: 0,
            items: [
              { number: "10001000", recipientName: "زبون تجريبي", flaw: null, codAmount: null },
            ],
            left: [],
            aside: [],
          },
        }),
  );
  await page.goto("/handovers/555");
  await page.getByRole("button", { name: "استلمه التاجر بلا تطبيق" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  denied = true;
  await page.clock.fastForward(31000);
  await expect(page.getByText("لم يعد الكشف متاحاً")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("زبون تجريبي")).toHaveCount(0);
});
test("رابط العد لفرع مختلف لا يحمّل بيانات ذلك الفرع", async ({ page }) => {
  const calls: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/handovers")) calls.push(r.url());
  });
  await page.goto("/handovers?branchId=5&merchantId=999");
  await expect(page.getByRole("button", { name: "فتح كشوف فرعي" })).toBeVisible();
  expect(calls).toHaveLength(0);
  await page.getByRole("button", { name: "فتح كشوف فرعي" }).click();
  await expect(page).toHaveURL(/\/handovers$/);
  await expect.poll(() => calls.length).toBe(1);
  expect(calls[0]).toContain("branchId=7");
});
