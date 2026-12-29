/** أرقام حقيقية من الشركة التجريبية لكل ما يُطلب برقمه */
import { owner } from "./company.ts";
import type { Operation } from "./paths.ts";
import { busiest, busiestCarrier, emptyBranch, emptyMerchant } from "./people.ts";

/** ما نجربه منها حتى نجد واحداً يفتحه صاحبه */
const TRIES = 12;

/** الكلمة التي تسبق الرقم في المسار، وأين هو في القاعدة */
const TABLES: Record<string, string> = {
  activations: "merchant_activations",
  advances: "advances",
  agreements: "agreements",
  amounts: "amount_requests",
  approvals: "amount_requests",
  areas: "areas",
  sessions: "sessions",
  bags: "bags",
  "box-checks": "box_checks",
  "box-flags": "box_flags",
  "carrier-batches": "carrier_batches",
  "carrier-lines": "carrier_lines",
  "carrier-reconciliations": "carrier_reconciliations",
  "carrier-reconciliation-rows": "carrier_reconciliation_rows",
  "carrier-updates": "carrier_updates",
  cases: "cases",
  closings: "cash_closings",
  "cash-closings": "cash_closings",
  "cash-transfers": "cash_transfers",
  changes: "shipment_changes",
  charges: "charges",
  compensations: "compensations",
  "company-goods": "company_goods",
  "courier-leaves": "courier_leaves",
  "courier-reports": "courier_reports",
  unplaced: "unplaced_results",
  "customer-lookups": "customer_lookups",
  "early-pays": "early_pays",
  expenses: "expenses",
  "export-files": "export_files",
  "export-requests": "export_files",
  "floor-requests": "floor_requests",
  handovers: "handovers",
  holidays: "holidays",
  deliveries: "webhook_deliveries",
  "late-shipments": "late_shipments",
  "partner-asks": "partner_links",
  payouts: "payouts",
  "payee-requests": "payee_requests",
  statements: "payouts",
  photos: "photos",
  "pickup-checks": "pickup_checks",
  pickups: "pickups",
  "shipment-uploads": "shipment_uploads",
  team: "merchant_members",
  tickets: "tickets",
  "phone-clashes": "phone_clashes",
  "price-requests": "price_requests",
  regions: "regions",
  "scan-sessions": "scan_sessions",
  stations: "stations",
  stores: "stores",
  trips: "trips",
  users: "users",
};
const NUMBERS = "select number as id, merchant_id from shipments";
const QUERIES: Record<string, string> = {
  shipments: NUMBERS,
  shown: NUMBERS,
  stops: NUMBERS,
  branches: `select * from branches where id <> ${emptyBranch}`,
  merchants: `select *, id as merchant_id from merchants where id <> ${emptyMerchant}`,
  carriers: "select merchant_id as id from carriers",
  couriers: "select id from users where role = 'courier'",
  keys: "select member_id as id, merchant_id from merchant_keys",
  modules: "select 'customer_card' as id",
  roles: "select key as id from roles where key not like 'sweep%'",
};

/** ما تطلبه شركة التوصيل من بوابتها برقمه، وهو لها */
const HERS = (table: string) => `select * from ${table} where carrier_id = ${busiestCarrier}`;
Object.assign(QUERIES, {
  "her-parcels": `select s.number as id from carrier_parcels p join shipments s on s.id = p.shipment_id
    where p.carrier_id = ${busiestCarrier}`,
  "her-reconciliations": HERS("carrier_reconciliations"),
  "her-reconciliation-rows": `select r.* from carrier_reconciliation_rows r
    join carrier_reconciliations c on c.id = r.reconciliation_id where c.carrier_id = ${busiestCarrier}`,
  "her-users": HERS("carrier_users"),
});

const known = new Map<string, string[]>();
/** ما يخص أكثر التجار شحنات أولاً، فتجده جلسة صاحبه */
async function idsAfter(word: string): Promise<string[]> {
  const kept = known.get(word);
  if (kept) return kept;
  const from = QUERIES[word] ?? (TABLES[word] && `select * from ${TABLES[word]}`);
  if (!from) return [];
  const { rows } = await owner.query<{ id: string }>(
    // بترتيب كتابتها لا بأرقامها: بعضها عشوائي، والفحص يجرب الأشياء نفسها في كل تشغيل
    `select t.id::text as id
     from (select row_number() over () as nth_written, one.* from (${from}) one) t
     order by (to_jsonb(t) ->> 'merchant_id') = $1 desc nulls last, nth_written desc limit $2`,
    [String(busiest), TRIES],
  );
  const ids = rows.map(({ id }) => id);
  known.set(word, ids);
  return ids;
}

/** المسار بأرقام حقيقية، بكل رقم نعرفه. فارغ إذا لم يكن في الشركة منه شيء */
export async function urlsOf({ path }: Operation): Promise<string[]> {
  let urls = [path];
  for (const [, before = "", name] of path.matchAll(/([\w-]+)\/\{(\w+)\}/g)) {
    const ids = await idsAfter(path.startsWith("/api/carrier-app/") ? `her-${before}` : before);
    urls = urls.flatMap((url) => ids.map((id) => url.replace(`{${name}}`, id))).slice(0, TRIES * 3);
  }
  return urls;
}
/** لحقل في الطلب اسمه مثل merchantId */
export async function idNamed(name: string): Promise<string | undefined> {
  const word = HINTS[name];
  return word === undefined ? undefined : (await idsAfter(word))[0];
}
const HINTS: Record<string, string> = {
  ...{ merchantId: "merchants", branchId: "branches", courierId: "couriers", storeId: "stores" },
  ...{ regionId: "regions", areaId: "areas", stationId: "stations", caseId: "cases" },
  ...{ fromBranchId: "branches", toBranchId: "branches", driverId: "users", tripId: "trips" },
  ...{ payoutId: "payouts", atBranchId: "branches", originBranchId: "branches" },
  ...{ number: "shipments", numbers: "shipments", userId: "users", memberId: "team" },
  ...{ shipmentNumber: "shipments", code: "shipments", shipment: "shipments" },
};
