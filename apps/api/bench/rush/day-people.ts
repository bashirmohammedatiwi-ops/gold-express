/** من يعمل في يوم كامل، وما بيد كل منهم. لا يُغيَّر من القاعدة إلا ما ينتظر الإدخال من جديد */
import { newToken, sha256 } from "../../src/lib/crypto.ts";
import { owner } from "../harness.ts";
import { addKey } from "../link.ts";
import type { Parcel } from "./people.ts";

/** ما يخرج به المندوب في يومه. من يخرج بأقل يُقفل يومه أسرع، فيكثر العدّ */
export const PARCELS_EACH = 15;

export interface DayBranch {
  id: number;
  manager: string;
  store: string;
  cashier: string;
  merchantId: number;
  /** نظام التاجر، وصاحب الحساب في بوابته */
  secret: string;
  merchant: string;
  /** منطقة أرسل إليها من قبل، فلها سعر، والمتجر الذي أرسل منه */
  area: { id: number; governorate: string };
  storeId: number | null;
  toReceive: string[];
}
/** مندوب فارغ وما سيخرج به اليوم */
export interface Load {
  branch: DayBranch;
  courierId: string;
  courier: string;
  parcels: Parcel[];
  /** ما لم يسلّمه بعد، وما قبضه حتى الآن */
  left: number;
  cash: number;
}
export interface DayPeople {
  company: string;
  region: string;
  branches: DayBranch[];
  loads: Load[];
  tracked: string[];
}
interface Wanted {
  branches: number;
  receives: number;
  deliveries: number;
}

const rowsOf = async <T extends object>(query: string, values: unknown[] = []) =>
  (await owner.query<T>(query, values)).rows;

/** جلسات بلا كلمة سر: مئات يدخلون في لحظة، والدخول نفسه يُقاس في غيره */
export async function enter(ids: string[]): Promise<Map<string, string>> {
  const tokens = ids.map(() => newToken());
  await owner.query(
    "update users set mfa_enabled_at = coalesce(mfa_enabled_at, now()) where id = any($1)",
    [ids],
  );
  await owner.query(
    `insert into sessions (user_id, token_hash, mfa_passed_at, expires_at)
     select id, hash, now(), now() + interval '12 hours'
     from unnest($1::uuid[], $2::text[]) as t(id, hash)`,
    [ids, tokens.map(sha256)],
  );
  return new Map(ids.map((id, at) => [id, tokens[at] ?? ""]));
}

export async function gatherDay(wanted: Wanted): Promise<DayPeople> {
  await refill(Math.ceil(wanted.deliveries / wanted.branches / PARCELS_EACH) * PARCELS_EACH);
  const branches = await gatherBranches(wanted.branches);
  const loads = await gatherLoads(branches, wanted.deliveries);
  await gatherReceives(branches, wanted.receives, loads);
  const bosses = await rowsOf<{ id: string; role: string }>(
    `select distinct on (role) id, role from users
     where role in ('hq_admin', 'region_manager') and is_active order by role, id`,
  );
  const sessions = await enter(bosses.map(({ id }) => id));
  const boss = (role: string) => sessions.get(bosses.find((b) => b.role === role)?.id ?? "") ?? "";
  const tracked = await rowsOf<{ token: string }>(
    `select tracking_token as token from shipments
     where status = 'out_for_delivery' and length(tracking_token) > 20 limit 2000`,
  );
  return {
    ...{ company: boss("hq_admin"), region: boss("region_manager"), branches, loads },
    tracked: tracked.map(({ token }) => token),
  };
}

