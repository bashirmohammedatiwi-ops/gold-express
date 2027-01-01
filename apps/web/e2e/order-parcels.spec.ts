import type { Shipment } from "@dahab/shared";
import { expect, test } from "@playwright/test";
import { fitsPhone, keepFile, MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });

const REST = "أضف طرداً آخر للزبون نفسه";

test("شحنة في ثلاثة طرود: تُكتب مرة، ولكل طرد رقمه وملصقه، والأجرة واحدة", async ({
  page,
  browser,
}) => {
  await page.goto("/shipments/new");
  await page.getByLabel("التاجر", { exact: true }).fill("عطور الشرق");
  await page.getByRole("button", { name: "عطور الشرق النجف" }).click();
  await page.getByLabel("هاتف الزبون").fill("0770 555 4321");
  await page.getByLabel("اسم الزبون").fill("سرى نبيل");
  await page.getByLabel("المحافظة").selectOption("najaf");
  await page.getByLabel("المنطقة").selectOption({ label: "حي السلام" });
  await page.getByLabel("العنوان وأقرب نقطة دالة").fill("قرب المدرسة");
  await page.getByLabel("المبلغ من الزبون، مع الأجرة (د.ع)").fill("20000");
  // يضيف ثلاثة ثم يحذف الأوسط، فلا يختلط ما كُتب
  const more = page.getByRole("button", { name: REST });
  const amount = page.getByLabel("مبلغ هذا الطرد (د.ع)");
  for (const [i, value] of ["60000", "1000", "15000"].entries()) {
    await more.click();
    await amount.nth(i).fill(value);
  }
  await page.getByRole("button", { name: "احذف الطرد 3" }).click();
  await expect(amount).toHaveCount(2);
  await expect(amount.nth(1)).toHaveValue("15000");
  await page.getByLabel("وصف البضاعة (اختياري)").nth(1).fill("عباءة");
  await fitsPhone(page, "parcels-new");
  await page.getByRole("button", { name: "حفظ وفتح الشحنة" }).click();
  await page.waitForURL(/\/shipments\/\d{10}$/);

  await expect(page.getByText("طرد 1 من 3 من طلب واحد، والأجرة واحدة")).toBeVisible();
  await fitsPhone(page, "parcels-shipment");
  const labels = page.getByRole("link", { name: "ملصقاتها كلها" });
  const sizes = page.getByRole("combobox", { name: "ورق الملصقات" });
  await expect(sizes).toHaveCount(2);
  await sizes.first().selectOption("square");
  await expect(sizes.last()).toHaveValue("square");
  await expect(labels).toHaveAttribute("href", /&paper=square$/);
  await sizes.last().selectOption("label");
  await expect(sizes.first()).toHaveValue("label");
  await expect(labels).toHaveAttribute("href", /&paper=label$/);
  const href = (await labels.getAttribute("href")) ?? "";
  expect(href.split(",")).toHaveLength(3);
  const pdf = await page.request.get(href);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  keepFile("parcels-labels.pdf", await pdf.body());

  // من طرد إلى أخيه، والأجرة على أكبرها
  await page.getByRole("listitem").filter({ hasText: "الطرد 2" }).getByRole("link").click();
  await expect(page.getByText("طرد 2 من 3 من طلب واحد")).toBeVisible();
  const number = page.url().slice(-10);
  const shipment: Shipment = await (await page.request.get(`/api/shipments/${number}`)).json();
  expect(shipment).toMatchObject({ codAmount: 60_000, fee: 5_000, description: "عباءة" });

  // نسي طرداً: يزيد على الطلب وهو محفوظ، والملصقات تُطبع من جديد
  await page.getByRole("button", { name: "أضف طرداً" }).click();
  const adding = page.getByRole("dialog", { name: "الطرد 4 من الطلب نفسه" });
  await adding.getByLabel("مبلغ هذا الطرد (د.ع)").fill("5000");
  await adding.getByLabel("وصف البضاعة (اختياري)").fill("حقيبة");
  await fitsPhone(page, "parcels-add");
  await adding.getByRole("button", { name: "أضف الطرد 4" }).click();
  const done = page.getByRole("dialog", { name: "أُضيف الطرد 4" });
  await expect(done.getByRole("link", { name: "اطبع الملصقات" })).toBeVisible();
  // فتح الملف لا يعني أنه طُبع: يقوله بزر، ثم لا يُسأل إذا طبعها ثانية
  await done.getByRole("combobox", { name: "ورق الملصقات" }).selectOption("a4");
  await done.getByRole("link", { name: "اطبع الملصقات" }).click();
  const printed = done.getByRole("button", { name: "طُبعت كلها (4)" });
  await expect(printed).toBeVisible();
  await fitsPhone(page, "parcels-added");
  await printed.click();
  await expect(printed).toBeHidden();
  await done.getByRole("button", { name: "أغلق" }).click();
  await expect(page.getByText("طرد 2 من 4 من طلب واحد")).toBeVisible();
  await expect(page.getByText("مطبوع", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "ملصقاتها كلها" }).click();
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("button", { name: /طُبعت/ })).toHaveCount(0);
  await fitsPhone(page, "parcels-printed");

  // القائمة تقول أي طرد هي
  await page.goto("/shipments");
  await expect(page.getByRole("row", { name: number })).toContainText("طرد 2 من 4");

  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const phone = await context.newPage();
  await phone.goto(`/t/${shipment.trackingToken}`);
  await expect(phone.getByRole("heading", { name: "هذا طرد 2 من 4 من طلبك" })).toBeVisible();
  await fitsPhone(phone, "parcels-track");
  await phone.getByRole("link", { name: /^الطرد 3/ }).click();
  await expect(phone.getByRole("heading", { name: "هذا طرد 3 من 4 من طلبك" })).toBeVisible();
  await context.close();
});

