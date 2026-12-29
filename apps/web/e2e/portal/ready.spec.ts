import type { OwnHandoverWork, OwnPickupPlace, OwnShipmentCounts } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { fitsPhone } from "../helpers.ts";
import { ACCOUNTANT, PACKING } from "./merchant.ts";

const shortcuts = (page: Page) => page.getByRole("region", { name: "اختصارات الطلبات" });

test.describe("تجهيز الطلبات من الرئيسية", () => {
  test.use({ storageState: PACKING.session });

  test("ينقل إلى الطباعة أو التجهيز، ويحسب الأماكن مكتملة الملصقات دون المطلوب أو المعدود", async ({
    page,
  }) => {
    const counts: OwnShipmentCounts = {
      needs: 0,
      running: 37,
      returning: 0,
      deliveredToday: 0,
      yours: 37,
      company: 0,
      courier: 0,
      heldBack: 0,
      unprinted: 3,
    };
    const place = (storeId: number, ready: number): OwnPickupPlace => ({
      storeId,
      storeName: `متجر ${storeId}`,
      ready,
      unprinted: 0,
      heldBack: 0,
      times: [],
      pickup: null,
    });
    const work: OwnHandoverWork = {
      places: [
        place(1, 5),
        place(2, 2),
        { ...place(3, 8), unprinted: 3 },
        {
          ...place(4, 10),
          pickup: {
            id: 4,
            when: "غداً صباحاً",
            courierName: null,
            isOnWay: false,
            isLate: false,
            missed: null,
            mayChange: false,
          },
        },
        place(5, 12),
      ],
      confirms: [
        {
          id: 5,
          kind: "pickup",
          status: "confirming",
          storeName: "متجر 5",
          courierName: null,
          count: 12,
          at: "2026-12-10T08:00:00Z",
          confirmedByName: null,
          byApp: null,
          objectBy: null,
        },
      ],
      packing: [],
      toCheck: [],
      returning: 0,
    };
    await page.route("**/api/merchant-app/shipment-counts", (route) =>
      route.fulfill({ json: counts }),
    );
    await page.route("**/api/merchant-app/handover-work", (route) => route.fulfill({ json: work }));
    const pickups: string[] = [];
    await page.route("**/api/merchant-app/pickups**", (route) => {
      pickups.push(route.request().method());
      return route.abort();
    });
    await page.goto("/");
    const group = shortcuts(page);
    const print = group.getByRole("link", { name: /جاهز للطباعة/ });
    const transfer = group.getByRole("link", { name: /جاهز للنقل/ });
    await expect(print).toHaveAccessibleName("جاهز للطباعة 3");
    await expect(transfer).toHaveAccessibleName("جاهز للنقل 7");
    await fitsPhone(page, "portal-ready");
    await group.getByRole("button", { name: "اقرأ ملصقاً" }).click();
    await expect(page.getByRole("dialog", { name: "قراءة الملصق" })).toBeVisible();
    await page.keyboard.press("Escape");
    await print.click();
    await expect(page).toHaveURL(/\/orders\?place=yours&mark=unprinted$/);
    await page.goBack();
    await transfer.click();
    await expect(page).toHaveURL(/\/handover$/);
    await expect(page.getByRole("heading", { level: 1, name: "للمندوب" })).toBeVisible();
    expect(pickups).toEqual([]);
  });
});

test.describe("حسابات التاجر", () => {
  test.use({ storageState: ACCOUNTANT.session });
  test("لا يرى المحاسب اختصارات الطلبات ولا تُطلب أعدادها", async ({ page }) => {
    const requests: string[] = [];
    page.on("request", (request) => {
      if (/\/merchant-app\/(shipment-counts|handover-work)$/.test(request.url()))
        requests.push(request.url());
    });
    await page.goto("/");
    await expect(page.getByRole("link", { name: "افتح المال" })).toBeVisible();
    await expect(shortcuts(page)).toHaveCount(0);
    expect(requests).toEqual([]);
  });
});