/** الفروع التي في مخازنها أكثر ما يخرج مع مندوبيها */
async function gatherBranches(count: number): Promise<DayBranch[]> {
  const rows = await rowsOf<Numbers & Staff>(
    `with busiest as (
       select current_branch_id as id from shipments where ${GOES_OUT}
       group by 1 order by count(*) desc limit $1)
     select b.id, m.id as "merchantId", m."memberId", m."personId",
       a.id as "areaId", a.governorate, a."storeId",
       ${["branch_manager", "operations", "accountant"]
         .map(
           (role) => `(select u.id from users u where u.branch_id = b.id and u.role = '${role}'
             and u.is_active order by u.id limit 1) as ${role}`,
         )
         .join(",")}
     from busiest b
     cross join lateral (
       select m.id, mm.id as "memberId", mm.person_id as "personId"
       from merchants m join merchant_members mm on mm.merchant_id = m.id and mm.job = 'owner'
       where m.branch_id = b.id and m.is_active and mm.person_id is not null
         and m.phone <> '07999999999' order by m.id limit 1) m
     cross join lateral (
       select a.id, a.governorate, coalesce(s.store_id, (select t.id from stores t
           where t.merchant_id = m.id and t.is_active order by t.id limit 1)) as "storeId"
       from shipments s join areas a on a.id = s.area_id and a.is_active
       where s.merchant_id = m.id order by s.id desc limit 1) a`,
    [count],
  );
  const staff = await enter(rows.flatMap((r) => [r.branch_manager, r.operations, r.accountant]));
  const merchants = await enterMerchants(rows);
  const cookie = (id: string) => staff.get(id) ?? "";
  const branches: DayBranch[] = [];
  for (const row of rows)
    branches.push({
      ...{ id: row.id, merchantId: row.merchantId, toReceive: [] },
      ...{ manager: cookie(row.branch_manager), store: cookie(row.operations) },
      ...{ cashier: cookie(row.accountant), merchant: merchants.get(row.memberId) ?? "" },
      ...{ area: { id: row.areaId, governorate: row.governorate }, storeId: row.storeId },
      secret: (await addKey(row.merchantId)).secret,
    });
  return branches;
}
type Numbers = Record<"id" | "merchantId" | "areaId" | "memberId", number> & {
  storeId: number | null;
};
type Staff = Record<
  "branch_manager" | "operations" | "accountant" | "personId" | "governorate",
  string
>;

/** في المخزن وتخرج منه، إلى عنوان عند الفرع أو إلى فرع غيره */
const IN_STORE = `status = 'at_warehouse' and direction = 'forward' and parcel_no is null
  and area_id is not null and postponed_to is null and planned_courier_id is null`;
/** لعنوان عند الفرع نفسه، فيخرج بلا نقل */
const GOES_OUT = `${IN_STORE} and destination_branch_id = current_branch_id`;

/** أنشأه تاجر ولم يصل المخزن */
const NOT_RECEIVED = `status = 'new' and direction = 'forward' and parcel_no is null
  and area_id is not null and holder_type = 'merchant'`;

/** ما لم يُستلم أو كان لفرع آخر يصير في المخزن لعنوان عند فرعه: كل يوم نقيسه يسلّم آلافاً */
async function refill(each: number): Promise<void> {
  await owner.query(
    `update shipments s set status = 'at_warehouse', holder_type = 'branch',
       current_branch_id = a.branch_id, destination_branch_id = a.branch_id,
       area_id = a.id, governorate = a.governorate
     from (select id, origin_branch_id as branch_id,
         row_number() over (partition by origin_branch_id order by id) as turn
       from shipments where (${IN_STORE} and origin_branch_id = current_branch_id
         and destination_branch_id <> current_branch_id) or (${NOT_RECEIVED})) far
     cross join lateral (select * from areas where branch_id = far.branch_id and is_active
       order by id limit 1) a
     where s.id = far.id and far.turn <= $1`,
    [each],
  );
}

export async function enterMerchants(people: { memberId: number; personId: string }[]) {
  const tokens = people.map(() => newToken());
  await owner.query(
    `with d as (insert into merchant_devices (person_id, token_hash)
       select id, hash from unnest($1::uuid[], $2::text[]) as t(id, hash) returning id, token_hash)
     insert into merchant_sessions (person_id, device_id, member_id, token_hash, expires_at)
       select t.id, d.id, t.member, t.hash, now() + interval '12 hours'
       from unnest($1::uuid[], $2::text[], $3::int[]) as t(id, hash, member)
       join d on d.token_hash = t.hash`,
    [
      people.map(({ personId }) => personId),
      tokens.map(sha256),
      people.map(({ memberId }) => memberId),
    ],
  );
  return new Map(people.map(({ memberId }, at) => [memberId, tokens[at] ?? ""]));
}

