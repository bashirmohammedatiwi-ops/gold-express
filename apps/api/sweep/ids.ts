/** أرقام حقيقية من الشركة التجريبية لكل ما يُطلب برقمه */
import { shipmentNumber } from "@dahab/shared";
import { owner } from "./company.ts";
import { filled } from "./fill.ts";
import type { Operation } from "./paths.ts";
import {
  busiest,
  busiestCarrier,
  busyBranch,
  emptyBranch,
  emptyMerchant,
  own,
  partnersShop,
} from "./people.ts";

/** ما نجربه منها حتى نجد واحداً يفتحه صاحبه */
const TRIES = 12;

/** الكلمة التي تسبق الرقم في المسار، وأين هو في القاعدة */
const TABLES: Record<string, string> = {
  activations: "merchant_activations",
  advances: "advances",
  agreements: "agreements",
  amounts: "amount_requests",
  approvals: "amount_requests",
  announcements: "announcements",
  bags: "bags",
  commissions: "partner_commissions",
  "courier-leaves": "courier_leaves",
  "device-requests": "device_requests",
  "saved-searches": "saved_searches",
  "official-fees": "official_fees",
  manifests: "courier_manifests",
  openings: "openings",
  debts: "opening_debts",
  "opening-moves": "opening_moves",
  goods: "merchant_goods",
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
  "courier-reports": "courier_reports",
  unplaced: "unplaced_results",
  "customer-lookups": "customer_lookups",
  "early-pays": "early_pays",
  expenses: "expenses",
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
  trips: "trips",
};
const NUMBERS = "select number as id, merchant_id from shipments";
const QUERIES: Record<string, string> = {
  shipments: NUMBERS,
  shown: NUMBERS,
  stops: NUMBERS,
  branches: `select id, case when id = ${busyBranch} then ${busiest} end as merchant_id from branches
    where id <> ${emptyBranch}`,
  merchants: `select *, id as merchant_id from merchants where branch_id <> ${emptyBranch}`,
  // ما في المكان الفارغ للزائر نفسه، فلا يُجرّب عليه
  users: `select * from users where branch_id is distinct from ${emptyBranch}`,
  stores: `select * from stores where branch_id is distinct from ${emptyBranch}`,
  stations: `select * from stations where branch_id <> ${emptyBranch}`,
  reasons: "select * from reasons where not is_built_in",
  "branch-routes": "select * from branch_routes",
  requests: "select * from opening_moves",
  parcels: NUMBERS,
  // جلسة الإدارة وملفها، لا ما كتبه الزائر نفسه أثناء الفحص
  // المحافظة الأولى في كل قائمة بغداد
  areas: "select * from areas where governorate = 'baghdad'",
  sessions: `select id from sessions where user_id = '${filled.boss}'`,
  "export-files": `select id from export_files where user_id = '${filled.boss}'`,
  "export-requests": `select id from export_files where user_id = '${filled.boss}'`,
  carriers: "select merchant_id as id from carriers",
  couriers: `select id from users where role = 'courier' and branch_id <> ${emptyBranch}`,
  keys: "select member_id as id, merchant_id from merchant_keys",
  modules: "select 'customer_card' as id",
  // تغطيات الزوار كلها عند مدير الفرع الفارغ أو له
  covers: `select id from branch_covers where user_id = '${filled.clerk}'`,
  // الكشف برقم صاحبه
  "opening-statements": "select merchant_id as id, merchant_id from opening_statements",
  calls: `select ${busiest} as id`,
  "old-cash": `select '${filled.clerk}'::uuid as id`,
  counts: `select '${filled.clerk}'::uuid as id`,
  boxes: "select id from accounts where kind = 'cash_box'",
  templates: "select unnest(array['merchants', 'out']) as id",
  files: "select 'merchants' as id",
  lines: "select 2 as id",
  "return-statements": "select id, merchant_id from handovers where kind = 'return'",
  orders: "select order_number as id, merchant_id from shipments where order_number is not null",
  track: "select tracking_token as id, merchant_id from shipments where tracking_token is not null",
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

/** تجار الشريك وطلباتهم */
Object.assign(QUERIES, {
  "partner-merchants": `select ${partnersShop} as id`,
  "partner-shipments": `select number as id from shipments where merchant_id = ${partnersShop}`,
});
/** الكلمة نفسها لشيء آخر في هذه المسارات */
Object.assign(QUERIES, {
  photographed: `select s.number as id from shipment_photos p join shipments s on s.id = p.shipment_id
    where p.photo_id is not null and s.merchant_id = ${busiest}`,
  "awaited-photos": "select id from shipment_photos where photo_id is null",
  "assistant-changes": "select id, merchant_id from assistant_changes",
});
const ALSO: Record<string, string> = {
  "/v1/shipments/{number}/photo": "photographed",
  "/api/courier-app/photos/{id}": "awaited-photos",
  "/api/merchant-app/assistant/changes/{id}/confirm": "assistant-changes",
  "/api/merchant-app/assistant/changes/{id}/drop": "assistant-changes",
};
const PREFIXES: Partial<Record<Operation["door"], string>> = {
  carrier: "her-",
  partner: "partner-",
};

const known = new Map<string, string[]>();
/**
 * ما يخص أكثر التجار شحنات أولاً، فتجده جلسة صاحبه. وما كتبه الزائر نفسه في مكانه أثناء الفحص له،
 * فلا يُجرّب عليه
 */
async function idsAfter(word: string): Promise<string[]> {
  const kept = known.get(word);
  if (kept) return kept;
  const from = QUERIES[word] ?? (TABLES[word] && `select * from ${TABLES[word]}`);
  if (!from) return [];
  const { rows } = await owner.query<{ id: string }>(
    // بترتيب كتابتها لا بأرقامها: بعضها عشوائي، والفحص يجرب الأشياء نفسها في كل تشغيل
    `select t.id::text as id
     from (select row_number() over () as nth_written, one.* from (${from}) one) t
     where (to_jsonb(t) ->> 'branch_id') is distinct from '${emptyBranch}'
       and (to_jsonb(t) ->> 'merchant_id') is distinct from '${emptyMerchant}'
     order by (to_jsonb(t) ->> 'merchant_id') = $1 desc nulls last, nth_written desc limit $2`,
    [String(busiest), TRIES],
  );
  const ids = rows.map(({ id }) => id);
  known.set(word, ids);
  return ids;
}

/** المسار بأرقام حقيقية، بكل رقم نعرفه. فارغ إذا لم يكن في الشركة منه شيء */
export async function urlsOf({ path, door }: Operation): Promise<string[]> {
  let urls = [path];
  for (const [, before = "", name] of path.matchAll(/([\w-]+)\/\{(\w+)\}/g)) {
    const ids = await idsAfter(ALSO[path] ?? `${PREFIXES[door] ?? ""}${before}`);
    urls = urls.flatMap((url) => ids.map((id) => url.replace(`{${name}}`, id))).slice(0, TRIES * 3);
  }
  return urls;
}
/** لحقل في الطلب اسمه مثل merchantId أو store_id أو courierIds */
const wordOf = (name: string): string | undefined =>
  HINTS[name.replace(/_(\w)/g, (_, letter: string) => letter.toUpperCase()).replace(/Ids$/, "Id")];
export async function idNamed(name: string): Promise<string | undefined> {
  const word = wordOf(name);
  return word === undefined ? undefined : (await idsAfter(word))[0];
}
/** مثله لمن يعمل في المكان الفارغ. undefined إذا لم يكن له منه شيء */
export function ownNamed(name: string): string | undefined {
  // من فرعه إلى فرع آخر
  if (name === "toBranchId") return undefined;
  const word = wordOf(name);
  return word === undefined ? undefined : own[word];
}
/** أسماء الفروع والمناطق والأسباب وشركات التوصيل يعرفها الجميع. ما عداها وجوده سر */
const KNOWN_TO_ALL = new Set([
  ...["branches", "areas", "regions", "reasons", "price_lists", "carriers", "roles", "modules"],
  ...["templates", "files", "lines"],
]);
export const isSecretWord = (word: string): boolean => !KNOWN_TO_ALL.has(word);
export const isSecret = (name: string): boolean => {
  const word = wordOf(name);
  return word !== undefined && isSecretWord(word);
};

const HINTS: Record<string, string> = {
  ...{ merchantId: "merchants", fromId: "merchants", storeId: "stores", areaId: "areas" },
  ...{ branchId: "branches", fromBranchId: "branches", toBranchId: "branches" },
  ...{ atBranchId: "branches", originBranchId: "branches", passedBranchId: "branches" },
  ...{ regionId: "regions", fromRegionId: "regions", touchesRegionId: "regions" },
  ...{ courierId: "couriers", fromCourierId: "couriers", lastCourierId: "couriers" },
  ...{ mainCourierId: "couriers", userId: "users", driverId: "users", ownerId: "users" },
  ...{ receiverId: "users", boxOwnerId: "users", witnessId: "users", memberId: "team" },
  ...{ stationId: "stations", tripId: "trips", otherTripId: "trips", bagId: "bags" },
  ...{ caseId: "cases", aboutId: "tickets", payoutId: "payouts", closingId: "cash-closings" },
  ...{ settlementId: "settlements", sessionId: "scan-sessions", openingId: "openings" },
  ...{ announcementId: "announcements", dueId: "dues", entryId: "entries", goodId: "goods" },
  ...{ photoId: "photos", priceListId: "price_lists", reasonId: "reasons", carrierId: "carriers" },
  ...{ number: "shipments", numbers: "shipments", yourNumber: "shipments" },
  ...{ shipmentNumber: "shipments", code: "shipments", shipment: "shipments" },
  sameAs: "shipments",
};

/** رقم صحيح الشكل لا شيء خلفه */
export function absentLike(id: string): string {
  if (/^[\da-f]{8}-/.test(id)) return "00000000-0000-4000-9000-00000000dead";
  if (/^\d{10}$/.test(id)) return shipmentNumber(800_000_000);
  if (/^\d+$/.test(id)) return "2147480000";
  return "x".repeat(id.length);
}
