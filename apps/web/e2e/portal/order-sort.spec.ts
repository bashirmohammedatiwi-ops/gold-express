import type { OwnShipmentSummary } from "@dahab/shared";
import { expect, test } from "@playwright/test";
import { fitsPhone } from "../helpers.ts";
import { PACKING } from "./merchant.ts";

test.use({ storageState: PACKING.session });

function order(recipientName: string, number: string, codAmount: number): OwnShipmentSummary {
  return {
    number,
    reference: null,
    oldNumber: null,
    fragile: false,
    parcelSize: null,
    recipientName,
    recipientPhone: "07700000000",
    governorate: "basra",
    areaName: "العشار",
    storeName: null,
    codAmount,
    title: "جاهزة للاستلام",
    tone: "plain",
    place: "yours",
    placeText: "عندك",
    next: null,
    isHeldBack: false,
    isPrinted: false,
    stage: "yours",
    need: null,
    postponedTo: null,
    courierName: null,
    parcel: null,
    createdAt: "2026-01-02T10:00:00Z",
    statusChangedAt: "2026-01-02T10:00:00Z",
  };
}

test("ترتيب بلا ملصق يطلب كل صفحة بفرزها ويمسح التحديد عند تغييره", async ({ page }) => {
  const low = order("قاسم", "1000000018", 5000);
  const high = order("مريم", "1000000026", 8000);
  const calls: URLSearchParams[] = [];
  await page.route("**/api/merchant-app/shipments?*", (route) => {
    const query = new URL(route.request().url()).searchParams;
    calls.push(query);
    const rows = query.get("order") === "asc" ? [low, high] : [high, low];
    const more = query.has("cursor");
    return route.fulfill({ json: { items: [rows[more ? 1 : 0]], nextCursor: more ? null : 92 } });
  });
  await page.goto("/orders?place=yours&mark=unprinted&governorate=basra&channel=none");
  const sort = page.getByRole("combobox", { name: "ترتيب الطلبات" });
  const selected = page.getByRole("button", { name: "اطبع ملصقاتها" });
  const body = page.locator("tbody tr");
  await page.getByRole("checkbox", { name: "حدد طلب مريم" }).check();
  await expect(selected).toBeVisible();
  expect(calls[0]?.has("sort")).toBe(false);
  await sort.selectOption("codAmount:asc");
  await expect(body.first()).toContainText("قاسم");
  await expect(selected).toHaveCount(0);
  await expect(body).toHaveCount(1);
  expect(calls.some((params) => params.has("cursor"))).toBe(false);
  await page.getByRole("checkbox", { name: "حدد طلب قاسم" }).check();
  await page.getByRole("button", { name: "عرض المزيد" }).click();
  await expect(body).toHaveCount(2);
  expect(Object.fromEntries(calls.at(-1) ?? [])).toMatchObject({
    sort: "codAmount",
    order: "asc",
    cursor: "92",
    place: "yours",
    mark: "unprinted",
    governorate: "basra",
    channel: "none",
  });
  await expect(selected).toBeVisible();
  await page.getByRole("checkbox", { name: "حدد طلب مريم" }).check();
  await page.evaluate(() => localStorage.setItem("label-paper", "a4"));
  await selected.click();
  const dialog = page.getByRole("dialog", { name: "طباعة الملصقات" });
  await expect(dialog.getByRole("link")).toHaveAttribute("href", /numbers=1000000018,1000000026&/);
  const sizes = dialog.getByRole("radio");
  await expect(sizes).toHaveCount(3);
  await expect(dialog.getByRole("radio", { name: /A4/ })).toBeChecked();
  await expect(dialog.getByText("أربعة ملصقات في كل ورقة")).toBeVisible();
  await expect(dialog.getByRole("link")).toHaveAttribute("href", /&paper=a4$/);
  await fitsPhone(page, "portal-label-papers");
  await dialog.getByRole("radio", { name: /10×10/ }).check();
  await expect(dialog.getByRole("link")).toHaveAttribute(
    "href",
    "/api/merchant-app/labels?numbers=1000000018,1000000026&paper=square",
  );
  await page.keyboard.press("Escape");
  await selected.click();
  await expect(dialog.getByRole("radio", { name: /10×10/ })).toBeChecked();
  await page.keyboard.press("Escape");
  await sort.selectOption("codAmount:desc");
  await expect(body.first()).toContainText("مريم");
  await expect(selected).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: "حدد طلب مريم" })).not.toBeChecked();
  await page.getByRole("button", { name: /دون قناة بيع/ }).click();
  await expect(page).not.toHaveURL(/channel=/);
  await expect(sort).toHaveValue("codAmount:desc");
  await fitsPhone(page, "portal-order-sort");
});
