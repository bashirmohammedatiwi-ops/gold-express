import { expect, type Page, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
const url = "/shipments/files/640";
const endpoint = "**/api/shipment-uploads/640";
const original = "a".repeat(64);
const newer = "b".repeat(64);
const line = (n: number, reference: string) => ({
  line: n,
  name: n === 3 ? "حسن" : "زينب",
  phone: "07701234567",
  text: n === 3 ? "يشبه السطر 2" : "يشبه شحنة سابقة",
  values: [{ field: "reference", text: reference }],
});
async function setup(page: Page) {
  const file = {
    id: 640,
    merchantId: 32,
    name: "طلبات المتجر.xlsx",
    merchantName: "دار النخيل",
    rows: 4,
    ready: 2,
    readyAmount: 45000,
    created: 0,
    refused: 0,
    doubtful: 2,
    withoutArea: 0,
    issues: [],
    missing: [],
    columns: [],
    reviewVersion: original,
    doubtfulRows: [line(3, "NX-64"), line(5, "NX-65")],
  };
  await page.route(endpoint, (r) => r.fulfill({ json: file }));
  await page.route(`${endpoint}/lines?*`, (r) =>
    r.fulfill({ json: { items: [], nextCursor: null } }),
  );
  const open = page.getByRole("button", { name: "أنشئها مع المتشابهة" });
  const dialog = page.getByRole("dialog", { name: "تأكيد إنشاء المتشابهة" });
  const confirm = dialog.getByRole("button", { name: "أؤكد الإنشاء" });
  return { file, open, dialog, confirm };
}

for (const width of [1440, 360]) {
  test(`مراجعة الأسطر المتشابهة وإعادة الاعتماد بعد الرفض بنفس العدد ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: width === 360 ? 810 : 960 });
    const { file, open, dialog, confirm } = await setup(page);
    const posts: Record<string, unknown>[] = [];
    await page.route(`${endpoint}/create`, (r) => {
      posts.push(r.request().postDataJSON());
      if (posts.length === 1) {
        file.reviewVersion = newer;
        file.doubtfulRows[0] = line(3, "NX-66");
        return r.fulfill({
          status: 409,
          json: { code: "review_changed", message: "تغيّرت أسطر الملف." },
        });
      }
      if (posts.length === 2) return r.fulfill({ json: { created: 2, left: 2 } });
      Object.assign(file, { ready: 0, doubtful: 0, created: 4, readyAmount: 0, doubtfulRows: [] });
      return r.fulfill({ json: { created: 4, left: 0 } });
    });
    await page.goto(url);
    await open.click();
    const preview = dialog.getByRole("list", { name: "معاينة المتشابهة" });
    await expect(preview.getByRole("listitem")).toHaveCount(2);
    await expect(preview).toContainText("NX-64");
    await expect(preview).toContainText("يشبه السطر 2");
    await expect(preview).toContainText("0770•••4567");
    await expect(preview).not.toContainText("07701234567");
    await expect(confirm).toBeInViewport({ ratio: 1 });
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    if (process.env.PREVIEW64)
      await page.screenshot({
        path: `${process.env.PREVIEW64}/${width === 360 ? "phone" : "desktop"}64.png`,
      });
    await confirm.click();
    await expect(page.getByText(/أُلغيت الموافقة السابقة/)).toBeVisible();
    expect(posts).toHaveLength(1);
    await open.click();
    await expect(preview).toContainText("NX-66");
    await expect(preview).not.toContainText("NX-64");
    await confirm.click();
    await expect(page.getByText(/اكتمل الملف/)).toBeVisible();
    expect(posts).toHaveLength(3);
    expect(posts[0]).toMatchObject({ withDoubtful: true, expectedReviewVersion: original });
    expect(posts[1]).toMatchObject({ withDoubtful: true, expectedReviewVersion: newer });
    expect(posts[2]).toMatchObject({ withDoubtful: false });
    expect(posts[2]).not.toHaveProperty("expectedReviewVersion");
  });
}

test("تحديث المراجعة أثناء الحوار يسحب الموافقة حتى عندما تبقى الأعداد والمعاينة نفسها", async ({
  page,
}) => {
  await page.clock.install();
  const { file, open, dialog, confirm } = await setup(page);
  file.doubtfulRows = Array.from({ length: 100 }, (_, i) => line(i + 2, `NX-${i}`));
  file.doubtful = 101;
  file.rows = 103;
  let sent = 0;
  await page.route(`${endpoint}/create`, (r) => {
    sent++;
    return r.abort();
  });
  await page.goto(url);
  await open.click();
  await expect(dialog.getByText(/100 من 101/)).toBeVisible();
  await expect(dialog.getByText(/هذه معاينة جزئية/)).toBeVisible();
  await expect(confirm).toBeEnabled();
  file.reviewVersion = newer;
  await page.clock.fastForward(20000);
  await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
  await expect(dialog.getByText(/تغيّرت بيانات الملف/)).toBeVisible();
  await expect(confirm).toHaveCount(0);
  expect(sent).toBe(0);
});