test("وصل بطردين في الإدخال المتتابع: يُحفظان معاً، والتراجع يعيدهما إلى حقولهما", async ({
  page,
}) => {
  const mark = String(Date.now()).slice(-7);
  await page.goto("/shipments/entry");
  await page.getByLabel("التاجر", { exact: true }).fill("عطور الشرق");
  await page.getByRole("button", { name: "عطور الشرق النجف" }).click();
  const receipt = page.getByLabel("رقم الوصل", { exact: true });
  await receipt.fill(`${mark}-ط`);
  await page.getByLabel("هاتف الزبون", { exact: true }).fill(`0773${mark}`);
  await page.getByLabel("المحافظة", { exact: true }).selectOption("najaf");
  await page.getByLabel("المنطقة", { exact: true }).selectOption({ label: "حي السلام" });
  await page.getByLabel("العنوان وأقرب نقطة دالة").fill("قرب المدرسة");
  await page.getByLabel("المبلغ من الزبون، مع الأجرة (د.ع)").fill("30000");
  await page.getByRole("button", { name: REST }).click();
  const second = page.getByLabel("مبلغ هذا الطرد (د.ع)");
  // Enter في حقول أول طرد يصل إلى مبلغ الثاني قبل أن يحفظ
  await page.getByLabel("المبلغ من الزبون، مع الأجرة (د.ع)").press("Enter");
  await expect(second).toBeFocused();
  await second.fill("12000");
  await fitsPhone(page, "parcels-entry");
  await second.press("Enter");

  await expect(page.getByText("وعدد طرودها 2")).toBeVisible();
  await expect(second).toHaveCount(0);
  await expect(receipt).toHaveValue("");
  await fitsPhone(page, "parcels-entry-saved");
  await page.getByRole("button", { name: "تراجع عنها" }).click();
  await expect(receipt).toHaveValue(`${mark}-ط`);
  await expect(second).toHaveValue("12000");
});
