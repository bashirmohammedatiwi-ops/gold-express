/** ما عندنا عن شحنات سلّمناها لشركة: حالها ومالها، والوقائع التي تشرح لماذا يختلف كشفها عنه */
import type { OurSide, OurStatementRow, SideState } from "@dahab/shared";
import { eq, sql } from "drizzle-orm";
import type { Tx } from "../../../db/client.ts";
import { carrierPrices } from "../../../db/schema/index.ts";
import { AppError } from "../../../lib/errors.ts";
import { endOf, startOf } from "../../../lib/today.ts";
import type { Period } from "./period.ts";

/** أكثر منها في مطابقة واحدة لا يراجعه أحد سطراً سطراً */
const MOST_OURS = 20_000;
const CHUNK = 1000;

export function* chunksOf<T>(all: readonly T[], size = CHUNK): Generator<T[]> {
  for (let at = 0; at < all.length; at += size) yield all.slice(at, at + size);
}

export interface OurParcel extends OurSide {
  parcelId: number;
  number: string;
  theirNumber: string | null;
  /** متى انتهت. null لما زال عندها */
  day: string | null;
}

interface Read extends Record<string, unknown> {
  parcel_id: number;
  number: string;
  their_number: string | null;
  state: SideState;
  expects: string;
  fee: string;
  day: string | null;
  governorate: string;
  cash: string | null;
  is_settled: boolean;
  is_on_hold: boolean;
  is_decided: boolean;
  has_part: boolean;
  is_corrected: boolean;
  is_by_staff: boolean;
  amount_changed: boolean;
  news_refused: boolean;
  said_returned: boolean;
}

/** ما رجع مخزننا لم يعد مع الشركة، ولو سلّمه مندوبنا بعدها */
const STATE = sql`case
  when p.status <> 'ended' then 'open'
  when s.carrier_id is distinct from p.carrier_id then 'returned'
  when s.status = 'delivered' then 'delivered'
  when s.status = 'lost' then 'lost'
  else 'returned' end`;
const lastLine = (kind: "delivery" | "return_fee") => sql`left join lateral (
  select l.cash, l.fee, l.is_disputed, l.decided_by_name, l.settlement_id from carrier_lines l
  where l.shipment_id = p.shipment_id and l.carrier_id = p.carrier_id and l.kind = ${kind}
    and l.void_at is null
  order by l.id desc limit 1)`;

export async function sidesOf(
  tx: Tx,
  carrierId: number,
  ids: readonly number[],
  { to }: Pick<Period, "to">,
): Promise<OurParcel[]> {
  const prices = await pricesNow(tx, carrierId);
  const found: OurParcel[] = [];
  for (const chunk of chunksOf(ids)) {
    const { rows } = await tx.execute<Read>(sql`
      select p.id as parcel_id, s.number, p.number as their_number, ${STATE} as state,
        s.cod_amount as expects, s.governorate, d.cash,
        (case ${STATE} when 'delivered' then coalesce(d.fee, p.fee)
          when 'returned' then coalesce(r.fee, p.return_fee) else 0 end) as fee,
        (p.ended_at at time zone 'Asia/Baghdad')::date::text as day,
        coalesce(d.settlement_id, r.settlement_id) is not null as is_settled,
        coalesce(d.is_disputed, false) as is_on_hold,
        d.decided_by_name is not null as is_decided,
        exists (select 1 from shipments part
          where part.split_from_id = s.id and part.status <> 'cancelled') as has_part,
        exists (select 1 from carrier_lines l where l.shipment_id = s.id
          and l.carrier_id = p.carrier_id
          and (l.kind = 'delivery_undone' or l.kind = 'delivery' and l.void_at is not null)
        ) as is_corrected,
        coalesce((select u.external_id like 'staff-%' from carrier_updates u
          where u.parcel_id = p.id and u.status = 'applied' order by u.id desc limit 1), false)
          as is_by_staff,
        exists (select 1 from amount_requests a where a.shipment_id = s.id
          and a.status = 'approved' and a.answered_at > p.confirmed_at) as amount_changed,
        exists (select 1 from carrier_updates u where u.parcel_id = p.id
          and u.status = 'refused' and u.seen_at is null) as news_refused,
        p.said_returned_at is not null as said_returned
      from carrier_parcels p
      join shipments s on s.id = p.shipment_id
      ${lastLine("delivery")} d on true
      ${lastLine("return_fee")} r on true
      where p.id = any (${sql.param(chunk)}::int[])`);
    found.push(...rows.map((row) => sideFrom(row, to, prices.get(row.governorate) ?? [])));
  }
  return found;
}

const sideFrom = (row: Read, to: string, prices: readonly number[]): OurParcel => ({
  ...{ parcelId: row.parcel_id, number: row.number, theirNumber: row.their_number },
  ...{ state: row.state, day: row.day, prices },
  cash: row.state === "delivered" ? Number(row.cash ?? 0) : 0,
  ...{ expects: Number(row.expects), fee: Number(row.fee) },
  endedLater: row.day !== null && row.day > to,
  ...{ isSettled: row.is_settled, isOnHold: row.is_on_hold, isDecided: row.is_decided },
  ...{ hasPart: row.has_part, isCorrected: row.is_corrected, isByStaff: row.is_by_staff },
  ...{ amountChanged: row.amount_changed, newsRefused: row.news_refused },
  saidReturned: row.said_returned,
});

/** أجرة المركز والأطراف في كل محافظة الآن */
async function pricesNow(tx: Tx, carrierId: number): Promise<Map<string, number[]>> {
  const rows = await tx.select().from(carrierPrices).where(eq(carrierPrices.carrierId, carrierId));
  return new Map(rows.map((row) => [row.governorate, [row.centerFee, row.edgeFee]]));
}

/**
 * ما ننتظر أن نجده في كشفها. ما رجع من تسليم جزئي سطره مع أصله، فلا يُسأل عنه وحده. وما زال
 * عندها يدخل إذا قالت إن كشفها يحمله.
 */
export async function expectedIn(tx: Tx, carrierId: number, period: Period): Promise<number[]> {
  const { from, to, covers } = period;
  const held = sql`union all
    select p.id from carrier_parcels p join shipments s on s.id = p.shipment_id
    where p.carrier_id = ${carrierId} and p.status = 'held' and p.confirmed_at < ${endOf(to)}
      and s.split_from_id is null`;
  const { rows } = await tx.execute<{ id: number }>(sql`
    select p.id from carrier_parcels p join shipments s on s.id = p.shipment_id
    where p.carrier_id = ${carrierId} and p.status = 'ended' and s.split_from_id is null
      and p.ended_at >= ${startOf(from)} and p.ended_at < ${endOf(to)}
    ${covers === "all" ? held : sql``}
    limit ${MOST_OURS + 1}`);
  if (rows.length > MOST_OURS) {
    throw new AppError(422, "period_too_long", "شحناتها في هذه الفترة كثيرة. اختر فترة أقصر");
  }
  return rows.map(({ id }) => id);
}

/** كشفنا نحن لهذه الأيام. بأيامه كما انتهت، وما زال عندها في آخره */
export async function ourStatement(
  tx: Tx,
  carrierId: number,
  period: Period,
): Promise<OurStatementRow[]> {
  const sides = await sidesOf(tx, carrierId, await expectedIn(tx, carrierId, period), period);
  return sides
    .map(({ number, theirNumber, state, cash, expects, fee, day }) => ({
      ...{ number, theirNumber, state, fee, day },
      cash: state === "open" ? expects : cash,
    }))
    .toSorted((a, b) => (a.day ?? "9").localeCompare(b.day ?? "9"));
}
