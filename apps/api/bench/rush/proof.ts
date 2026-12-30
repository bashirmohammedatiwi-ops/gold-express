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
