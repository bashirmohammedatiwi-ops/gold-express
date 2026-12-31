import { expect, type Page, test } from "@playwright/test";
import { LOOKS, lookAt } from "../looks.ts";
import { BOSS, own, WORKER } from "./company.ts";

const firstIn =
  (list: string, screen: string, key: "id" | "number") =>
  async (page: Page): Promise<string> => {
    const { items } = await own<{ items: Record<string, unknown>[] }>(page, list);
    return `${screen}/${items[0]?.[key]}`;
  };
const parcelIn = (view: string) => firstIn(`/parcels?view=${view}`, "/shipments", "number");

const BOSS_PAGES = {
  "carrier-home": "/",
  "carrier-receive": "/receive",
  "carrier-shipments": "/shipments",
  "carrier-shipments-back": "/shipments?view=to_return",
  "carrier-shipments-ended": "/shipments?view=ended",
  "carrier-shipment": parcelIn("with_you"),
  "carrier-shipment-ended": parcelIn("ended"),
  "carrier-returns": "/returns",
  "carrier-money": "/account",
  "carrier-money-settled": "/account?filter=settled",
  "carrier-matching": "/reconciliation",
  "carrier-matching-one": firstIn("/reconciliations", "/reconciliation", "id"),
  "carrier-users": "/users",
  "carrier-more": "/more",
};

for (const { user, session, pages } of [
  { user: "المدير", session: BOSS.session, pages: BOSS_PAGES },
  {
    user: "الموظف",
    session: WORKER.session,
    pages: { "carrier-worker-home": "/", "carrier-worker-closed": "/account" },
  },
]) {
  test.describe(user, () => {
    test.use({ storageState: session });
    test.setTimeout(180_000);
    for (const how of LOOKS) {
      test(`كل الصفحات بلا تمرير أفقي ولا خطأ: ${how.look}`, ({ page }) =>
        lookAt(page, how, { pages }));
    }
  });
}

test.describe("القائمة", () => {
  test.use({ storageState: BOSS.session });
  test("اسم كل شاشة في القائمة هو عنوانها، ولكل واحدة شرحها", async ({ page }) => {
    await page.goto("/");
    const links = page.getByRole("navigation", { name: "الأقسام" }).first().getByRole("link");
    await expect(links).toHaveCount(7);
    const screens = await links.evaluateAll((all) =>
      all.map((link) => ({
        href: link.getAttribute("href") ?? "",
        label: link.getAttribute("title") ?? "",
      })),
    );
    // أول شاشة عنوانها اسم الشركة
    for (const { href, label } of screens.filter((one) => one.href !== "/")) {
      await page.goto(href);
      await expect.soft(page.getByRole("heading", { level: 1 }), href).toHaveText(label);
      await expect.soft(page.getByRole("button", { name: "شرح الشاشة" }), href).toBeVisible();
    }
  });
});
