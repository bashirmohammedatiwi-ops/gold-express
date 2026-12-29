import { expect, test } from "@playwright/test";
import { MANAGER, shotAll } from "./helpers.ts";

test.use({ storageState: MANAGER.session });

test("يرتب مندوبي منطقة، والفلتر يعرض ما ينقصه ترتيب", async ({ page }) => {
  await page.goto("/dispatch/areas");
  const gap = page.getByRole("button", { name: /^بلا أولوية/ });
  await expect(gap).toContainText(/\d/);
  await shotAll(page, "dispatch-areas");
  const rank = page.getByRole("button", { name: /^رتّب / });
  const area = (await rank.first().getAttribute("aria-label")) ?? "";
  await rank.first().click();
  const dialog = page.getByRole("dialog");
  const add = dialog.getByLabel("أضف مندوباً");
  await add.selectOption({ index: 1 });
  await add.selectOption({ index: 1 });
  const second = await dialog.locator("ol li").nth(1).innerText();
  await dialog.locator("ol li").nth(1).getByRole("button", { name: /^قدّم/ }).click();
  await shotAll(page, "dispatch-rank");
  await dialog.getByRole("button", { name: "حفظ" }).click();
  await expect(dialog).toBeHidden();
  const row = page
    .getByRole("listitem")
    .filter({ has: page.getByRole("button", { name: area, exact: true }) });
  await expect(row).toContainText(`1 ${second.replace(/^\D*\d+\s*/, "").trim()}`);
  await gap.click();
  await expect(gap).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: area, exact: true })).toHaveCount(0);
});
