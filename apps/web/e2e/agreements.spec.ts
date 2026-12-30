import { expect, test } from "@playwright/test";
import { ADMIN, MANAGER, openSection, shot } from "./helpers.ts";

test("مدير الفرع يقترح سعراً تحت الحد، ولا يسري إلا بموافقة الإدارة العامة", async ({ browser }) => {
  const branch = await browser.newContext({ storageState: MANAGER.session });
  const manager = await branch.newPage();
  await manager.goto("/");
  await openSection(manager, "إدارة التجار");
  await manager.getByRole("link", { name: "الأسعار المتفق عليها" }).click();
  await manager.getByRole("link", { name: "سعر جديد" }).click();
  await manager.getByLabel("التاجر", { exact: true }).fill("إلكترونيات المدى");
  await manager.getByRole("button", { name: "إلكترونيات المدى النجف" }).click();
  await manager.getByLabel("الأجرة (د.ع)").fill("3500");
  await manager.getByLabel("على أي أساس تفاوضتم").fill("خمسون شحنة كل يوم");
  await shot(manager, "agreement-new", true);
  await manager.getByRole("button", { name: "أرسله للموافقة" }).click();
  await expect(manager.getByText("فينتظر موافقة الإدارة العامة")).toBeVisible();
  await expect(manager.getByRole("button", { name: "موافقة" })).toHaveCount(0);
  await shot(manager, "agreement-pending", true);

  const company = await browser.newContext({ storageState: ADMIN.session });
  const admin = await company.newPage();
  await admin.goto("/agreements");
  await expect(admin.locator("tbody tr").first()).toBeVisible();
  await shot(admin, "agreements");
  await admin.goto(manager.url());
  await admin.getByRole("button", { name: "موافقة" }).click();
  await shot(admin, "agreement-approve");
  await admin.getByRole("dialog").getByRole("button", { name: "أوافق" }).click();
  await expect(admin.getByRole("button", { name: "إنهاء" })).toBeVisible();
  await branch.close();
  await company.close();
});
