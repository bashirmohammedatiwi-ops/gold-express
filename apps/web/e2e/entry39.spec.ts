import { expect, type Page, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });

const entries = "**/api/shipments/entries";
const retry = (page: Page) => page.getByRole("button", { name: "تحقّق من حفظ الوصل" });

async function write(page: Page) {
  const mark = String(Date.now()).slice(-7);
  await page.goto("/shipments/entry?merchantId=32&governorate=najaf");
  const count = page.locator("header").getByRole("link", { name: /^[\d,]+$/ });
  const before = Number((await count.innerText()).replaceAll(",", ""));
  const receipt = page.locator('input[name="reference"]');
  await expect(receipt).toBeFocused();
  const reference = `${mark}-39`;
  await receipt.fill(reference);
  await page.getByLabel("هاتف الزبون", { exact: true }).fill(`0774${mark}`);
  await page.getByLabel("المنطقة", { exact: true }).selectOption({ label: "حي السلام" });
  await page.getByLabel("العنوان وأقرب نقطة دالة").fill("قرب الجامع");
  const amount = page.getByLabel("المبلغ من الزبون، مع الأجرة (د.ع)");
  await amount.fill("30000");
  await amount.press("Enter");
  return { receipt, reference, count, before };
}

test("ضياع الرد بعد حفظ الوصل يجمّد بياناته ويسترجع الشحنة نفسها مرة واحدة", async ({ page }) => {
  const bodies: (string | null)[] = [];
  const numbers: string[] = [];
  await page.route(entries, async (route) => {
    const request = route.request();
    if (request.method() !== "POST") return route.continue();
    expect(request.postDataJSON()).toMatchObject({
      requestId: expect.any(String),
      expectedUserId: expect.any(String),
    });
    bodies.push(request.postData());
    const response = await route.fetch();
    expect(response.ok()).toBe(true);
    numbers.push((await response.json()).number);
    if (bodies.length === 1) return route.abort("connectionreset");
    await route.fulfill({ response });
  });
  const { receipt, reference, count, before } = await write(page);
  await expect(retry(page)).toBeFocused();
  await expect(receipt).toBeDisabled();
  await expect(receipt).toHaveValue(reference);
  await expect(page.getByLabel("محافظة كل وصل")).toBeDisabled();
  expect(bodies).toHaveLength(1);
  if (process.env.PREVIEW39)
    await page.screenshot({ path: `${process.env.PREVIEW39}/entry39.png` });
  await retry(page).click();
  await expect(retry(page)).toBeHidden();
  await expect(count).toHaveText((before + 1).toLocaleString("en"));
  await expect(page.getByText(`وصل ${reference}`)).toBeVisible();
  await expect(receipt).toHaveValue("");
  await expect(receipt).toBeFocused();
  expect(bodies).toHaveLength(2);
  expect(bodies[1]).toEqual(bodies[0]);
  expect(numbers[0]).toBeTruthy();
  expect(numbers[1]).toBe(numbers[0]);
});

test("رفض الحقل يسمح بالتصحيح مباشرة", async ({ page }) => {
  await page.route(entries, (route) =>
    route.request().method() === "POST"
      ? route.fulfill({
          status: 400,
          json: {
            code: "validation",
            message: "راجع العنوان",
            fields: { address: "أكمل اسم الشارع" },
          },
        })
      : route.continue(),
  );
  const { receipt, reference } = await write(page);
  await expect(page.getByText("أكمل اسم الشارع")).toBeVisible();
  await expect(retry(page)).toBeHidden();
  await expect(receipt).toHaveValue(reference);
  await expect(page.getByLabel("العنوان وأقرب نقطة دالة")).toBeEditable();
});

test("تغيّر حساب الإدخال عند إعادة المحاولة يخفي بيانات الوصل ويوقف الإرسال", async ({ page }) => {
  let posts = 0;
  await page.route(entries, (route) => {
    if (route.request().method() !== "POST") return route.continue();
    if (++posts === 1) return route.abort();
    if (posts === 2)
      return route.fulfill({ status: 429, json: { code: "rate_limit", message: "انتظر" } });
    return route.fulfill({
      status: 409,
      json: { code: "work_changed", message: "تغيّر حساب الموظف" },
    });
  });
  const { receipt } = await write(page);
  await retry(page).click();
  await expect(page.getByText(/طلبات كثيرة/)).toBeVisible();
  await expect(receipt).toBeDisabled();
  await retry(page).click();
  await expect(page.getByText(/تغيّرت جلسة العمل/)).toBeVisible();
  await expect(receipt).toHaveCount(0);
  await expect(retry(page)).toBeHidden();
  expect(posts).toBe(3);
});
