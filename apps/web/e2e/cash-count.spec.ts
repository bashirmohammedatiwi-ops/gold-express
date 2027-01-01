import type { DeskRow } from "@dahab/shared";
import { expect, test } from "@playwright/test";
import { CASHIER } from "./helpers.ts";

test.use({ storageState: CASHIER.session });

test("العدّ الأعمى يرفض التحويل الصامت ويقبل الأرقام العربية بعد التصحيح", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.route(/\/api\/cash-desk\?/, async (route) => {
    const response = await route.fetch();
    const rows: DeskRow[] = await response.json();
    await route.fulfill({
      response,
      json: rows.map((row) => ({ ...row, closingId: null, state: "waiting" })),
    });
  });
  const sent: unknown[] = [];
  await page.route("**/api/couriers/*/cash-counts", async (route) => {
    sent.push(route.request().postDataJSON());
    // نتحقق مما أرسله المحاسب بلا تحريك نقد في قاعدة الاختبار.
    await route.fulfill({
      status: 409,
      json: { code: "conflict", message: "تغيّرت حالة المندوب." },
    });
  });
  await page.goto("/cash");
  const note = page.getByLabel("عدد فئة 5,000", { exact: true });
  const other = page.getByLabel("عدد فئة 1,000", { exact: true });
  const save = page.getByRole("button", { name: /^ثبّت العدّ/ });
  await other.fill("۲");
  if (await page.getByRole("radio", { name: "لا، يُعدّ وحده" }).isVisible()) {
    await page.getByRole("radio", { name: "لا، يُعدّ وحده" }).check();
  }
  await expect(save).toHaveText("ثبّت العدّ: 2,000");
  for (const text of ["-2", "1.5", "100001", "٢٥أ", "١٬٢"]) {
    await note.fill(text);
    await expect(note).toHaveValue(text);
    await expect(note).toHaveAttribute("aria-invalid", "true");
    await expect(note).toHaveAccessibleDescription(/اكتب عدد الأوراق/);
    await expect(save).toBeDisabled();
    await expect(save).toHaveText("ثبّت العدّ");
    await expect(page.getByText("المعدود", { exact: true })).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "زد ورقة من فئة 5,000", exact: true }),
    ).toBeDisabled();
  }
  expect(sent).toEqual([]);
  await note.fill("٣");
  await expect(save).toHaveText("ثبّت العدّ: 17,000");
  await other.clear();
  await expect(save).toHaveText("ثبّت العدّ: 15,000");

  // Enter ينزل من فئة إلى فئة ثم إلى الزر، ولا يثبّت عدّاً لم يكتمل
  await note.press("Enter");
  await expect(other).toBeFocused();
  for (const last of ["500", "250"]) {
    await page.keyboard.press("Enter");
    await expect(page.getByLabel(`عدد فئة ${last}`, { exact: true })).toBeFocused();
  }
  await page.keyboard.press("Enter");
  await expect(save).toBeFocused();
  expect(sent).toEqual([]);
  await page.keyboard.press("Enter");
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).toMatchObject({ notes: { "5000": 3 } });
});

test("لا يُسلّم صندوق فارغ ويطابق الحد الأعلى لكل فئة عقد الخادم", async ({ page }) => {
  await page.goto("/box");
  await page.getByRole("button", { name: "سلّمه لزميل" }).click();
  const dialog = page.getByRole("dialog");
  const submit = dialog.getByRole("button", { name: "ثبّت العدّ" });
  const note = dialog.getByLabel("عدد فئة 5,000", { exact: true });
  await expect(submit).toBeDisabled();
  await note.fill("٠");
  await expect(submit).toBeDisabled();
  await note.fill("100000");
  await expect(submit).toBeEnabled();
  await expect(
    dialog.locator("p").filter({ hasText: "المعدود" }).getByText("500,000,000", { exact: true }),
  ).toBeVisible();
  await note.fill("100001");
  await expect(submit).toBeDisabled();
});
