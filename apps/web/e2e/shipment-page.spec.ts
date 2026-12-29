import { expect, type Page, test } from "@playwright/test";
import { ADMIN, createShipment, MANAGER, shot } from "./helpers.ts";

const answers = (page: Page) => page.getByRole("region", { name: "أين هي ومالها" });
/** أول شحنة في القائمة بهذه الشروط */
async function openFirst(page: Page, query: string) {
  await page.goto(`/shipments?${query}`);
  await page.locator('tbody a[href^="/shipments/"]').first().click();
  await expect(answers(page)).toBeVisible();
}

test.describe("مدير الفرع", () => {
  test.use({ storageState: MANAGER.session });

  test("أين مال شحنة سُلّمت: ضغطة من القائمة، وثانية إلى إقفالها ثم شحناته", async ({ page }) => {
    await openFirst(page, "money=branch");
    await expect(answers(page)).toContainText("في صندوق الفرع");
    await shot(page, "shipment-money-branch", true);
    await answers(page)
      .getByRole("link", { name: /^استلام نقد المندوب/ })
      .click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("نقد ");
    await shot(page, "closing-page");
    await page.getByRole("link", { name: "شحناته" }).click();
    await expect(page).toHaveURL(/closingId=\d+/);
    await expect(page.locator("tbody tr").first()).toBeVisible();
    await shot(page, "shipments-of-closing");
  });

  test("«ماذا حدث؟» بلوحة المفاتيح: يُفتح، ويُختار، ويُغلق ويعود إلى مكانه", async ({ page }) => {
    await createShipment(page);
    const button = page.getByRole("button", { name: "ماذا حدث؟" });
    await button.focus();
    await page.keyboard.press("Enter");
    const list = page.getByRole("dialog", { name: "ماذا حدث؟" });
    await expect(list).toBeVisible();
    await shot(page, "what-happened");
    await page.keyboard.press("Escape");
    await expect(list).toBeHidden();
    await expect(button).toBeFocused();

    await page.keyboard.press("Enter");
    await list.getByRole("button", { name: "بلّغ عن مشكلة" }).focus();
    await page.keyboard.press("Enter");
    const report = page.getByRole("dialog");
    await expect(report.getByLabel("ما المشكلة؟")).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.closest('[role="dialog"]') !== null))
      .toBe(true);
    await page.keyboard.press("Escape");
    await expect(report).toBeHidden();
    await expect(button).toBeFocused();
  });

  test("ليلاً وعلى هاتف صغير: الأجوبة والزر في الشاشة الأولى بلا تمرير جانبي", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("theme", "dark"));
    await page.setViewportSize({ width: 360, height: 740 });
    await openFirst(page, "money=courier");
    await expect(answers(page)).toContainText("عند المندوب");
    await expect(answers(page)).toContainText("يعدّ نقد المندوب");
    await shot(page, "shipment-money-360-night", true);
    await page.getByRole("button", { name: "ماذا حدث؟" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await shot(page, "what-happened-360-night");
    const extra = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(extra).toBe(0);
  });
});

test.describe("المدير العام", () => {
  test.use({ storageState: ADMIN.session });

  test("الدفعة التي دُفعت فيها تُفتح من الشحنة على سطرها", async ({ page }) => {
    await openFirst(page, "money=paid");
    await expect(answers(page)).toContainText("دُفع للتاجر");
    await expect(answers(page)).toContainText("انتهى أمرها");
    await shot(page, "shipment-money-paid", true);
    const number = page.url().split("/").pop() ?? "";
    const link = answers(page).getByRole("link", { name: /^دفعة التاجر/ });
    const id = (await link.textContent())?.match(/\d+/)?.[0];
    await link.click();
    await expect(page).toHaveURL(new RegExp(`id=${id}`));
    await expect(page.locator("main")).toContainText(number);
    await shot(page, "payout-from-shipment");
  });

  test("شرط المال من نافذة الشروط، ومن الجملة", async ({ page }) => {
    await page.goto("/shipments");
    await page.getByRole("button", { name: "أضف شرطاً" }).click();
    const conditions = page.getByRole("dialog");
    await conditions.getByLabel("أين مالها").selectOption({ label: "عند المندوب" });
    await conditions.getByLabel("آخر حركتها").selectOption("آخر 7 أيام");
    await shot(page, "conditions-money");
    await conditions.getByRole("button", { name: "اعرضها" }).click();
    await expect(page).toHaveURL(/money=courier/);
    await expect(page).toHaveURL(/movedFrom=today-6/);
    await expect(page.locator("tbody tr").first()).toBeVisible();
    await shot(page, "shipments-money-filter");

    const search = page.getByLabel("البحث عن شحنة");
    await search.fill("مالها في صندوق الفرع");
    await search.press("Enter");
    await expect(page).toHaveURL(/money=branch/);
  });
});
