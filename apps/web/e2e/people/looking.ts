/** ما يراه الموظف كما هو: أقسامه، وكل شاشة تُفتح له، والأزرار التي تغيّر شيئاً */
import { expect, type Page } from "@playwright/test";

const menu = (page: Page) => page.getByRole("navigation", { name: "الأقسام" });
export const sectionsOf = async (page: Page): Promise<string[]> => {
  await expect(menu(page).getByRole("link").first()).toBeVisible();
  return menu(page).locator("div > a").allTextContents();
};
const finder = (page: Page) => page.getByRole("dialog", { name: "اذهب إلى شاشة" });
/** كل شاشة يعرضها له النظام: تُفتح له، ولا تقول إنها ليست له ولا إنها تعطلت */
export async function openEveryScreen(page: Page): Promise<string[]> {
  await page.goto("/account");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.keyboard.press("Control+k");
  await expect(finder(page).getByRole("combobox")).toBeFocused();
  const hrefs = await finder(page)
    .getByRole("option")
    .evaluateAll((options) => options.map((option) => option.getAttribute("href") ?? ""));
  const refused: string[] = [];
  page.on("response", (response) => {
    if (response.status() === 403) refused.push(`${page.url()} ${response.url()}`);
  });
  for (const href of hrefs) {
    await page.goto(href);
    // ثمانون صفحة متتابعة: واحدة تتأخر على جهاز مشغول ليست شاشة معطلة
    const opened = page.getByRole("button", { name: "شرح الشاشة" });
    await expect(opened, href).toBeVisible({ timeout: 20_000 });
    await page.waitForLoadState("networkidle");
    await expect(page.getByText("ليست من صلاحيتك"), href).toHaveCount(0);
  }
  expect(refused).toEqual([]);
  return hrefs;
}

/** ما يضغطه من يتابع: فلتر وتنزيل وما بعده من القائمة. غيره عمل لا يحق له، فلا يظهر له زره */
const LOOKING = [
  /^(شرح الشاشة|اذهب إلى شاشة|آخر تحديث|تنزيل|نزّل |الأعمدة|أضف شرطاً|عرض المزيد|نسخ الرابط)/,
  /^(الكل|متأخرة|راجعة لم تصل التاجر|مؤجلة إلى اليوم|لم يُدفع للتاجر|بلا منطقة)$/,
];

export async function buttonsOf(page: Page): Promise<string[]> {
  const names = await page
    .getByRole("main")
    .getByRole("button")
    .evaluateAll((all) =>
      all
        .filter((one) => (one as HTMLElement).offsetParent !== null)
        .map((one) => (one.getAttribute("aria-label") ?? one.textContent ?? "").trim()),
    );
  return names.filter((name) => !LOOKING.some((look) => look.test(name)));
}
