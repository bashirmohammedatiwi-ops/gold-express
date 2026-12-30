import { Client } from "pg";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { prove } from "../bench/rush/proof.ts";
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
