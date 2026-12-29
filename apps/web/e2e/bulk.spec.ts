import { expect, test } from "@playwright/test";
import { MANAGER, shotAll } from "./helpers.ts";

test.use({ storageState: MANAGER.session });

test("يحدد شحنات، ويرى ما سيتغير وما لا ولماذا، ثم يسندها مرة واحدة", async ({ page }) => {
  await page.goto("/shipments?view=all");
  await page.getByRole("button", { name: "حدد", exact: true }).click();
  await page.getByRole("checkbox", { name: /كل المعروض/ }).check();
  await expect(page.getByRole("status").filter({ hasText: /^حددت/ })).toBeVisible();
  await shotAll(page, "bulk-bar");
  await page.getByRole("button", { name: "أسندها إلى مندوب" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("المندوب").selectOption({ index: 1 });
  await expect(dialog.getByText(/^لا تتغير/)).toBeVisible();
  // قد تكون كلها موزعة على غيره من تجربة سبقت، فيُجاب عن السؤال أولاً
  for (const question of await dialog.getByRole("checkbox").all()) await question.check();
  await expect(dialog.getByText(/^تتغير/)).toBeVisible();
  await shotAll(page, "bulk-preview");
  await dialog.getByRole("button", { name: /^نفّذ على/ }).click();
  await expect(dialog.getByText(/^تغيرت/)).toBeVisible();
  await shotAll(page, "bulk-done");
  await dialog.getByRole("button", { name: "تم", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: /^حددت/ })).toBeVisible();
});
