import { Client } from "pg";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { pilotMode } from "../bench/rush/pilot-mode.ts";
import { prove, proveCustody } from "../bench/rush/proof.ts";
import { OWNER_URL } from "./env.ts";

const owner = new Client({ connectionString: OWNER_URL });
// بيانات مقصودة الخلل في جداول مؤقتة معزولة، بلا تعديل دفتر التجربة.
beforeAll(async () => {
  await owner.connect();
  await owner.query(`
    create temp table shipments(id int, number text, reference text, status text, created_at timestamptz);
    create temp table shipment_events(shipment_id int, at timestamptz, type text);
    create temp table merchant_dues(shipment_id int, kind text, void_at timestamptz, cash bigint)`);
});
afterAll(() => owner.end());
beforeEach(async () => {
  await owner.query(`
    truncate pg_temp.shipments,pg_temp.shipment_events,pg_temp.merchant_dues;
    insert into shipments values (1,'A','one','delivered',now()),(2,'B','two','delivered',now());
    insert into shipment_events values (1,now(),'warehouse_in'),(2,now(),'warehouse_in');
    insert into merchant_dues values (1,'delivery',null,1000000000),(2,'delivery',null,1500000000),
      (1,'delivery',now(),1000)`);
});
const compare = async () => {
  const proofs = await prove(
    owner,
    {
      orders: ["one", "two"],
      scans: ["A", "B"],
      delivered: [
        { number: "A", amount: 1_000_000_000 },
        { number: "B", amount: 1_500_000_000 },
      ],
    },
    new Date(0),
  );
  return proofs.map((p) => [p.expected, p.found]);
};

test("يحسب أكثر من حد العدد الصحيح في القاعدة ويستبعد الملغى", async () => {
  expect(await compare()).toEqual([
    [2, 2],
    [2, 2],
    [2, 2],
    [2_500_000_000, 2_500_000_000],
  ]);
});
test("لا يعوّض تكرار شحنة أو مسحة أو قيد غياب آخر", async () => {
  await owner.query(`
    update pg_temp.shipments set reference='one';
    update pg_temp.shipment_events set shipment_id=1;
    update pg_temp.merchant_dues set shipment_id=1`);
  expect(await compare()).toEqual([
    [2, 0],
    [2, 0],
    [2, 0],
    [2_500_000_000, 2_500_000_000],
  ]);
});
test("يكشف تبديل المبالغ بين شحنتين مع بقاء مجموع النقد صحيحاً", async () => {
  await owner.query("update pg_temp.merchant_dues set shipment_id=3-shipment_id");
  expect(await compare()).toEqual([
    [2, 2],
    [2, 2],
    [2, 0],
    [2_500_000_000, 2_500_000_000],
  ]);
});

const plan = [
  { number: "A", courierId: "00000000-0000-4000-8000-000000000001", branchId: 1 },
  { number: "B", courierId: "00000000-0000-4000-8000-000000000002", branchId: 2 },
];

test("نطابق كل خروج وتسليم وإقفال حتى عند تبادل عهدتين بالثمن نفسه", async () => {
  await owner.query("begin");
  try {
    await owner.query(`
      alter table pg_temp.shipment_events add column actor_id uuid, add column branch_id int;
      alter table pg_temp.merchant_dues add column courier_id uuid, add column branch_id int,
        add column closing_id int, add column cash_at timestamptz;
      create temp table cash_closings(id int,courier_id uuid,branch_id int,closed_at timestamptz);`);
    for (const p of plan) {
      await owner.query("insert into pg_temp.cash_closings values($1, $2, $1, now())", [
        p.branchId,
        p.courierId,
      ]);
      await owner.query(
        `
        insert into pg_temp.shipment_events select $1,now(),kind,$2,$1
        from (values ('go_out'),('deliver')) steps(kind)`,
        [p.branchId, p.courierId],
      );
      await owner.query(
        `
        update pg_temp.merchant_dues set courier_id=$2,branch_id=$1,closing_id=$1,cash_at=now(), cash=10000
        where shipment_id=$1`,
        [p.branchId, p.courierId],
      );
    }
    const counts = async () => (await proveCustody(owner, plan)).map((p) => p.found);
    expect(await counts()).toEqual([2, 2]);
    await owner.query("update pg_temp.merchant_dues set closing_id=3-closing_id");
    expect(await counts()).toEqual([2, 0]);
    await owner.query(`update pg_temp.merchant_dues set closing_id=3-closing_id;
      update pg_temp.shipment_events set shipment_id=3-shipment_id where type='deliver'`);
    expect(await counts()).toEqual([0, 2]);
    await owner.query(`update pg_temp.shipment_events set shipment_id=3-shipment_id where type='deliver';
      insert into pg_temp.shipment_events select * from pg_temp.shipment_events where shipment_id=1 and type='go_out';
      update pg_temp.cash_closings set closed_at=null where id=2`);
    expect(await counts()).toEqual([1, 1]);
  } finally {
    await owner.query("rollback");
  }
});

test("لا تُحسب التجربة المصغّرة تسليماً شاملاً بسبب خيار مكتوب خطأ", () => {
  for (const command of ["pilot", "restore"] as const) {
    expect(pilotMode(command, [])).toBeUndefined();
    for (const mode of ["--full", "--all-delivered"]) expect(pilotMode(command, [mode])).toBe(mode);
    expect(() => pilotMode(command, ["--all-deliver"])).toThrow(`bench:${command}`);
    expect(() => pilotMode(command, ["--all-delivered", "--full"])).toThrow(`bench:${command}`);
  }
});
