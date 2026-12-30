import { expect, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });

test("تثبيت التاجر والمحافظة تباعاً أثناء بطء الرابط لا يسقط الاختيار ولا يحفظ قبل التحقق", async ({
  page,
}) => {
  const merchant = {
    id: 32,
    name: "متجر الوصل",
    branchId: 7,
    branchName: "النجف",
    isActive: true,
    stores: [],
    allowOpen: false,
  };
  let release = () => {};
  const hold = new Promise<void>((done) => {
    release = done;
  });
  const sent: unknown[] = [];
  const navigations: URL[] = [];
  await page.route(/\/shipments\/entry\?.*[?&]?_rsc=/, async (r) => {
    const url = new URL(r.request().url());
    navigations.push(url);
    await new Promise((done) => setTimeout(done, 300));
    await r.continue();
  });
  await page.route(/\/api\/merchants\?/, (r) =>
    r.fulfill({ json: { items: [merchant], nextCursor: null } }),
  );
  await page.route("**/api/merchants/32", async (r) => {
    await hold;
    await r.fulfill({ json: merchant });
  });
  await page.route("**/api/shipments/asked?*", (r) =>
    r.fulfill({ json: { photo: "off", value: "optional" } }),
  );
  await page.route("**/api/shipments/entries", (r) => {
    sent.push(r.request().postDataJSON());
    return r.fulfill({ status: 422, json: { code: "validation", message: "راجع بيانات الوصل" } });
  });
  await page.goto("/shipments/entry");
  const governorate = page.getByLabel("محافظة كل وصل");
  const amount = page.getByLabel("المبلغ من الزبون، مع الأجرة (د.ع)");
  const save = page.getByRole("button", { name: "احفظ وابدأ التالي" });
  const first = page.waitForRequest((req) => {
    const url = new URL(req.url());
    return (
      url.pathname === "/shipments/entry" &&
      url.searchParams.has("_rsc") &&
      url.searchParams.get("merchantId") === "32"
    );
  });
  try {
    await page.getByRole("button", { name: merchant.name, exact: true }).click();
    await first;
    await governorate.selectOption("najaf");
    await expect(page).toHaveURL(
      (url) =>
        url.searchParams.get("merchantId") === "32" &&
        url.searchParams.get("governorate") === "najaf",
    );
    expect(
      navigations.some(
        (url) =>
          url.searchParams.get("governorate") === "najaf" &&
          url.searchParams.get("merchantId") === "32",
      ),
    ).toBe(true);
    await expect(governorate).toHaveValue("najaf");
    await page.getByLabel("رقم الوصل", { exact: true }).fill("D92-1");
    await page.getByLabel("هاتف الزبون", { exact: true }).fill("07701234567");
    await page.getByLabel("المنطقة", { exact: true }).selectOption({ label: "حي السلام" });
    await page.getByLabel("العنوان وأقرب نقطة دالة").fill("قرب المدرسة");
    await amount.fill("45000");
    await amount.press("Enter");
    await expect(save).toBeDisabled();
    await expect(
      page.getByRole("alert").filter({ hasText: /لم يُحفظ الوصل.*جارٍ التحقق/ }),
    ).toBeVisible();
    expect(sent).toHaveLength(0);
  } finally {
    release();
  }
  await expect(save).toBeEnabled();
  await expect(page.getByText(/اكتمل التحقق.*Enter/)).toBeVisible();
  await expect(amount).toHaveValue("45000");
  await expect(amount).toBeFocused();
  expect(sent).toHaveLength(0);
  await amount.press("Enter");
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).toMatchObject({
    merchantId: 32,
    governorate: "najaf",
    reference: "D92-1",
    codAmount: 45000,
  });
});
