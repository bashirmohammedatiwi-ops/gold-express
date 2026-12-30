import { expect, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });

for (const store of [true, false]) {
  test(
    store
      ? "المخزن دون قراءة لا يطلب عدّاد اليوم أو فحص الوصل"
      : "لا يفتح نموذجاً لا يمكنه استرجاع شحنته بعد الحفظ",
    async ({ page }) => {
      const calls: string[] = [];
      await page.route("**/api/auth/me", async (route) => {
        const response = await route.fetch();
        const me = await response.json();
        me.user.permissions = [
          "dashboard.use",
          "shipments.write",
          "merchants.read",
          "branches.read",
          ...(store ? ["shipments.store"] : []),
        ];
        await route.fulfill({ response, json: me });
      });
      page.on("request", (request) => {
        const path = new URL(request.url()).pathname;
        if (path.startsWith("/api/shipments/entries")) calls.push(path);
      });
      await page.goto("/shipments/entry?merchantId=32&governorate=najaf");
      const ref = page.locator("input[name=reference]");
      if (store) {
        await expect(page.getByText(/عدّاد اليوم وفحص التكرار/)).toBeVisible();
        await expect(ref).toBeFocused();
        await ref.fill("٦٠٠");
        await ref.press("Enter");
        await expect(page.getByLabel("هاتف الزبون", { exact: true })).toBeFocused();
        await expect(page.getByRole("button", { name: "احفظ وابدأ التالي" })).toBeEnabled();
      } else {
        await expect(page.getByText(/لا تسمح صلاحياتك الحالية/)).toBeVisible();
        await expect(ref).toHaveCount(0);
      }
      await expect(page.getByText("أدخلتها اليوم")).toHaveCount(0);
      expect(calls).toEqual([]);
    },
  );
}
