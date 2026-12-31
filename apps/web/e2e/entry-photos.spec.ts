import { expect, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });

for (const width of [1440, 360]) {
  test(`يطلب اعتماد الفرع المنقول إليه المتجر قبل حفظ الوصل بعرض ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 360 ? 810 : 960 });
    let branchId = 7;
    const submissions: Record<string, unknown>[] = [];
    const rules: number[] = [];
    await page.route("**/api/auth/me", async (route) => {
      const response = await route.fetch();
      const me = await response.json();
      me.user.scope = "company";
      me.user.branchId = null;
      await route.fulfill({ response, json: me });
    });
    await page.route("**/api/merchants/32", async (route) => {
      const response = await route.fetch();
      const merchant = await response.json();
      merchant.stores = [
        {
          id: 803,
          name: "متجر النخيل",
          branchId,
          branchName: branchId === 7 ? "النجف" : "البصرة",
          isActive: true,
          address: null,
        },
      ];
      await route.fulfill({ response, json: merchant });
    });
    await page.route("**/api/shipments/asked?*", (r) => {
      rules.push(branchId);
      return r.fulfill({ json: { photo: "off" } });
    });
    await page.route("**/api/couriers?*", (r) => r.fulfill({ json: [] }));
    await page.route("**/api/shipments/entries?*", (r) =>
      r.fulfill({ json: { count: 0, last: null } }),
    );
    await page.route("**/api/shipments/entries", async (route) => {
      submissions.push(route.request().postDataJSON());
      branchId = 9;
      if (submissions.length === 1)
        return route.fulfill({
          status: 409,
          json: {
            code: "origin_changed",
            message: "تغيّر فرع المنشأ. راجع الفرع الجديد قبل حفظ الوصل.",
          },
        });
      return route.fulfill({
        status: 422,
        json: {
          code: "validation",
          message: "مراجعة العنوان",
          fields: { address: "أكمل العنوان" },
        },
      });
    });
    await page.goto("/shipments/entry?merchantId=32&governorate=najaf&isHere=true");
    const ref = page.getByLabel("رقم الوصل", { exact: true });
    const save = page.getByRole("button", { name: "احفظ وابدأ التالي" });
    const here = page.getByLabel("الطرود أمامي، وتدخل المخزن مع حفظها");
    await expect(ref).toBeFocused();
    await expect(here).toBeChecked();
    await ref.fill("NX-61");
    await page.getByLabel("هاتف الزبون", { exact: true }).fill("07701234567");
    await page.getByLabel("العنوان وأقرب نقطة دالة").fill("قرب المدرسة");
    const amount = page.getByLabel("المبلغ من الزبون، مع الأجرة (د.ع)");
    await amount.fill("45000");
    await save.click();
    const review = page.getByRole("button", { name: "اعتمد المنشأ الجديد" });
    await expect(review).toBeEnabled();
    await expect(save).toBeDisabled();
    await expect(here).not.toBeChecked();
    await expect(ref).toHaveValue("NX-61");
    await expect(amount).toHaveValue("45000");
    expect(submissions).toHaveLength(1);
    expect(submissions[0]).toMatchObject({ expectedOriginBranchId: 7, storeId: 803, isHere: true });
    expect(rules).toContain(9);
    // قوائم المنشأ الجديد قد تصل بعد التمرير فتزيح الزر
    await expect(async () => {
      await review.evaluate((el) => el.scrollIntoView({ block: "center" }));
      await expect(review).toBeInViewport({ ratio: 1, timeout: 500 });
    }).toPass({ timeout: 10_000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    if (process.env.PREVIEW61)
      await page.screenshot({ path: `${process.env.PREVIEW61}/entry${width}.png` });
    await review.click();
    await expect(save).toBeEnabled();
    expect(submissions).toHaveLength(1);
    await save.click();
    await expect.poll(() => submissions.length).toBe(2);
    expect(submissions[1]).toMatchObject({
      expectedOriginBranchId: 9,
      storeId: 803,
      isHere: false,
      courierId: null,
      accepted: [],
      reference: "NX-61",
      codAmount: 45000,
    });
  });
}

test("بعد إعادة التحقق تبقى الصور مرئية وتُمسح بيانات البطاقة عند تغيير الهاتف", async ({
  page,
}) => {
  let moved = false;
  await page.route(/\/api\/merchants\/\d+$/, async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), allowOpen: true } });
  });
  await page.route("**/api/shipments/asked?*", (r) =>
    r.fulfill({ json: { photo: moved ? "off" : "optional", value: "optional" } }),
  );
  await page.route("**/api/shipments/photos?*", (r) => r.fulfill({ json: { id: 131 } }));
  await page.route("**/api/shipments/entries", (route) => {
    moved = true;
    return route.fulfill({
      status: 422,
      json: { code: "validation", message: "راجع المتجر", fields: { storeId: "راجع المتجر" } },
    });
  });
  await page.goto("/shipments/entry");
  await page.getByLabel("التاجر", { exact: true }).fill("أزياء ليان");
  await page.getByRole("button", { name: "أزياء ليان النجف" }).click();
  const phone = page.getByLabel("هاتف الزبون", { exact: true });
  const name = page.getByLabel("اسم الزبون (اختياري)");
  await phone.fill("0770 555 0121");
  await page.getByRole("button", { name: "استعمل بياناته" }).click();
  await page.getByRole("radio").first().check();
  await expect(name).toHaveValue("مريم حسن");
  const amount = page.getByLabel("المبلغ من الزبون، مع الأجرة (د.ع)");
  await amount.fill("30000");
  const opening = page.getByLabel("فتح الطرد قبل الدفع");
  await expect(opening).toHaveValue("true");
  await opening.selectOption("false");
  await page.getByLabel("صورة البضاعة", { exact: true }).setInputFiles({
    name: "test.png",
    mimeType: "image/png",
    buffer: await amount.screenshot(),
  });
  const remove = page.getByRole("button", { name: "احذف الصورة 1" });
  await expect(remove).toBeVisible();
  await page.getByRole("button", { name: "احفظ وابدأ التالي" }).click();
  await expect(page.getByRole("button", { name: "اعتمد المنشأ الجديد" })).toBeEnabled();
  await expect(page.getByText(/ستُرفق الصور السابقة/)).toBeVisible();
  await expect(opening).toHaveValue("false");
  await remove.click();
  await expect(remove).toHaveCount(0);
  await expect(name).toHaveValue("مريم حسن");
  await phone.fill("0770 555 0122");
  await expect(name).toHaveValue("");
  await expect(page.getByLabel("العنوان وأقرب نقطة دالة")).toHaveValue("");
  await expect(amount).toHaveValue("30000");
});
