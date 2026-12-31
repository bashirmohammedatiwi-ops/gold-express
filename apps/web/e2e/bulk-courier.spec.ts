import { expect, type Page, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session, viewport: { width: 360, height: 780 } });
const first = "aaea5d45-7064-47f2-8140-4511ec367304";
const second = "aaea5d45-7064-47f2-8140-4511ec367305";
const couriers = [first, second].map((courierId, i) => ({
  courierId,
  courierName: i ? "سالم" : "علي",
  isActive: true,
  onLeave: false,
  held: 0,
  mustReturn: 0,
  planned: 0,
  load: 20,
}));
async function choose(page: Page, label = "حدد") {
  await page.goto("/shipments");
  await page.getByRole("button", { name: label, exact: true }).click();
  await page
    .getByRole("checkbox", { name: /^تحديد [0-9]/ })
    .first()
    .check();
}
function result({ items, courierId }: { items: { number: string }[]; courierId: string }) {
  return {
    items: items.map(({ number }) => ({ number, outcome: "changes", code: null, message: null })),
    courier: {
      courierId,
      courierName: courierId === first ? "علي" : "سالم",
      before: 0,
      after: 1,
      load: 20,
    },
  };
}
test("لا يعتمد معاينة المندوب السابق ويستعيد الطلب ذاته بعد انقطاع الجواب", async ({ page }) => {
  let fail = true;
  const sent: unknown[] = [];
  await page.route("**/api/couriers?*", (r) => r.fulfill({ json: couriers }));
  await page.route("**/api/shipments/bulk/preview", (r) => {
    const body = r.request().postDataJSON();
    if (body.courierId === second && fail)
      return r.fulfill({ status: 503, json: { code: "retry", message: "تعذر فحص المندوب" } });
    return r.fulfill({ json: result(body) });
  });
  await page.route("**/api/shipments/bulk", (r) => {
    const body = r.request().postDataJSON();
    sent.push(body);
    if (sent.length === 1)
      return r.fulfill({ status: 503, json: { code: "retry", message: "انقطع الجواب" } });
    return r.fulfill({ json: result(body) });
  });
  await choose(page);
  await page.getByRole("button", { name: "أسندها إلى مندوب" }).click();
  const dialog = page.getByRole("dialog");
  const select = dialog.getByLabel("المندوب");
  const submit = dialog.getByRole("button", { name: /^نفّذ على/ });
  await select.selectOption(first);
  await expect(dialog.getByText(/تدخل قائمة علي/)).toBeVisible();
  await select.selectOption(second);
  await expect(dialog.getByText("تعذر فحص المندوب")).toBeVisible();
  await expect(submit).toHaveCount(0);
  await expect(dialog.getByText(/تدخل قائمة علي/)).toHaveCount(0);
  fail = false;
  await dialog.getByRole("button", { name: "إعادة المعاينة" }).click();
  await expect(dialog.getByText(/تدخل قائمة سالم/)).toBeVisible();
  await expect(dialog.getByText(/يعيد النظام فحص الشحنات الجاهزة/)).toBeVisible();
  await expect(submit).toBeEnabled();
  await submit.evaluate((button: HTMLButtonElement) => {
    button.form?.requestSubmit();
    button.form?.requestSubmit();
  });
  const retry = dialog.getByRole("button", { name: "إعادة إرسال نفس الطلب" });
  await expect(retry).toBeEnabled();
  await expect(select).toBeDisabled();
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ courierId: second });
  if (process.env.PREVIEW56) await page.screenshot({ path: `${process.env.PREVIEW56}/bulk56.png` });
  await retry.click();
  await expect(dialog.getByRole("region", { name: "حصيلة التنفيذ" })).toBeVisible();
  expect(sent).toEqual([sent[0], sent[0]]);
});
test("يعرض فروع المنطقة فقط ويصفّر المندوب عند تبديل الفرع", async ({ page }) => {
  await page.route("**/api/auth/me", async (r) => {
    const response = await r.fetch();
    const me = await response.json();
    Object.assign(me.user, {
      scope: "region",
      regionId: 3,
      branchId: null,
      permissions: ["dashboard.use", "shipments.read", "branches.read", "couriers.supervise"],
    });
    await r.fulfill({ response, json: me });
  });
  await page.route("**/api/branches", (r) =>
    r.fulfill({
      json: [
        { id: 7, regionId: 3, name: "الأول", isActive: true },
        { id: 8, regionId: 3, name: "الثاني", isActive: true },
        { id: 9, regionId: 4, name: "خارج المنطقة", isActive: true },
      ],
    }),
  );
  await page.route("**/api/couriers?*", (r) => r.fulfill({ json: couriers }));
  await page.route("**/api/shipments/bulk/preview", (r) =>
    r.fulfill({ json: result(r.request().postDataJSON()) }),
  );
  await choose(page);
  await page.getByRole("button", { name: "أسندها إلى مندوب" }).click();
  const dialog = page.getByRole("dialog");
  const branch = dialog.getByLabel("الفرع");
  await branch.selectOption("7");
  await expect(branch.locator("option[value='9']")).toHaveCount(0);
  const courier = dialog.getByLabel("المندوب");
  await courier.selectOption(first);
  await expect(dialog.getByText(/تدخل قائمة علي/)).toBeVisible();
  await branch.selectOption("8");
  await expect(courier).toHaveValue("");
  await expect(dialog.getByRole("button", { name: /^نفّذ على/ })).toHaveCount(0);
});
