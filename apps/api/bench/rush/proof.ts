/** بعد الضغط: كل ما قال السيرفر إنه حُفظ موجود، مرة واحدة، والدفتر متطابق */
import { checkLedger } from "../../src/modules/ledger-checks/nightly.ts";
import { db, owner } from "../harness.ts";
import type { Saved } from "./work.ts";

export interface Proof {
  what: string;
  expected: number;
  found: number;
}

const count = async (query: string, values: unknown[]) =>
  (await owner.query<{ n: number }>(query, values)).rows[0]?.n ?? 0;

export async function prove(saved: Saved, startedAt: Date): Promise<Proof[]> {
  const numbers = saved.delivered.map(({ number }) => number);
  const cash = saved.delivered.reduce((sum, { amount }) => sum + amount, 0);
  return [
    {
      ...{ what: "شحنات أنشأتها أنظمة التجار", expected: saved.orders.length },
      found: await count(
        "select count(*)::int as n from shipments where reference = any($1) and created_at >= $2",
        [saved.orders, startedAt],
      ),
    },
    {
      ...{ what: "مسحات دخلت المخزن", expected: saved.scans.length },
      found: await count(
        `select count(*)::int as n from shipment_events e join shipments s on s.id = e.shipment_id
         where s.number = any($1) and e.at >= $2 and e.type = 'warehouse_in'`,
        [saved.scans, startedAt],
      ),
    },
    {
      ...{ what: "تسليمات لها قيد واحد", expected: saved.delivered.length },
      found: await count(
        `select count(*)::int as n from merchant_dues d join shipments s on s.id = d.shipment_id
         where s.number = any($1) and s.status = 'delivered' and d.kind = 'delivery'
           and d.void_at is null`,
        [numbers],
      ),
    },
    {
      ...{ what: "ما قبضه المندوبون، بالدينار", expected: cash },
      found: await count(
        `select coalesce(sum(d.cash), 0)::int as n from merchant_dues d
         join shipments s on s.id = d.shipment_id
         where s.number = any($1) and d.void_at is null`,
        [numbers],
      ),
    },
  ];
}

/** خلل كل بند من الفحص المالي الذي يعمل كل ليلة */
export const ledgerFailures = (day: string): Promise<number> =>
  db.asSystem(async (tx) =>
    (await checkLedger(tx, day)).reduce((sum, { failures }) => sum + failures, 0),
  );
