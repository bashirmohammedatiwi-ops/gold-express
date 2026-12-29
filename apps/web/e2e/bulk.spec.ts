import { expect, type Page, test } from "@playwright/test";
import { MANAGER, shot } from "./helpers.ts";

test.use({ storageState: MANAGER.session });

const LOOKS = [
  { look: "phone", width: 360, height: 780, theme: "light" },
  { look: "night", width: 1440, height: 900, theme: "dark" },
  { look: "desktop", width: 1440, height: 900, theme: "light" },
];
/** الشاشة نفسها على الهاتف وفي الليل. الأخيرة نهارية، فيكمل الاختبار عليها */
export async function shotAll(page: Page, name: string) {
  if (!process.env.SHOTS) return;
  for (const { look, width, height, theme } of LOOKS) {
    await page.setViewportSize({ width, height });
    await page.evaluate((value) => {
      document.documentElement.dataset.theme = value;
    }, theme);
    await shot(page, `${name}-${look}`);
  }
}

test("يحدد شحنات، ويرى ما سيتغير وما لا ولماذا، ثم يسندها مرة واحدة", async ({ page }) => {
  await page.goto("/shipments?view=all");
  await page.getByRole("button", { name: "حدد", exact: true }).click();
  await page.getByRole("checkbox", { name: /كل المعروض/ }).check();
  await expect(page.getByRole("status").filter({ hasText: /^حددت/ })).toBeVisible();
  await shotAll(page, "bulk-bar");
  await page.getByRole("button", { name: "أسندها إلى مندوب" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("المندوب").selectOption({ index: 1 });
  await expect(dialog.getByText(/^تتغير/)).toBeVisible();
  await expect(dialog.getByText(/^لا تتغير/)).toBeVisible();
  await shotAll(page, "bulk-preview");
  await dialog.getByRole("button", { name: /^نفّذ على/ }).click();
  await expect(dialog.getByText(/^تغيرت/)).toBeVisible();
  await shotAll(page, "bulk-done");
  await dialog.getByRole("button", { name: "تم", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: /^حددت/ })).toBeVisible();
});

test("يمسح كومة لمندوب ثم يعتمدها مرة واحدة، والمرفوض بسببه", async ({ page }) => {
  await page.goto("/shipments?status=at_warehouse");
  const rows = page.locator('tbody a[href^="/shipments/"] bdi');
  await expect(rows.first()).toBeVisible();
  const numbers = await rows.allTextContents();
  await page.goto("/dispatch");
  await page.getByRole("button", { name: "أسند بالمسح" }).click();
  const start = page.getByRole("dialog");
  await start.getByLabel("المندوب").selectOption({ index: 2 });
  await shotAll(page, "pick-start");
  await start.getByRole("button", { name: "ابدأ المسح" }).click();
  await expect(page.getByRole("heading", { name: /^إسناد/ })).toBeVisible();
  for (const number of [...numbers.slice(0, 8), "123"]) {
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
  await confirm.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/^تتغير|^تنتظر/).first()).toBeVisible();
  await shotAll(page, "pick-confirm");
  const move = dialog.getByRole("checkbox");
  if (await move.count()) await move.first().check();
  await dialog.getByRole("button", { name: /^نفّذ على/ }).click();
  await expect(dialog.getByText(/^تغيرت/)).toBeVisible();
});
