/** إغلاق فرع: ما يمنعه يُقرأ ويُفتح، والفارغ يُغلق ثم يعود */
import { expect, test } from "@playwright/test";
import { ADMIN, shot, shotAll } from "./helpers.ts";

test.use({ storageState: ADMIN.session });

/** فرع النجف في بيانات العرض، فيه عمل كل يوم */
const BUSY = 7;

test("فرع يعمل لا يُغلق، وكل سبب يفتح ما عدّه", async ({ page }) => {
  await page.goto(`/branches/${BUSY}/edit`);
  await page.getByRole("link", { name: "إغلاق الفرع" }).click();
  await expect(page.getByText("مما يلي يمنع إغلاقه")).toBeVisible();
  await expect(page.getByRole("button", { name: "أغلق الفرع" })).toHaveCount(0);
  await shotAll(page, "branch-close");

  // رقم الشحنات هو نفسه رقم قائمتها
  const shipments = page.getByRole("link", { name: /شحنات مفتوحة منه أو إليه/ });
  const count = (await shipments.locator("b").textContent()) ?? "";
  await shipments.click();
  await page.waitForURL(/\/shipments\?branchId=7&open=true/);
  await expect(page.getByText(new RegExp(`(^|\\s)${count}(\\s|$)`)).first()).toBeVisible();
  await page.goBack();

  await page.getByRole("link", { name: /تجار لهم مال عندنا/ }).click();
  await expect(page.getByRole("heading", { name: "تجار لهم مال عندنا" })).toBeInViewport();
  await shotAll(page, "branch-close-merchants");
  const merchants = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "تجار لهم مال عندنا" }) });
  await merchants.getByRole("link").first().click();
  await page.waitForURL(/\/merchants\/\d+\/money/);
});

test("فرع بلا عمل يُغلق بسبب، ويُفتح من الشاشة نفسها", async ({ page, baseURL }) => {
  const headers = { origin: baseURL ?? "" };
  const code = `Z${Date.now().toString(36).slice(-3)}`.toUpperCase();
  const made = await page.request.post("/api/branches", {
    headers,
    data: {
      ...{ code, name: `فرع تجربة ${code}`, governorate: "baghdad", regionId: null },
      ...{ phone: "", address: "", stage: "working" },
    },
  });
  expect(made.status(), await made.text()).toBe(201);
  const { id } = await made.json();
  await page.goto(`/branches/${id}/close`);
  await expect(page.getByText("لا شيء فيه يمنع إغلاقه")).toBeVisible();
  await shotAll(page, "branch-close-ready");
  await page.getByRole("button", { name: "أغلق الفرع" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("لماذا يُغلق؟").fill("انتقل عمله إلى فرع الكرخ");
  await shot(page, "branch-close-dialog");
  await dialog.getByRole("button", { name: "أغلق الفرع" }).click();
  await expect(page.getByText("مغلق", { exact: true })).toBeVisible();
  await shotAll(page, "branch-closed");
  await page.getByRole("button", { name: "أعد فتح الفرع" }).click();
  await expect(page.getByText("لا شيء فيه يمنع إغلاقه")).toBeVisible();

  // السجل يقول من أغلقه ولماذا
  await page.goto("/settings/audit");
  await expect(page.getByText("أغلق فرعاً").first()).toBeVisible();
  await expect(page.getByText("انتقل عمله إلى فرع الكرخ").first()).toBeVisible();
});