/** لكل خمس عشرة شحنة مندوب لم يعمل اليوم وليس معه شيء */
async function gatherLoads(branches: DayBranch[], deliveries: number): Promise<Load[]> {
  const ids = branches.map(({ id }) => id);
  const parcels = await rowsOf<Parcel & { branchId: number }>(
    `select number, cod_amount::int as amount, current_branch_id as "branchId" from shipments
     where ${GOES_OUT} and current_branch_id = any($1)
       and not exists (select from cases c where c.shipment_id = shipments.id and c.closed_at is null)
       and not exists (select from shipment_changes c where c.shipment_id = shipments.id)
     order by id`,
    [ids],
  );
  const idle = await rowsOf<{ id: string; branchId: number }>(
    `select u.id, u.branch_id as "branchId" from users u
     where u.role = 'courier' and u.is_active and u.branch_id = any($1)
       and not exists (select from shipments s where s.holder_user_id = u.id)
       and not exists (select from merchant_dues d
         where d.courier_id = u.id and d.cash_at is null and d.void_at is null)
       and not exists (select from courier_days d where d.courier_id = u.id
         and (d.closed_at is null or d.day = (now() at time zone 'Asia/Baghdad')::date))
       and not exists (select from handovers h where h.courier_id = u.id
         and h.status in ('counting', 'confirming'))
     order by u.id`,
    [ids],
  );
  const wanted = Math.ceil(deliveries / PARCELS_EACH);
  const loads: Omit<Load, "courier">[] = [];
  const ofBranch = <T extends { branchId: number }>(all: T[]) =>
    Map.groupBy(all, ({ branchId }) => branchId);
  const [waiting, free] = [ofBranch(parcels), ofBranch(idle)];
  // كل فرع بدوره، فلا يعمل فرع وحده
  for (let turn = 0; loads.length < wanted; turn++) {
    const before = loads.length;
    for (const branch of branches) {
      const taken = waiting.get(branch.id)?.slice(turn * PARCELS_EACH, (turn + 1) * PARCELS_EACH);
      const courierId = free.get(branch.id)?.[turn]?.id;
      if (taken?.length !== PARCELS_EACH || !courierId) continue;
      loads.push({ branch, courierId, parcels: taken, left: PARCELS_EACH, cash: 0 });
    }
    if (loads.length === before) throw outOfWork("ما يخرج مع المندوبين", loads.length, wanted);
  }
  const taken = loads.slice(0, wanted);
  const sessions = await enter(taken.map(({ courierId }) => courierId));
  return taken.map((load) => ({ ...load, courier: sessions.get(load.courierId) ?? "" }));
}

/**
 * ما أنشأه التجار ولم يُستلم بعد، ثم يعود بعض ما في المخزن إلى أصحابه ليُستلم من جديد. الإدخال
 * نفسه لا يغيّر ما يُسلَّم.
 */
async function gatherReceives(branches: DayBranch[], receives: number, loads: Load[]) {
  const kept = loads.flatMap(({ parcels }) => parcels.map(({ number }) => number));
  const ids = branches.map(({ id }) => id);
  const rows = await rowsOf<{ number: string; branchId: number }>(
    `select number, origin_branch_id as "branchId" from shipments
     where ${NOT_RECEIVED} and origin_branch_id = any($1) order by id limit $2`,
    [ids, receives],
  );
  const back = await rowsOf<{ number: string; branchId: number }>(
    `update shipments set status = 'new', holder_type = 'merchant', holder_user_id = null
     where id in (select id from shipments
       where status = 'at_warehouse' and direction = 'forward' and parcel_no is null
         and origin_branch_id = current_branch_id and current_branch_id = any($1)
         and number <> all($2) order by id limit $3)
     returning number, current_branch_id as "branchId"`,
    [ids, kept, receives - rows.length],
  );
  rows.push(...back);
  if (rows.length < receives) throw outOfWork("ما يدخل المخازن", rows.length, receives);
  for (const { number, branchId } of rows)
    branches.find(({ id }) => id === branchId)?.toReceive.push(number);
}

/** كل يوم نقيسه يسلّم شحنات فلا تعود، فتنفد بعد أيام كثيرة */
const outOfWork = (what: string, found: number, wanted: number) =>
  new Error(`نفد العمل: ${what} ${found} من ${wanted}. مدة أقصر، أو pnpm bench:fill من جديد`);
