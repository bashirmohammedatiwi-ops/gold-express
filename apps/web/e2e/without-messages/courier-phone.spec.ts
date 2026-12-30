/** مندوب يدخل من هاتف جديد، فيُسأل عنه مدير فرعه */
import { expect, test } from "@playwright/test";
import { apiOrigin, web } from "../addresses.ts";
import { MANAGER, PASSWORD, shot, showAllDecisions, signedInOnce } from "../helpers.ts";

const COURIER = "07700000011";

test("المدير يوافق على هاتف المندوب، ويرفض آخر فيعطيه كلمة جديدة", async ({
  browser,
  playwright,
  baseURL,
}) => {
  const enters = async () => {
    const phone = await playwright.request.newContext({
      ...{ baseURL: apiOrigin, userAgent: "DahabExpress/1 (android)" },
      extraHTTPHeaders: { origin: web },
    });
    const data = { phone: COURIER, password: PASSWORD };
    expect((await phone.post("/api/auth/login", { data })).ok()).toBe(true);
    return async () => (await (await phone.get("/api/auth/me")).json()).stage as string;
  };
  const storageState = await signedInOnce(playwright, baseURL ?? "", MANAGER.phone);
  const page = await (await browser.newContext({ storageState })).newPage();
  const his = await enters();
  await page.goto("/");
  const waiting = page.getByText(/^هواتف جديدة لمندوبين/);
  await expect(waiting).toBeAttached();
  if (!(await waiting.isVisible())) await showAllDecisions(page);
  await page
    .getByRole("listitem")
    .filter({ hasText: "هواتف جديدة لمندوبين" })
    .getByRole("link", { name: "قرّر" })
    .click();
  const question = page.getByRole("heading", { name: /هل هو أمامك الآن؟/ });
  await expect(question).toBeVisible();
  await expect(page.getByText("هاتف أندرويد")).toBeVisible();
  await shot(page, "courier-phone", true);
  await page.getByRole("button", { name: "نعم، هذا هاتفه" }).click();
  await expect(question).toHaveCount(0);
  expect(await his()).toBe("ready");

  const thiefs = await enters();
  await page.reload();
  await page.getByRole("button", { name: "ليس هو" }).click();
  await shot(page, "courier-phone-refused", true);
  await page.getByRole("button", { name: "أعطه كلمة مؤقتة" }).click();
  await expect(page.getByRole("dialog", { name: "كلمة السر المؤقتة" })).toBeVisible();
  expect(await thiefs()).not.toBe("ready");
});
