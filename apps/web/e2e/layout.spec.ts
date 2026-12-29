import type { ShipmentList } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { ADMIN, CASHIER, MANAGER, shot } from "./helpers.ts";

/** إقفال في فرع من يفتح. رقمه يتغير مع يوم التشغيل */
async function lastClosing(page: Page): Promise<string> {
  const list = await page.request.get("/api/shipments?money=branch");
  const { items } = (await list.json()) as ShipmentList;
  return `/cash/${items[0]?.money.closingId}`;
}

const COMPANY_PAGES = {
  home: "/",
  branches: "/branches",
  branch: "/branches/7",
  carriers: "/carriers",
  carrier: "/carriers/97",
  "carrier-new": "/carriers/new",
  "carrier-setup": "/carriers/95/setup",
  "carrier-statuses": "/carriers/97/statuses",
  "carrier-account": "/carriers/97/account",
  shipments: "/shipments",
  "shipment-new": "/shipments/new",
  "shipment-entry": "/shipments/entry",
  "shipment-files": "/shipments/files",
  stations: "/stations",
  trips: "/trips",
  scans: "/scans",
  returns: "/returns?branchId=7",
  "scan-refusals": "/scans/refusals?branchId=7",
  "scans-live": "/scans/live?branchId=7",
  reports: "/reports",
  "report-stages": "/reports/stages",
  "report-profits": "/reports/profits",
  "report-governorates": "/reports/profits?by=governorate",
  "report-merchants": "/reports/profits?branchId=7",
  "report-profit-lines": "/reports/profits?branchId=7&merchantId=31",
  "report-position": "/reports/position",
  "report-holders": "/reports/position?item=merchants_due",
  "report-settlements": "/reports/settlements",
  "report-branch-statement": "/reports/settlements?branchId=7",
  "office-box": "/box/statement",
  "company-expenses": "/expenses",
  cases: "/cases",
  compensations: "/compensations",
  "company-goods": "/company-goods",
  "follow-ups": "/follow-ups",
  "follow-task": "/follow-ups/task",
  tickets: "/tickets",
  ticket: "/tickets/1",
  support: "/support",
  changes: "/changes",
  charges: "/charges",
  "charges-paying": "/charges?view=paying",
  merchants: "/merchants",
  merchant: "/merchants/31",
  "merchant-places": "/merchants/places",
  agreements: "/agreements",
  agreement: "/agreements/1",
  "agreement-new": "/agreements/new",
  users: "/users",
  "branch-new": "/branches/new",
  "branch-edit": "/branches/7/edit",
  settings: "/settings",
  "settings-prices": "/settings/prices",
  "settings-price-floors": "/settings/price-floors",
  "settings-work-rules": "/settings/work-rules",
  "settings-reasons": "/settings/reasons",
  "settings-areas": "/settings/areas",
  "settings-performance": "/settings/performance",
  "settings-roles": "/settings/roles",
  "settings-audit": "/settings/audit",
  "company-money": "/money",
  "company-payouts": "/payouts",
  "company-remit": "/remit",
  "early-pay": "/early-pay",
  advances: "/advances",
  "advances-open": "/advances?view=open",
  "ledger-checks": "/ledger-checks",
  "official-fees": "/official-fees",
  "merchant-money": "/merchants/31/money",
  "merchant-advance": "/merchants/34/money",
  account: "/account",
  files: "/files",
  "settings-downloads": "/settings/downloads",
  missing: "/branches/no-such-branch",
};

const BRANCH_PAGES = {
  "branch-home": "/",
  store: "/store",
  "branch-returns": "/returns",
  bags: "/bags",
  dispatch: "/dispatch",
  "dispatch-areas": "/dispatch/areas",
  manifests: "/manifests",
  couriers: "/couriers",
  closing: "/closing",
  "branch-money": "/money",
  payouts: "/payouts",
  remit: "/remit",
  "carrier-give": "/carriers/97/give",
  "carrier-parcels": "/carriers/97/parcels",
  "branch-days": "/branch-days",
  "branch-cases": "/cases",
  "branch-reports": "/reports",
  "branch-report-stages": "/reports/stages",
  "branch-follow-ups": "/follow-ups",
  "branch-tickets": "/tickets",
  "branch-changes": "/changes",
  case: "/cases/1",
  "case-claim": "/cases/5",
};

const CASHIER_PAGES = {
  "own-statement": "/box/statement",
  cash: "/cash",
  "cashier-payouts": "/payouts",
  "cashier-remit": "/remit",
  "cashier-closing": lastClosing,
  box: "/box",
  expenses: "/expenses",
  "cashier-cases": "/cases",
};

const LOOKS = [
  { look: "desktop", width: 1440, height: 900, theme: "light" },
  { look: "night", width: 1440, height: 900, theme: "dark" },
  { look: "phone", width: 360, height: 780, theme: "light" },
];

async function check(page: Page, name: string, errors: string[]): Promise<void> {
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.waitForLoadState("networkidle");
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect.soft(overflow, name).toBe(0);
  expect.soft(errors, name).toEqual([]);
  await shot(page, name, true);
}

/** pages تُفتح بعنوانها، وlists يُفتح أول صف فيها */
for (const { user, session, pages, lists } of [
  {
    user: "الإدارة",
    session: ADMIN.session,
    pages: COMPANY_PAGES,
    lists: { "/trips": "trip", "/users": "user", "/shipments": "shipment" },
  },
  {
    user: "الفرع",
    session: MANAGER.session,
    pages: BRANCH_PAGES,
    lists: { "/couriers": "courier", "/shipments": "branch-shipment", "/manifests": "manifest" },
  },
  { user: "المحاسب", session: CASHIER.session, pages: CASHIER_PAGES, lists: {} },
]) {
  test.describe(user, () => {
    test.use({ storageState: session });
    // كل صفحة ثانيتان، وعند الإدارة نحو سبعين
    test.setTimeout(240_000);
    for (const { look, width, height, theme } of LOOKS) {
      test(`كل الصفحات بلا تمرير أفقي ولا خطأ: ${look}`, async ({ page }) => {
        const errors: string[] = [];
        page.on("pageerror", (error) => errors.push(error.message));
        page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
        await page.addInitScript((value) => localStorage.setItem("theme", value), theme);
        await page.setViewportSize({ width, height });
        for (const [name, path] of Object.entries(pages)) {
          await page.goto(typeof path === "string" ? path : await path(page));
          await check(page, `${look}-${name}`, errors);
        }
        for (const [list, name] of Object.entries(lists)) {
          await page.goto(list);
          await page.locator(`tbody a[href^="${list}/"]`).first().click();
          await page.waitForURL(`**${list}/*`);
          await check(page, `${look}-${name}`, errors);
        }
      });
    }
  });
}
