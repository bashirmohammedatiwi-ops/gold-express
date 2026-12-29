/** سجل التغييرات: من غيّر هذه الشحنة، ومن غيّر هذا الشيء، وماذا كان */
import { expect, test } from "@playwright/test";
import { ADMIN, createShipment, MANAGER, shot, shotAll } from "./helpers.ts";

test("المدير العام يجد من غيّر عنوان شحنة: بالرقم، ثم بما تغيّر، ثم بالموظف", async ({
  browser,
  baseURL,
}) => {
  const manager = await (await browser.newContext({ storageState: MANAGER.session })).newPage();
  await manager.goto("/");
  const number = await createShipment(manager);
  const edited = await manager.request.patch(`/api/shipments/${number}`, {
    headers: { origin: baseURL ?? "" },
    data: { address: "شارع المدينة، مقابل الصيدلية" },
  });
  expect(edited.status(), await edited.text()).toBe(200);
  const name: string = (await (await manager.request.get("/api/auth/me")).json()).user.fullName;

  const page = await (await browser.newContext({ storageState: ADMIN.session })).newPage();
  await page.goto("/settings/audit");
  await shotAll(page, "audit");
  const rows = page.locator("ol > li");
  const number_ = page.getByLabel("رقم شحنة");
  await number_.fill(number.slice(0, 6));
  await expect(page.getByText("اكتب رقم الشحنة كاملاً")).toBeVisible();
  await number_.fill(number);
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText(`${name} عدّل بيانات شحنة`);
  await expect(rows).toContainText("من قرب المدرسة إلى شارع المدينة، مقابل الصيدلية");
  await shotAll(page, "audit-shipment");
  await page.getByRole("button", { name: "امسح البحث" }).click();
  await expect(number_).toHaveValue("");
  await expect(rows.nth(1)).toBeVisible();

  await page.getByRole("button", { name: "بالموظف أو ما تغيّر" }).click();
  const dialog = page.getByRole("dialog", { name: "ابحث في السجل" });
  await dialog.getByLabel("ما تغيّر").selectOption("العنوان");
  await dialog.getByLabel("الموظف").fill(MANAGER.phone);
  await dialog.getByRole("button", { name }).click();
  await dialog.getByLabel("النوع").selectOption("الشحنات");
  await dialog.getByLabel("الفعل").selectOption("عدّل بيانات شحنة");
  await shot(page, "audit-search");
  await dialog.getByRole("button", { name: "اعرض" }).click();
  await expect(rows.first()).toContainText(number);
  await expect(page).toHaveURL(/action=shipment\.edited/);
  // يوم قبل بدء العمل: لا شيء، ويقول ذلك
  await page.goto("/settings/audit?from=2020-01-01&to=2020-01-02");
  await expect(page.getByText("لا تغيير بهذا البحث.")).toBeVisible();
});
