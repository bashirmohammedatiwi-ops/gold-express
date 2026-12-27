import { expect, type Page, test } from "@playwright/test";
import { ADMIN, shot } from "./helpers.ts";

/** ملف CSV يكفي هنا. قراءة Excel نفسها في اختبارات السيرفر */
const pick = (page: Page, name: string, lines: string[][]) =>
  page.getByLabel(name, { exact: true }).setInputFiles({
    name: "ملف الفرع.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(lines.map((cells) => cells.join(",")).join("\n")),
  });

test.describe("الإدارة العامة", () => {
  test.use({ storageState: ADMIN.session });

  test("ترفع مناطق الفرع الجديد وأسعاره من ملف بعد أن ترى ما سيتغير", async ({ page }) => {
    const head = ["المحافظة", "المنطقة", "الموقع", "يوصل لها فرع", "الحالة"];
    const area = (name: string, branch = "النجف") => ["النجف", name, "المركز", branch, ""];
    await page.goto("/settings/areas");
    await page.getByRole("button", { name: "من Excel" }).click();
    const dialog = page.getByRole("dialog");
    await pick(page, "ملف المناطق", [head, area("حي التجربة"), area("حي الغلط", "المريخ")]);
    await expect(dialog.getByText("لا يوجد فرع اسمه «المريخ»")).toBeVisible();
    await expect(dialog.getByRole("button", { name: /^احفظ: / })).toBeHidden();
    await shot(page, "setup-refused");

    await pick(page, "ملف المناطق", [head, area("حي التجربة"), area("حي الصواب")]);
    await expect(dialog.getByText("جديد", { exact: true })).toBeVisible();
    await shot(page, "setup-checked");
    await dialog.getByRole("button", { name: /^احفظ: / }).click();
    await expect(page.getByRole("dialog", { name: "حُفظ الملف" })).toBeVisible();
    await dialog.getByRole("button", { name: "تم" }).click();
    await page.getByLabel("اسم المنطقة").fill("حي الصواب");
    await expect(page.locator("tbody tr")).toHaveCount(1);

    await page.goto("/settings/prices");
    await page.getByRole("button", { name: "من Excel" }).click();
    await pick(page, "ملف الأسعار", [
      ["المحافظة", "الموقع", "من فرع", "الأجرة (د.ع)"],
      ["البصرة", "المركز", "كل الفروع", "90000"],
    ]);
    await expect(dialog.getByText(/إشعار التجار قبل 14 يوماً$/).last()).toBeVisible();
    await dialog.getByLabel("تسري من").fill("2099-01-01");
    await dialog.getByRole("button", { name: "افحصه من جديد بالتاريخ الجديد" }).click();
    await expect(dialog.getByRole("button", { name: /^احفظ: / })).toBeVisible();
    await expect(dialog.getByLabel("الأسعار قبل الملف وبعده")).toContainText(/ثم.*90,000/);
    await shot(page, "setup-prices");
  });

  test("تشغّل قسماً اختيارياً في فرع واحد بعد أن تؤكد ما يسبقه", async ({ page }) => {
    await page.goto("/settings/modules");
    const card = page.locator("section", { hasText: "بطاقة الزبون عند كتابة الهاتف" });
    await expect(card).toBeVisible();
    await shot(page, "modules");
    const off = card.getByRole("button", { name: "أطفئه في الشركة" });
    if (await off.isVisible()) await off.click();
    await card.getByRole("button", { name: "جرّبه في فرع" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("الفرع").selectOption({ label: "فرع كربلاء" });
    await expect(dialog.getByRole("button", { name: "شغّله" })).toBeHidden();
    await dialog.getByLabel("تم كل ما سبق").check();
    await shot(page, "module-on");
    await dialog.getByRole("button", { name: "شغّله" }).click();
    await expect(card.getByText("يعمل فيه وحده")).toBeVisible();
    // كما كان، فالتجربة تعمل به
    await card.getByRole("button", { name: "شغّله للشركة كلها" }).click();
    await dialog.getByLabel("تم كل ما سبق").check();
    await dialog.getByRole("button", { name: "شغّله" }).click();
    await expect(card.getByText("يعمل في الشركة كلها")).toBeVisible();
  });
});
