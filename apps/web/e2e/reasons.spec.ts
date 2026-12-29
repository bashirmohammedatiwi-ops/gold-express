import type { CourierDay, CourierRow, Me } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { ADMIN, CASHIER, shotAll } from "./helpers.ts";

const DETAIL = `رن ولم يجب ${String(Date.now()).slice(-5)}`;

async function noAnswerThen(page: Page, action: string) {
  await page.getByRole("button", { name: "تعديل لا يرد" }).click();
  const dialog = page.getByRole("dialog", { name: "تعديل «لا يرد»" });
  await dialog.getByRole("radio", { name: action }).check();
  return dialog;
}

/** يوم مندوب معه ما لم تُسجل نتيجته */
async function dayWithWork(page: Page): Promise<CourierDay> {
  const read = async <T>(path: string): Promise<T> =>
    (await page.request.get(`/api${path}`)).json();
  const { user } = await read<Me>("/auth/me");
  for (const { courierId } of await read<CourierRow[]>(`/couriers?branchId=${user.branchId}`)) {
    const day = await read<CourierDay>(`/couriers/${courierId}/day`);
    if (day.held.some((s) => s.needs === "result")) return day;
  }
  throw new Error("no courier has a parcel without a result");
}

test.describe
  .serial("أسباب عدم التسليم", () => {
    test.describe("الإدارة", () => {
      test.use({ storageState: ADMIN.session });
      test("تضيف تفصيلاً تحت «لا يرد»، وتجعل المحاولة تُعاد وحدها", async ({ page }) => {
        await page.goto("/settings/reasons");
        await page.getByRole("button", { name: "تفصيل جديد تحت لا يرد" }).click();
        await page.getByLabel("الاسم").fill(DETAIL);
        await page.keyboard.press("Enter");
        await expect(page.getByRole("button", { name: `تعديل ${DETAIL}` })).toBeVisible();
        const dialog = await noAnswerThen(page, "تُعاد المحاولة وحدها");
        await dialog.getByLabel("بعد كم ساعة").fill("2");
        await dialog.getByLabel("كم مرة").fill("3");
        await shotAll(page, "reason-dialog");
        await dialog.getByRole("button", { name: "احفظ" }).click();
        await expect(dialog).toBeHidden();
        await expect(page.getByText("تُعاد المحاولة بعد ساعتين من الدوام")).toBeVisible();
        await shotAll(page, "reasons");
      });
    });

    test.describe("المحاسب", () => {
      test.use({ storageState: CASHIER.session });
      test("يسجل السبب وتفصيله عن المندوب، ويرى متى تُعاد، ويبحث به", async ({ page }) => {
        const day = await dayWithWork(page);
        await page.goto(`/couriers/${day.courierId}`);
        const row = page.getByRole("listitem").filter({
          has: page.getByRole("button", { name: "لم تُسلَّم" }),
        });
        const link = row.first().getByRole("link").first();
        const href = (await link.getAttribute("href")) ?? "";
        await row.first().getByRole("button", { name: "لم تُسلَّم" }).click();
        const dialog = page.getByRole("dialog");
        await dialog.getByLabel("سبب عدم التسليم").selectOption({ label: "لا يرد" });
        await dialog.getByLabel("تفصيله (اختياري)").selectOption({ label: DETAIL });
        await shotAll(page, "reason-choose");
        await dialog.getByRole("button", { name: "لم تُسلَّم" }).click();
        await expect(dialog).toBeHidden();
        await page.goto(href);
        await expect(page.getByText(`آخر محاولة: لا يرد: ${DETAIL}. تُعاد وحدها`)).toBeVisible();
        await shotAll(page, "reason-shipment");
        await page.goto("/shipments");
        await page.getByRole("button", { name: "أضف شرطاً" }).click();
        await page.getByLabel("سبب التعثر").selectOption({ label: `لا يرد: ${DETAIL}` });
        await page.keyboard.press("Escape");
        await expect(page.getByText(`سببها «لا يرد: ${DETAIL}»`)).toBeVisible();
        await expect(page.locator("tbody tr")).toHaveCount(1);
      });
    });

    test.describe("بعدها", () => {
      test.use({ storageState: ADMIN.session });
      test("يعود السبب إلى موظف المتابعة", async ({ page }) => {
        await page.goto("/settings/reasons");
        const dialog = await noAnswerThen(page, "يتصل موظف المتابعة");
        await dialog.getByRole("button", { name: "احفظ" }).click();
        await expect(dialog).toBeHidden();
      });
    });
  });
