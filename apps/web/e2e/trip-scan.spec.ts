import { expect, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
test("يتبع المسح الناجح حتى لو فشلت إعادة قراءة الرحلة", async ({ page }) => {
  const me = await (await page.request.get("/api/auth/me")).json();
  let started = false,
    failed = false;
  await page.route("**/api/trips/54001", (route) => {
    if (started) {
      failed = true;
      return route.fulfill({ status: 400, json: { message: "تعذر التحديث" } });
    }
    return route.fulfill({
      json: {
        id: 54001,
        status: "loading",
        fromBranchId: me.user.branchId,
        toBranchId: 99,
        fromBranchName: "النجف",
        toBranchName: "البصرة",
        driverName: "حسن",
        loaded: 0,
        arrived: 0,
        missing: 0,
        leftAt: null,
        arrivedAt: null,
        expectedAt: "2030-01-01T09:00:00Z",
        cost: null,
        shipments: [],
      },
    });
  });
  await page.route("**/api/scan-sessions", (route) => {
    started = true;
    return route.fulfill({ status: 201, json: { id: 54011 } });
  });
  await page.goto("/trips/54001");
  await page.getByRole("button", { name: "ابدأ التحميل" }).click();
  await expect(page).toHaveURL(/\/scan\/54011/);
  expect(failed).toBe(true);
});
