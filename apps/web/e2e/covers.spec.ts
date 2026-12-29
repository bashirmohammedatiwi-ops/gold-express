/** التغطية المؤقتة: محاسب بغداد يغطي كربلاء وبابل، ثم ترجع واحدة منهما قبل موعدها */
import { expect, type Page, test } from "@playwright/test";
import { ADMIN, fitsPhone, shot, shotAll, signedInOnce } from "./helpers.ts";

/** محاسب فرع بغداد، راجع apps/api/src/cli/demo/company.ts */
const PHONE = "07791000011";
const bar = (page: Page) => page.getByRole("complementary", { name: "أين تعمل الآن" });

test("يغطي فرعين أسبوعاً، ويعمل في واحد كل مرة، وتنتهي بيد من أعطاها", async ({
  browser,
  playwright,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const admin = await (await browser.newContext({ storageState: ADMIN.session })).newPage();
  await admin.goto("/users/covers");
  await admin.getByRole("button", { name: "تغطية جديدة" }).click();
  await admin.getByLabel("الاسم أو رقم الموبايل").fill(PHONE);
  const person = admin.getByRole("dialog").getByRole("listitem").getByRole("button");
  await expect(person).toHaveCount(1);
  const name = (await person.locator("b").textContent()) ?? "";
  await person.click();
  await admin.getByLabel("بأي دور يعمل هناك").selectOption({ label: "محاسب" });
  await admin.getByLabel("فرع كربلاء").check();
  await admin.getByLabel("فرع بابل").check();
  await admin.getByLabel("آخر يوم").fill(inDays(6));
  await admin.getByLabel("لماذا").fill("إجازة المحاسبين");
  await shotAll(admin, "cover-new");
  await admin.getByRole("button", { name: "أعطِ التغطية" }).click();
  await expect(admin.getByRole("row", { name: /فرع كربلاء/ })).toContainText("تعمل الآن");
  await shotAll(admin, "covers");

  const context = await browser.newContext({
    storageState: await signedInOnce(playwright, baseURL ?? "", PHONE),
  });
  const page = await context.newPage();
  await page.goto("/");
  await expect(bar(page)).toContainText("تغطي فرعين");
  await shotAll(page, "cover-home");
  const other = await context.newPage();
  await other.goto("/shipments");
  await expect(bar(other)).toBeVisible();

  await page.getByRole("button", { name: "انتقل إلى فرع" }).click();
  await shot(page, "cover-choose");
  await page
    .getByRole("listitem")
    .filter({ hasText: "فرع كربلاء" })
    .getByRole("button", { name: "انتقل" })
    .click();
  await expect(bar(page)).toContainText("تغطي فرع كربلاء بدور محاسب");
  await expect(page.getByRole("link", { name: "حسابي" })).toContainText("فرع كربلاء");
  await shotAll(page, "cover-working");

  // نافذة ثانية فُتحت لفرعه: لا تكمل على فرع غيره بلا أن يعرف
  await other.getByRole("navigation", { name: "الأقسام" }).getByRole("link").nth(1).click();
  const changed = other.getByRole("dialog", { name: "تبدّل الفرع الذي تعمل فيه" });
  await expect(changed).toBeVisible();
  await shot(other, "cover-changed");
  await changed.getByRole("button", { name: "أكمل في فرع كربلاء" }).click();
  await expect(bar(other)).toContainText("تغطي فرع كربلاء");

  await admin
    .getByRole("row", { name: /فرع كربلاء/ })
    .getByRole("button")
    .click();
  await admin.getByLabel("لماذا قبل موعدها؟").fill("رجع محاسب كربلاء");
  await shot(admin, "cover-end");
  await admin.getByRole("button", { name: "أنهِ التغطية" }).click();
  await expect(admin.getByRole("row", { name: /فرع كربلاء/ })).toContainText("رجع محاسب كربلاء");

  await page.getByRole("navigation", { name: "الأقسام" }).getByRole("link").nth(1).click();
  const over = page.getByRole("dialog", { name: "انتهت تغطيتك" });
  await expect(over).toBeVisible();
  await shotAll(page, "cover-over");
  await over.getByRole("button", { name: /ارجع إلى عملك/ }).click();
  await expect(page.getByRole("link", { name: "حسابي" })).toContainText("فرع بغداد");
  await expect(bar(page)).toContainText("تغطي فرع بابل");

  await admin.getByRole("link", { name }).first().click();
  await expect(admin.getByRole("heading", { name: "التغطية المؤقتة" })).toBeVisible();
  await shotAll(admin, "user-covers");
});

const inDays = (days: number): string =>
  new Date(Date.now() + days * 86_400_000).toLocaleDateString("en-CA", {
    timeZone: "Asia/Baghdad",
  });

test.describe("متابعة التغطيات", () => {
  test.use({ storageState: ADMIN.session });
  test("الموظفون يفتحون التغطيات التي قاربت نهايتها", async ({ page }) => {
    await page.goto("/users");
    await page.getByRole("link", { name: /تغطيات تنتهي اليوم/ }).click();
    await expect(page).toHaveURL(/\/users\/covers\?state=ending/);
    await expect(page.getByText(/التغطيات السارية فقط/)).toBeVisible();
    await fitsPhone(page, "ending-covers");
    await page.getByRole("button", { name: /تنتهي اليوم/ }).click();
    await expect(page).toHaveURL(/\/users\/covers$/);
  });
});
