import { expect, type Page, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
const url = "/shipments/files/650";
const detail = "**/api/shipment-uploads/650";
const original = "a".repeat(64);
const lineVersion = "b".repeat(64);
const updated = "c".repeat(64);
const conflict = { status: 409, json: { code: "review_changed", message: "تغيّرت النسخة" } };

async function setup(page: Page) {
  const file = {
    id: 650,
    merchantId: 32,
    merchantName: "دار النخيل",
    name: "دفعات.xlsx",
    rows: 1,
    ready: 0,
    created: 0,
    refused: 1,
    doubtful: 0,
    reviewVersion: original,
    issues: [],
    missing: [],
    headers: ["الهاتف", "العنوان", "المبلغ", "السعر البديل"],
    inThousands: false,
    columns: [
      { field: "phone", column: 0 },
      { field: "address", column: 1 },
      { field: "amount", column: 2 },
    ],
  };
  const line = {
    line: 2,
    number: null,
    state: "refused",
    text: "المبلغ فارغ",
    lineVersion,
    values: { province: "النجف", address: "السوق", name: "علي", amount: "" },
    fixed: [],
    isAreaKnown: false,
  };
  await page.route(detail, (r) => r.fulfill({ json: file }));
  await page.route(`${detail}/lines?*`, (r) =>
    r.fulfill({ json: { items: [line], nextCursor: null } }),
  );
  return { line, file };
}
for (const width of [1440, 360]) {
  test(`تحتفظ المسودّة بتعديل المبلغ عند التعارض ولا تعيد الإرسال بعرض ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: width === 360 ? 830 : 960 });
    const { line, file } = await setup(page);
    const requests: Record<string, unknown>[] = [];
    await page.route(`${detail}/lines/2`, (r) => {
      requests.push(r.request().postDataJSON());
      line.lineVersion = updated;
      line.values.amount = "25000";
      file.reviewVersion = updated;
      return r.fulfill(conflict);
    });
    await page.goto(url);
    const edit = page.getByRole("button", { name: "صحّح السطر 2" });
    await edit.click();
    const form = page.getByRole("form", { name: "تصحيح السطر 2" });
    const amount = form.getByLabel("المبلغ", { exact: true });
    await amount.fill("30000");
    const save = form.getByRole("button", { name: "احفظ السطر" });
    await save.click();
    await expect(form.getByText("المبلغ: 30000")).toBeVisible();
    await expect(amount).toHaveValue("30000");
    await expect(save).toBeDisabled();
    await form.evaluate((f: HTMLFormElement) => f.requestSubmit());
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({
      expectedLineVersion: lineVersion,
      expectedUserId: expect.any(String),
    });
    expect(requests[0]?.values).toEqual({ amount: "30000" });
    const reload = form.getByRole("button", { name: /اترك المسودّة/ });
    await reload.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await expect(reload).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    if (process.env.PREVIEW65)
      await page.screenshot({
        path: `${process.env.PREVIEW65}/${width === 360 ? "phone" : "desktop"}65.png`,
      });
    await page.route(detail, (r) => r.abort(), { times: 1 });
    await reload.click();
    await expect(form.getByText(/بقيت مسوّدتك هنا/)).toBeVisible();
    await expect(amount).toHaveValue("30000");
    await reload.click();
    await expect(page.locator("tbody")).toContainText("25000");
    await edit.click();
    await expect(amount).toHaveValue("25000");
    expect(requests).toHaveLength(1);
  });
}

test("تثبيت نسخة الأعمدة يمنع إعادة ربطها فوق تعديلات موظف آخر", async ({ page }) => {
  const { file } = await setup(page);
  const requests: Record<string, unknown>[] = [];
  await page.route(`${detail}/columns`, (r) => {
    requests.push(r.request().postDataJSON());
    file.reviewVersion = updated;
    return r.fulfill(conflict);
  });
  await page.goto(url);
  await page.getByRole("button", { name: "أعمدة الملف", exact: true }).click();
  const form = page.getByRole("form", { name: "اختيار أعمدة الملف" });
  const amount = form.getByLabel("المبلغ", { exact: true });
  await amount.selectOption("3");
  const save = form.getByRole("button", { name: "اقرأ الملف بهذه الأعمدة" });
  await save.click();
  await expect(form.getByText("المبلغ: السعر البديل")).toBeVisible();
  await expect(save).toBeDisabled();
  await expect(amount).toHaveValue("3");
  await form.evaluate((f: HTMLFormElement) => f.requestSubmit());
  await form.getByRole("button", { name: /اترك المسودّة/ }).click();
  await expect(form).toHaveCount(0);
  expect(requests).toHaveLength(1);
  expect(requests[0]).toMatchObject({
    expectedReviewVersion: original,
    expectedUserId: expect.any(String),
    columns: expect.arrayContaining([{ field: "amount", column: 3 }]),
  });
});
test("عند إنشاء الشحنة من زميل تبقى المسودة مفتوحة ولا يتكرر الحفظ", async ({ page }) => {
  await setup(page);
  let writes = 0;
  await page.route(`${detail}/lines/2`, (r) => {
    writes++;
    return r.fulfill({ status: 409, json: { code: "already_created", message: "أُنشئت شحنته" } });
  });
  await page.goto(url);
  await page.getByRole("button", { name: "صحّح السطر 2" }).click();
  const form = page.getByRole("form", { name: "تصحيح السطر 2" });
  await form.getByLabel("المبلغ", { exact: true }).fill("42000");
  const save = form.getByRole("button", { name: "احفظ السطر" });
  await save.click();
  await expect(form.getByText("المبلغ: 42000")).toBeVisible();
  await expect(save).toBeDisabled();
  expect(writes).toBe(1);
});
