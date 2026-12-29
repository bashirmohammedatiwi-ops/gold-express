import { expect, type Page, test } from "@playwright/test";
import { LOOKS, lookAt } from "../looks.ts";
import { ACCOUNTANT, OWNER, own, PACKING } from "./merchant.ts";

/** أول ما في قائمة من قوائمه. رقمه يتغير مع بيانات التجربة */
const firstOf = (list: string, screen: string, key: "id" | "number") => async (page: Page) => {
  const { items } = await own<{ items: { id: number; number: string }[] }>(page, `/${list}`);
  return `${screen}/${items[0]?.[key]}`;
};

const OWNER_PAGES = {
  "portal-home": "/",
  "portal-orders": "/orders",
  "portal-orders-courier": "/orders?place=courier",
  "portal-orders-arrived": "/orders?place=arrived",
  "portal-orders-needs": "/orders?view=needs",
  "portal-new": "/orders/new",
  "portal-handover": "/handover",
  "portal-returns": "/returns",
  "portal-money": "/money",
  "portal-money-waiting": "/money/waiting",
  "portal-money-old": "/money/old",
  "portal-team": "/team",
  "portal-team-log": "/team/log",
  "portal-help": "/help",
  "portal-order": firstOf("shipments?place=courier", "/orders", "number"),
  "portal-order-arrived": firstOf("shipments?place=arrived", "/orders", "number"),
  "portal-order-yours": firstOf("shipments?place=yours", "/orders", "number"),
  "portal-handover-one": firstOf("handovers", "/handover", "id"),
  "portal-payout": firstOf("payouts", "/money/payouts", "id"),
  "portal-ticket": firstOf("tickets", "/help", "id"),
  "portal-compensation": firstOf("compensations", "/help/compensations", "id"),
};

for (const { user, session, pages } of [
  { user: "صاحب الحساب", session: OWNER.session, pages: OWNER_PAGES },
  {
    user: "المجهّز",
    session: PACKING.session,
    pages: { "packing-home": "/", "packing-orders": "/orders", "packing-handover": "/handover" },
  },
  {
    user: "المحاسب",
    session: ACCOUNTANT.session,
    pages: { "accountant-home": "/", "accountant-money": "/money", "accountant-help": "/help" },
  },
]) {
  test.describe(user, () => {
    test.use({ storageState: session });
    test.setTimeout(150_000);
    for (const how of LOOKS) {
      test(`كل الصفحات بلا تمرير أفقي ولا خطأ، وبكلمات التاجر: ${how.look}`, ({ page }) =>
        lookAt(page, how, { pages }, async (_, name) => {
          // التاجر يقرأ «طلب» في كل مكان، ولو جاءت الجملة من السيرفر
          const text = await page.locator("body").innerText();
          expect.soft(text.match(/[^\s]*شحن[^\s]*/g) ?? [], name).toEqual([]);
        }));
    }
  });
}
