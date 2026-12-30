import { readFileSync } from "node:fs";
import { Client } from "pg";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { OWNER_URL } from "./env.ts";

const verify = readFileSync(
  new URL("../../../deploy/production/db/verify-restored.sql", import.meta.url),
  "utf8",
);
const owner = new Client({ connectionString: OWNER_URL });

// نأخذ الأسماء والأنواع من الترحيلات نفسها. الخلل المقصود في جداول مؤقتة فقط.
beforeAll(async () => {
  await owner.connect();
  await owner.query(`
    create temp table accounts as select id, balance from public.accounts with no data;
    create temp table ledger_entries as select id, at from public.ledger_entries with no data;
    create temp table ledger_lines as
      select entry_id, at, account_id, amount from public.ledger_lines with no data;
    create temp table shipments as select id, status from public.shipments with no data;
    create temp table merchant_dues as
      select id, shipment_id, kind, void_at, paid_at from public.merchant_dues with no data`);
});
afterAll(() => owner.end());

beforeEach(async () => {
  await owner.query(`
    truncate pg_temp.accounts, pg_temp.ledger_entries, pg_temp.ledger_lines,
      pg_temp.shipments, pg_temp.merchant_dues;
    insert into pg_temp.accounts values (1, 3000000000), (2, -3000000000), (3, 0);
    insert into pg_temp.ledger_entries values
      (7, '2026-01-31T20:59Z'), (7, '2026-01-31T21:00Z');
    insert into pg_temp.ledger_lines
      select id, at, account_id, amount from pg_temp.ledger_entries
      cross join (values (1,1500000000),(2,-1500000000)) l(account_id, amount);
    insert into pg_temp.shipments values
      (1,'delivered'), (2,'partially_delivered'), (3,'at_warehouse'), (4,'returned');
    insert into pg_temp.merchant_dues values
      (1,1,'delivery',now(),null), (2,1,'delivery',null,now()),
      (3,2,'delivery',null,null), (4,2,'return_fee',null,null),
      (5,3,'delivery',null,now()), (6,3,'delivery_cancelled',null,null),
      (7,4,'delivery',now(),null)`);
});

async function check(accounts: number, entries: number, shipments: number) {
  await owner.query("begin read only");
  try {
    // count(*) يعيده pg نصاً حتى لا يفقد الدقة.
    const result = await owner.query(verify);
    expect(result.fields.map((f) => f.name)).toEqual([
      "account_mismatches",
      "entry_mismatches",
      "delivery_mismatches",
    ]);
    expect(result.rows).toEqual([
      {
        account_mismatches: String(accounts),
        entry_mismatches: String(entries),
        delivery_mismatches: String(shipments),
      },
    ]);
  } finally {
    await owner.query("rollback");
  }
}

test("رصيد كبير وحساب فارغ وتسليم جزئي وآخر أُلغي بعد الصرف", () => check(0, 0, 0));

test("يلزم تطابق كل حساب ولو بقي مجموع الأرصدة صفراً، حتى الحساب بلا أسطر", async () => {
  await owner.query(
    "update pg_temp.accounts set balance = balance + case id when 1 then 10 when 2 then -11 else 1 end",
  );
  await check(3, 0, 0);
});

test("قيدان برقم واحد في وقتين يتعاكس فرقاهما ولا يختل رصيد أي حساب", async () => {
  await owner.query(`
    update pg_temp.ledger_lines set amount = amount +
      case when at = '2026-01-31T20:59Z' then 100 else -100 end where account_id = 1`);
  await check(0, 2, 0);
});

test("قيد بلا أسطر وأسطر متوازنة ضاع قيدها", async () => {
  await owner.query("update pg_temp.ledger_entries set id = 8 where at = '2026-01-31T20:59Z'");
  await check(0, 2, 0);
});

test("تكرار تسليم شحنة لا يعوّض غياب تسليم شحنة جزئية", async () => {
  await owner.query("update pg_temp.merchant_dues set shipment_id = 1 where id = 3");
  await check(0, 0, 2);
});

test("التصحيح لا يلغي التسليم الجديد ويُكتشف بقاء مستحق حي لشحنة راجعة", async () => {
  await owner.query(`
    insert into pg_temp.merchant_dues values
      (8,1,'delivery_undone',null,null), (9,1,'delivery',null,null),
      (10,4,'delivery',null,null)`);
  await check(0, 0, 1);
  await owner.query("update pg_temp.merchant_dues set void_at = now() where id = 10");
  await check(0, 0, 0);
});
