import type { CourierRow, DeskRow } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { CASHIER, MANAGER } from "./helpers.ts";

/** القوائم تتجدد كل نصف دقيقة. ما يُعمل عليه لا يتبدل حين يصير غيره أولاً */
const REFRESH = 31_000;

/** يبدّل القائمة التي يرسلها السيرفر. أول طلب before، وكل ما بعد now = after يأخذ الجديد */
async function listed<Item>(
  page: Page,
  path: RegExp,
  before: (items: Item[]) => Item[],
  after: (items: Item[]) => Item[],
): Promise<{ change: () => Promise<void> }> {
  let isChanged = false;
  await page.route(path, async (route) => {
    const response = await route.fetch();
    const items: Item[] = await response.json();
    await route.fulfill({ response, json: isChanged ? after(items) : before(items) });
  });
  return {
    change: async () => {
      isChanged = true;
      const refreshed = page.waitForResponse((response) => path.test(response.url()));
      await page.clock.fastForward(REFRESH);
      await refreshed;
    },
  };
}

test.describe("الشاهد", () => {
  test.use({ storageState: MANAGER.session });

  test("المندوب المفتوح في رجوع المندوبين يبقى ولو صار غيره متأخراً من أمس", async ({ page }) => {
    await page.clock.install();
    const overdue = (last: boolean) => (rows: CourierRow[]) =>
      rows.map((row, index) => ({
        ...row,
        state: "working" as const,
        day: last && index === rows.length - 1 ? "2020-01-01" : "2999-01-01",
      }));
    const list = await listed(page, /\/api\/couriers\?/, overdue(false), overdue(true));
    await page.goto("/closing");
    const picks = page.getByRole("list", { name: "لم ينتهِ يومهم" });
    const open = page.locator("[aria-current=true]").and(picks.getByRole("button"));
    const name = await page.getByRole("heading", { level: 2 }).first().textContent();
    await list.change();
    await expect(picks.getByText("لم ينتهِ يومه السابق")).toBeVisible();
    await expect(open).toContainText(name ?? "بلا اسم");
    await expect(open).not.toContainText("لم ينتهِ يومه السابق");
  });
});

test.describe("المحاسب", () => {
  test.use({ storageState: CASHIER.session });

  test("ما كُتب من العدّ يبقى ولو صار مندوب قبله جاهزاً", async ({ page }) => {
    await page.clock.install();
    const ready = (from: number) => (rows: DeskRow[]) =>
      rows.map((row, index) => ({
        ...row,
        closingId: null,
        state: index >= from ? ("waiting" as const) : ("out" as const),
      }));
    const list = await listed(page, /\/api\/cash-desk\?/, ready(1), ready(0));
    await page.goto("/cash");
    const notes = page.getByLabel("عدد فئة 25,000", { exact: true });
    await notes.fill("3");
    const picks = page.getByRole("list", { name: "المندوبون" });
    await expect(picks.getByRole("button").first()).toContainText("لم");
    await list.change();
    await expect(picks.getByRole("button").first()).not.toContainText("لم");
    await expect(notes).toHaveValue("3");
  });
});
