import { expect, type Page, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session, viewport: { width: 360, height: 780 } });
const courierId = "aaea5d45-7064-47f2-8140-4511ec367304";
const day = "2031-01-01";
const url = `/dispatch/scan?courierId=${courierId}&day=${day}`;
const rows = [{ courierId, courierName: "مندوب الاختبار", assigned: 1, load: 20 }];
async function scan(page: Page, n: string) {
  await page.getByLabel("الماسح").fill(n);
  await page.keyboard.press("Enter");
}
const changed = { status: 409, json: { code: "work_changed", message: "تغيّر العمل" } };
const number = "123456789012";
const available = "**/api/dispatch/available?*";
const pick = "**/api/dispatch/pick";
const accepted = { number, name: "اسم تجريبي", answer: "picked", message: null };
test.beforeEach(async ({ page }) => {
  await page.route(available, (r) => r.fulfill({ json: rows }));
});
test("توقف المسحات المنتظرة عند تغير الجلسة", async ({ page }) => {
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const sent: string[] = [];
  await page.route(pick, async (r) => {
    sent.push(r.request().postDataJSON().expectedUserId);
    await gate;
    return r.fulfill(changed);
  });
  await page.goto(url);
  try {
    await scan(page, "100");
    await scan(page, "200");
    await expect(page.getByText(/جارٍ التحقق من 2/)).toBeVisible();
  } finally {
    release();
  }
  await expect(page.getByText(/تغيّرت جلسة العمل/)).toBeVisible();
  await expect(page.getByLabel("الماسح")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /أسندها/ })).toHaveCount(0);
  expect(sent).toEqual([expect.any(String)]);
});
for (const stage of ["preview", "commit"]) {
  test(`تبدّل الموظف يمنع الإسناد ويخفي الأسماء في ${stage}`, async ({ page }) => {
    const ids: string[] = [];
    const result = {
      items: [{ number, outcome: "changes", code: null, message: null }],
      courier: { courierId, courierName: "مندوب الاختبار", before: 1, after: 2, load: 20 },
    };
    await page.route(pick, (r) => {
      ids.push(r.request().postDataJSON().expectedUserId);
      return r.fulfill({ json: accepted });
    });
    await page.route("**/api/shipments/bulk/preview", (r) => {
      ids.push(r.request().postDataJSON().expectedUserId);
      return r.fulfill(stage === "preview" ? changed : { json: result });
    });
    await page.route("**/api/shipments/bulk", (r) => {
      ids.push(r.request().postDataJSON().expectedUserId);
      return r.fulfill(changed);
    });
    await page.goto(url);
    await scan(page, number);
    await page.getByRole("button", { name: /أسندها إليه/ }).click();
    if (stage === "commit") await page.getByRole("button", { name: /نفّذ على/ }).click();
    await expect(page.getByText(/تغيّرت جلسة العمل/)).toBeVisible();
    await expect(page.getByText(/مندوب الاختبار/)).toHaveCount(0);
    expect(ids).toHaveLength(stage === "preview" ? 2 : 3);
    expect(ids[0]).toBeTruthy();
    expect(new Set(ids).size).toBe(1);
  });
}
test("تكرار الملصق أثناء التحقق يطلب مرة، وتبقى إعادة الفحص بعد الرد ممكنة", async ({ page }) => {
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const sent: string[] = [];
  await page.route(pick, async (r) => {
    sent.push(r.request().postDataJSON().code);
    await gate;
    if (sent.length === 1) return r.abort();
    if (sent.length === 3)
      return r.fulfill({ json: { ...accepted, answer: "refused", message: "انتقلت الشحنة" } });
    return r.fulfill({ json: accepted });
  });
  await page.goto(url);
  const approve = page.getByRole("button", { name: /أسندها إليه/ });
  const refused = page.getByRole("button", { name: /^المرفوض/ });
  try {
    await scan(page, `=${number}`);
    await scan(page, "=١٢٣٤٥٦٧٨٩٠١٢");
  } finally {
    release();
  }
  await expect(refused).toBeEnabled();
  expect(sent).toEqual([`=${number}`]);
  await scan(page, `=${number}`);
  await expect(approve).toBeEnabled();
  await expect(refused).toHaveCount(0);
  await scan(page, `=${number}`);
  await expect(refused).toBeEnabled();
  await expect(approve).toHaveText(/0$/);
  await scan(page, number);
  await expect(approve).toBeEnabled();
  await expect(refused).toHaveCount(0);
  expect(sent).toHaveLength(4);
});
test("لا يزيل انقطاع الرد شحنة قُبلت سابقاً ولا يكرّرها في المرفوض", async ({ page }) => {
  let calls = 0;
  await page.route(pick, (r) => {
    calls++;
    if (calls === 1) return r.fulfill({ json: accepted });
    if (calls === 4)
      return r.fulfill({
        json: { number: null, answer: "refused", name: null, message: "لم تعد متاحة" },
      });
    return r.abort();
  });
  await page.goto(url);
  const approve = page.getByRole("button", { name: /أسندها إليه/ });
  await scan(page, number);
  await expect(approve).toBeEnabled();
  for (const input of [number, `=${number}`]) {
    await scan(page, input);
    await expect(page.getByRole("status")).toContainText("بقيت الشحنة في القائمة");
    await expect(approve).toBeEnabled();
    await expect(page.getByRole("button", { name: /^المرفوض/ })).toHaveCount(0);
  }
  await scan(page, number);
  await expect(page.getByRole("status")).toContainText("لم تعد متاحة");
  await expect(approve).toHaveText(/0$/);
  await page.reload();
  await expect(page.getByRole("button", { name: /^المرفوض/ })).toBeEnabled();
  await expect(approve).toBeDisabled();
});
