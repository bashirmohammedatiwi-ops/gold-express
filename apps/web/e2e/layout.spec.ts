import type { CarrierRow, ShipmentList } from "@dahab/shared";
import { type Page, test } from "@playwright/test";
import { ADMIN, CASHIER, MANAGER } from "./helpers.ts";
import { LOOKS, lookAt } from "./looks.ts";

/** إقفال في فرع من يفتح. رقمه يتغير مع يوم التشغيل */
async function lastClosing(page: Page): Promise<string> {
  const list = await page.request.get("/api/shipments?money=branch");
  const { items } = (await list.json()) as ShipmentList;
  return `/cash/${items[0]?.money.closingId}`;
}

/** الشركة التي تعمل من بوابتها، وما طُوبق معها */
async function reconciliations(page: Page): Promise<string> {
  const { items } = (await (await page.request.get("/api/carriers")).json()) as {
    items: CarrierRow[];
  };
  return `/carriers/${items.find(({ link }) => link === "portal")?.id}/reconciliation`;
}
async function lastReconciliation(page: Page): Promise<string> {
  const path = await reconciliations(page);
  const list = await page.request.get(`/api${path}s`);
  const { items } = (await list.json()) as { items: { id: number }[] };
  return `${path}/${items[0]?.id}`;
}

const COMPANY_PAGES = {
  home: "/",
  branches: "/branches",
  branch: "/branches/7",
  "branch-routes": "/branches/routes",
  carriers: "/carriers",
  carrier: "/carriers/97",
  "carrier-new": "/carriers/new",
  "carrier-setup": "/carriers/95/setup",
  "carrier-statuses": "/carriers/97/statuses",
  "carrier-account": "/carriers/97/account",
  "carrier-reconciliations": reconciliations,
  "carrier-reconciliation": lastReconciliation,
  shipments: "/shipments",
  "shipment-new": "/shipments/new",
  "shipment-entry": "/shipments/entry",
  "shipment-files": "/shipments/files",
  menu: "/menu",
  stations: "/stations",
  trips: "/trips",
  scans: "/scans",
  returns: "/returns?branchId=7",
  "scan-refusals": "/scans/refusals?branchId=7",
  "scans-live": "/scans/live?branchId=7",
  reports: "/reports",
  "report-map": "/reports/map",
  "report-daily": "/reports/daily",
  "report-stages": "/reports/stages",
  "report-profits": "/reports/profits",
  "report-governorates": "/reports/profits?by=governorate",
  "report-profit-merchants": "/reports/profits?branchId=7",
  "report-profit-lines": "/reports/profits?branchId=7&merchantId=31",
  "report-position": "/reports/position",
  "report-holders": "/reports/position?item=merchants_due",
  "report-transport": "/reports/transport",
  "report-transport-branches": "/reports/transport?by=branch",
  "report-settlements": "/reports/settlements",
  "report-branch-statement": "/reports/settlements?branchId=7",
  "office-box": "/box/statement",
  "company-expenses": "/expenses",
  "report-outcomes": "/reports/outcomes",
  "report-entered": "/reports/entered",
  "report-stuck": "/reports/stuck",
  "report-repeated": "/reports/repeated",
  "report-merchants": "/reports/merchants",
  "report-couriers": "/reports/couriers",
  "report-pickups": "/reports/pickups",
  "report-staff": "/reports/staff",
  "report-calls": "/reports/calls",
  cases: "/cases",
  compensations: "/compensations",
  "company-goods": "/company-goods",
  "follow-ups": "/follow-ups",
  "follow-task": "/follow-ups/task",
  tickets: "/tickets",
  ticket: "/tickets/1",
  "tickets-assistant": "/tickets/assistant",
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
  announcements: "/announcements",
  "announcement-new": "/announcements/new",
  messages: "/messages",
  users: "/users",
  covers: "/users/covers",
  "shared-phones": "/users/shared-phones",
  "old-balances": "/old-balances",
  "branch-new": "/branches/new",
  "branch-close": "/branches/7/close",
  "branch-edit": "/branches/7/edit",
  settings: "/settings",
  "settings-prices": "/settings/prices",
  "settings-price-floors": "/settings/price-floors",
  "settings-work-rules": "/settings/work-rules",
  "settings-reasons": "/settings/reasons",
  "settings-areas": "/settings/areas",
  "settings-messages": "/settings/messages",
  "settings-performance": "/settings/performance",
  "settings-openings": "/settings/openings",
  "settings-modules": "/settings/modules",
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
  pickups: "/pickups",
  handovers: "/handovers",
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
  "branch-report-map": "/reports/map",
  "branch-report-stages": "/reports/stages",
  "branch-report-stuck": "/reports/stuck",
  "branch-report-couriers": "/reports/couriers",
  "branch-report-staff": "/reports/staff",
  "branch-follow-ups": "/follow-ups",
  "branch-tickets": "/tickets",
  "branch-changes": "/changes",
  "branch-messages": "/messages",
  "branch-announcements": "/announcements",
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
    // كل صفحة ثانيتان أو ثلاث، وعند الإدارة نحو مئة
    test.setTimeout(400_000);
    for (const how of LOOKS) {
      test(`كل الصفحات بلا تمرير أفقي ولا خطأ: ${how.look}`, ({ page }) =>
        lookAt(page, how, { pages, lists }));
    }
  });
}
