import { expect, test } from "@playwright/test";
import { MANAGER, shotAll, storeShipment } from "./helpers.ts";

test.use({ storageState: MANAGER.session });

test("يمسح كومة لمندوب ثم يعتمدها مرة واحدة، والمرفوض بسببه", async ({ page }) => {
  const numbers = [await storeShipment(page), await storeShipment(page)];
  await page.goto("/dispatch");
  await page.getByRole("button", { name: "أسند بالمسح" }).click();
  const start = page.getByRole("dialog");
  await start.getByLabel("المندوب").selectOption({ index: 2 });
  await shotAll(page, "pick-start");
  await start.getByRole("button", { name: "ابدأ المسح" }).click();
  await expect(page.getByRole("heading", { name: /^إسناد/ })).toBeVisible();
  for (const number of [...numbers, "123"]) {
    await page.getByLabel("الماسح").fill(number);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("status")).toContainText(number);
  }
  await expect(page.getByRole("button", { name: /^المرفوض/ })).toBeVisible();
  await page.reload();
  const confirm = page.getByRole("button", { name: /^أسندها إليه: [1-9]/ });
  await expect(confirm).toBeVisible();
  await shotAll(page, "pick");
  await page.getByRole("button", { name: /^المرفوض/ }).click();
  await shotAll(page, "pick-refused");
  await page.keyboard.press("Escape");
  // قطعة ليست له تخرج وحدها، والبقية كما هي
  await expect(confirm).toHaveText("أسندها إليه: 2");
  await page.getByRole("button", { name: /^القائمة/ }).click();
  await shotAll(page, "pick-list");
  await page
    .getByRole("button", { name: /^أخرج / })
    .first()
    .click();
  await page.keyboard.press("Escape");
  await expect(confirm).toHaveText("أسندها إليه: 1");
  await confirm.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/^تتغير|^تنتظر/).first()).toBeVisible();
  await shotAll(page, "pick-confirm");
  const move = dialog.getByRole("checkbox");
  if (await move.count()) await move.first().check();
  await dialog.getByRole("button", { name: /^نفّذ على/ }).click();
  await expect(dialog.getByText(/^تغيرت/)).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "أسندها إليه: 0" })).toBeDisabled();
});
