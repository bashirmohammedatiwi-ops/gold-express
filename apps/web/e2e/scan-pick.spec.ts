import { MOST_BULK } from "@dahab/shared";
import { expect, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
const courierId = "aaea5d45-7064-47f2-8140-4511ec367304";
const url = `/dispatch/scan?courierId=${courierId}&day=2031-01-01`;
const rows = [{ courierId, courierName: "حسن علي", assigned: 3, load: 40 }];

for (const width of [1440, 360]) {
  test(`عدد الدفعة وآخر قبول وسبب الرفض دون إسناد، بعرض ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 360 ? 780 : 960 });
    await page.route("**/api/dispatch/available?*", (r) => r.fulfill({ json: rows }));
    await page.route("**/api/dispatch/pick", (r) => {
      const { code } = r.request().postDataJSON();
      const refused = code === "1000034518";
      return r.fulfill({
        json: {
          number: code,
          answer: refused ? "refused" : "picked",
          name: null,
          message: refused ? "الشحنة في فرع آخر" : null,
        },
      });
    });
    const assignments: string[] = [];
    await page.route("**/api/shipments/bulk**", (r) => {
      assignments.push(r.request().url());
      return r.abort();
    });
    await page.goto(url);
    const scanner = page.getByLabel("الماسح", { exact: true });
    await expect(scanner).toBeFocused();
    const scan = async (code: string) => {
      await scanner.fill(code);
      await scanner.press("Enter");
      await expect(page.getByRole("status")).toContainText(code);
    };
    await scan("1000023151");
    await scan("1000034518");
    await scan("1000034526");
    const list = page.getByRole("button", { name: "القائمة 2", exact: true });
    const refused = page.getByRole("button", { name: "المرفوض 1", exact: true });
    await expect(list).toContainText("1000034526");
    await expect(refused).toContainText("الشحنة في فرع آخر");
    await expect(page.getByText(`المتبقي للحد: ${MOST_BULK - 2}`)).toBeVisible();
    await expect(page.getByRole("button", { name: "أسندها إليه: 2" })).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    if (process.env.PREVIEW66)
      await page.screenshot({
        path: `${process.env.PREVIEW66}/${width === 360 ? "phone" : "desktop"}66.png`,
      });
    await scanner.press("ArrowDown");
    await expect(list).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(scanner).toBeFocused();
    await refused.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("الشحنة في فرع آخر")).toBeVisible();
    await page.keyboard.press("Escape");
    await list.click();
    await dialog.getByRole("button", { name: "أخرج 1000034526" }).click();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "القائمة 1" })).toContainText("1000023151");
    await expect(page.getByRole("status")).not.toContainText("1000034526");
    await page.reload();
    await expect(page.getByText("تابع المسح")).toBeVisible();
    await expect(refused).toContainText("الشحنة في فرع آخر");
    expect(assignments).toEqual([]);
  });
}
