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

/** يفتح «لم تُسلَّم» لشحنة مع مندوب بلا نتيجة، ويعيد رابط صفحتها */
async function openFailure(page: Page, skip = 0) {
  const day = await dayWithWork(page, skip);
  await page.goto(`/couriers/${day.courierId}`);
  const button = page.getByRole("button", { name: "لم تُسلَّم" });
  const row = page.getByRole("listitem").filter({ has: button }).nth(skip);
  const href = (await row.getByRole("link").first().getAttribute("href")) ?? "";
  await row.getByRole("button", { name: "لم تُسلَّم" }).click();
  return { dialog: page.getByRole("dialog"), href };
}

/** يوم مندوب معه ما لم تُسجل نتيجته، بعد أن يُترك منه skip. اختبارات قبله قد تسجل نتائج مندوب فلا يبقى معه غير واحدة */
async function dayWithWork(page: Page, skip: number): Promise<CourierDay> {
  const read = async <T>(path: string): Promise<T> =>
    (await page.request.get(`/api${path}`)).json();
  const { user } = await read<Me>("/auth/me");
  for (const { courierId } of await read<CourierRow[]>(`/couriers?branchId=${user.branchId}`)) {
    const day = await read<CourierDay>(`/couriers/${courierId}/day`);
    if (day.held.filter((s) => s.needs === "result").length > skip) return day;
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
        const { dialog, href } = await openFailure(page);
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

      test("رفضها الزبون ودفع أجرة التوصيل: يراها المدير، ولا تظهر لمن سيعدّ النقد", async ({
        page,
        browser,
      }) => {
        const { dialog, href } = await openFailure(page, 1);
        const paid = dialog.getByLabel("دفع الزبون أجرة التوصيل كاملة");
        await dialog.getByLabel("سبب عدم التسليم").selectOption({ label: "لا يرد" });
        await expect(paid).toBeHidden();
        await dialog.getByLabel("سبب عدم التسليم").selectOption({ label: "رفض الطلب" });
        await paid.check();
        await shotAll(page, "fee-paid-choose");
        await dialog.getByRole("button", { name: "لم تُسلَّم" }).click();
        await expect(dialog).toBeHidden();
        await page.goto(href);
        await expect(page.getByText("آخر محاولة: رفض الطلب").first()).toBeVisible();
        await expect(page.getByText("دفع الزبون أجرة التوصيل")).toBeHidden();
        const manager = await browser.newPage({ storageState: ADMIN.session });
        await manager.goto(href);
        await expect(manager.getByText("أجرة التوصيل وحدها، فلم يأخذ الشحنة")).toBeVisible();
        await expect(manager.getByText("قُبضت أجرة توصيلها وحدها")).toBeVisible();
        await shotAll(manager, "fee-paid-shipment");
        await manager.close();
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
