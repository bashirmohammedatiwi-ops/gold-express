/** بعد الضغط: كل ما قال السيرفر إنه حُفظ موجود، مرة واحدة، والدفتر متطابق */

import type { Client } from "pg";
import type { Db } from "../../src/db/client.ts";
import { checkLedger } from "../../src/modules/ledger-checks/nightly.ts";
import type { Saved } from "./work.ts";

export interface Proof {
  what: string;
  expected: number;
  found: number;
}

export async function prove(owner: Client, saved: Saved, startedAt: Date): Promise<Proof[]> {
  const count = async (query: string, values: unknown[]) => {
    const value = Number((await owner.query<{ n: number | string }>(query, values)).rows[0]?.n);
    if (!Number.isSafeInteger(value)) throw new Error("قيمة لا يمكن إثباتها بدقة");
    return value;
  };
  // مجموع صحيح وحده لا يكشف شحنة غابت وأخرى تكررت، أو مبلغين تبادلا مكانهما.
  const numbers = saved.delivered.map(({ number }) => number);
  const cash = saved.delivered.reduce((sum, { amount }) => sum + amount, 0);
  return [
    {
      ...{ what: "شحنات أُنشئت مرة واحدة", expected: saved.orders.length },
      found: await count(
        `select count(*)::int as n from (
           select reference from shipments where reference = any($1) and created_at >= $2
           group by reference having count(*) = 1
         ) saved`,
        [saved.orders, startedAt],
      ),
    },
    {
      ...{ what: "مسحات دخلت المخزن", expected: saved.scans.length },
      found: await count(
        `select count(*)::int as n from (
           select s.number from shipment_events e join shipments s on s.id = e.shipment_id
           where s.number = any($1) and e.at >= $2 and e.type = 'warehouse_in'
           group by s.number having count(*) = 1
         ) scanned`,
        [saved.scans, startedAt],
      ),
    },
    {
      ...{ what: "تسليمات لها قيد واحد", expected: saved.delivered.length },
      found: await count(
        `select count(*)::int as n from (
           select s.number from unnest($1::text[], $2::bigint[]) as sent(number, amount)
           join shipments s on s.number = sent.number join merchant_dues d on d.shipment_id = s.id
           where s.status = 'delivered' and d.kind = 'delivery' and d.void_at is null
           group by s.number having count(*) = 1 and min(d.cash) = min(sent.amount)
         ) delivered`,
        [numbers, saved.delivered.map(({ amount }) => amount)],
      ),
    },
    {
      ...{ what: "ما قبضه المندوبون، بالدينار", expected: cash },
      found: await count(
        `select coalesce(sum(d.cash), 0)::text as n from merchant_dues d
         join shipments s on s.id = d.shipment_id
         where s.number = any($1) and d.void_at is null`,
        [numbers],
      ),
    },
  ];
}

/** خلل كل بند من الفحص المالي الذي يعمل كل ليلة */
export const ledgerFailures = (db: Db, day: string): Promise<number> =>
  db.asSystem(async (tx) =>
    (await checkLedger(tx, day)).reduce((sum, { failures }) => sum + failures, 0),
  );

/** في تجربة الفروع نعرف مسبقاً صاحب كل عهدة. قد تتبدل شحنتان لهما المبلغ نفسه بين مندوبين. */
export async function proveCustody(
  owner: Client,
  planned: { number: string; courierId: string; branchId: number }[],
): Promise<Proof[]> {
  const { rows } = await owner.query<{ dispatched: number; counted: number }>(
    `with planned as (
       select s.id, p.courier, p.branch
       from unnest($1::text[], $2::uuid[], $3::int[]) p(number, courier, branch)
       join shipments s on s.number = p.number
     ), road as (
       select p.id
       from planned p join shipment_events e on e.shipment_id = p.id
       where e.type in ('go_out','deliver')
       group by p.id
       having count(*) = 2 and count(*) filter (where e.type = 'go_out' and e.branch_id = p.branch) = 1
         and count(*) filter (where e.type = 'deliver' and e.actor_id = p.courier and e.branch_id = p.branch) = 1
     ), collected as (
       select p.id
       from planned p join merchant_dues d on d.shipment_id = p.id
       join cash_closings c on c.id = d.closing_id
       where d.kind = 'delivery' and d.void_at is null and d.cash_at is not null
         and c.closed_at is not null and d.courier_id = p.courier and c.courier_id = p.courier
         and d.branch_id = p.branch and c.branch_id = p.branch
       group by p.id having count(*) = 1
     )
     select (select count(*)::int from road) as dispatched,
       (select count(*)::int from collected) as counted`,
    [planned.map((p) => p.number), planned.map((p) => p.courierId), planned.map((p) => p.branchId)],
  );
  const row = rows[0];
  if (!row) throw new Error("لم تكتمل مطابقة العهدة");
  return [
    {
      what: "خروج وتسليم واحد للمندوب المعيّن في الفرع",
      expected: planned.length,
      found: row.dispatched,
    },
    {
      what: "نقد وصل إلى إقفال المندوب نفسه في الفرع",
      expected: planned.length,
      found: row.counted,
    },
  ];
}
