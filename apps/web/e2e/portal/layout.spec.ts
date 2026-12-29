import type { MemberMe, OwnMerchantList, OwnShipmentList } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { LOOKS, lookAt } from "../looks.ts";
import { ACCOUNTANT, ORDERS_FILE, OWNER, own, ownMake, PACKING, PARTNER } from "./merchant.ts";

/** أول ما في قائمة من قوائمه. رقمه يتغير مع بيانات التجربة */
const firstOf = (list: string, screen: string, key: "id" | "number") => async (page: Page) => {
  const { items } = await own<{ items: { id: number; number: string }[] }>(page, `/${list}`);
  return `${screen}/${items[0]?.[key]}`;
};

/** بيانات التجربة بلا ملف مرفوع ولا مفتاح أنشأه التاجر، فيُنشأ واحد لهذه الصفحات */
let upload: Promise<{ id: number }> | undefined;
let key: Promise<{ key: { id: number } }> | undefined;
const uploadPage = async (page: Page) => {
  upload ??= own<MemberMe>(page, "/me").then(({ current }) =>
    ownMake(page, `/shipment-uploads?name=a.csv&store=${current?.stores[0]?.id}`, ORDERS_FILE),
  );
  return `/uploads/${(await upload).id}`;
};
const keyPage =
  (screen = "") =>
  async (page: Page) => {
    key ??= ownMake(page, "/keys", {
      ...{ name: "متجر الموقع", mode: "test", work: "store", powers: [] },
      ...{ storeIds: null, addresses: [] },
    });
    return `/link/${(await key).key.id}${screen}`;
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
  "portal-orders-returned": "/orders?view=returned",
  "portal-notices": "/notices",
  "portal-customers": "/customers",
  "portal-goods": "/goods",
  "portal-prices": "/prices",
  "portal-report": "/report",
  "portal-uploads": "/uploads",
  "portal-upload": uploadPage,
  "portal-link": "/link",
  "portal-link-new": "/link/new",
  "portal-key": keyPage(),
  "portal-key-log": keyPage("/log"),
  "portal-key-intake": keyPage("/intake"),
  "portal-account": "/account",
  "portal-more": "/more",
  "portal-order-edit": async (page: Page) =>
    `${await firstOf("shipments?place=yours", "/orders", "number")(page)}/edit`,
  "portal-order": firstOf("shipments?place=courier", "/orders", "number"),
  "portal-order-arrived": firstOf("shipments?place=arrived", "/orders", "number"),
  "portal-order-yours": firstOf("shipments?place=yours", "/orders", "number"),
  "portal-handover-one": firstOf("handovers", "/handover", "id"),
  "portal-payout": firstOf("payouts", "/money/payouts", "id"),
  "portal-ticket": firstOf("tickets", "/help", "id"),
  "portal-compensation": firstOf("compensations", "/help/compensations", "id"),
};

/** أول تجار الشريك وأول طلباته، ثم شاشة من شاشاته */
const shopPage =
  (screen: string, order = false) =>
  async (page: Page) => {
    const { items } = await own<OwnMerchantList>(page, "/partner/merchants");
    const id = items[0]?.merchantId;
    if (!order) return `/partner/${id}${screen}`;
    const orders = await own<OwnShipmentList>(page, `/partner/merchants/${id}/shipments`);
    return `/partner/${id}/orders/${orders.items[0]?.number}`;
  };

for (const { user, session, pages } of [
  { user: "صاحب الحساب", session: OWNER.session, pages: OWNER_PAGES },
  {
    user: "المجهّز",
    session: PACKING.session,
    pages: {
      ...{ "packing-home": "/", "packing-orders": "/orders", "packing-handover": "/handover" },
      ...{ "packing-notices": "/notices", "packing-account": "/account" },
    },
  },
  {
    user: "المحاسب",
    session: ACCOUNTANT.session,
    pages: { "accountant-home": "/", "accountant-money": "/money", "accountant-help": "/help" },
  },
  {
    user: "الشريك",
    session: PARTNER.session,
    pages: {
      ...{ "partner-home": "/", partner: "/partner", "partner-waiting": "/partner?view=waiting" },
      ...{ "partner-shop": shopPage(""), "partner-shop-arrived": shopPage("?place=arrived") },
      ...{ "partner-shop-money": shopPage("/money"), "partner-shop-order": shopPage("", true) },
      "partner-money": "/money",
    },
  },
]) {
  test.describe(user, () => {
    test.use({ storageState: session });
    test.setTimeout(240_000);
    for (const how of LOOKS) {
      test(`كل الصفحات بلا تمرير أفقي ولا خطأ، وبكلمات التاجر: ${how.look}`, ({ page }) =>
        lookAt(page, how, { pages }, async (_, name) => {
          await expect.soft(page.getByRole("button", { name: "شرح الشاشة" }), name).toBeVisible();
          // التاجر يقرأ «طلب» في كل مكان، ولو جاءت الجملة من السيرفر
          const text = await page.locator("body").innerText();
          expect.soft(text.match(/[^\s]*شحن[^\s]*/g) ?? [], name).toEqual([]);
        }));
    }
  });
}

test.describe("القائمة", () => {
  test.use({ storageState: OWNER.session });
  test("اسم كل شاشة في القائمة هو عنوانها", async ({ page }) => {
    await page.goto("/");
    const links = page.getByRole("navigation", { name: "الأقسام" }).first().getByRole("link");
    await expect(links.first()).toBeVisible();
    const screens = await links.evaluateAll((all) =>
      all.map((link) => ({
        href: link.getAttribute("href") ?? "",
        label: link.getAttribute("title") ?? "",
      })),
    );
    expect(screens.length).toBeGreaterThan(10);
    // أول شاشة عنوانها اسم متجره
    for (const { href, label } of screens.filter((one) => one.href !== "/")) {
      await page.goto(href);
      await expect.soft(page.getByRole("heading", { level: 1 }), href).toHaveText(label);
    }
  });
});
