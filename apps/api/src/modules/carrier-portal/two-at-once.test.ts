/** موظفان في شركة التوصيل يعملان معاً على الطلبات نفسها */
import { afterAll, beforeAll, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { handTo } from "../../../test/carrier.ts";
import { type CarrierDevice, createCarrierPortal } from "../../../test/carrier-portal.ts";
import { createMerchantApp } from "../../../test/merchant-app.ts";

let b: BranchWork;
let ours: { id: number; boss: CarrierDevice };
beforeAll(async () => {
  b = await createBranchWork();
  ours = await createCarrierPortal(b, createMerchantApp(b)).company("07821110001");
  await b.owner.query("update carriers set debt_ceiling = 100000000 where merchant_id = $1", [
    ours.id,
  ]);
});
afterAll(() => b.close());

/** طردان من كل طلب، ورقم كل طلب رقم طرده الأول */
async function twoOrders() {
  const [one, two, oneMore, twoMore] = [
    await b.stored(),
    await b.stored(),
    await b.stored(),
    await b.stored(),
  ];
  for (const order of [
    [one, oneMore],
    [two, twoMore],
  ]) {
    await b.owner.query(
      `update shipments set order_number = $1, parcel_count = 2,
         parcel_no = case when number = $1 then 1 else 2 end
       where number = any($2)`,
      [order[0], order],
    );
  }
  return { all: [one, two, oneMore, twoMore], first: [one, twoMore], second: [two, oneMore] };
}

test("يؤكدان معاً طروداً من طلبين نفسهما: لا يتعطل أحدهما على الآخر", async () => {
  for (let round = 0; round < 12; round++) {
    const { all, first, second } = await twoOrders();
    await handTo(b, ours.id, ...all);
    const receive = (numbers: string[]) => ours.boss.call("POST", "parcels/receive", { numbers });
    for (const { statusCode, body } of await Promise.all([receive(first), receive(second)])) {
      expect(statusCode, body).toBe(200);
    }
    const { rows } = await b.owner.query(
      "select count(*)::int as held from shipments where number = any($1) and carrier_id = $2",
      [all, ours.id],
    );
    expect(rows[0].held).toBe(4);
  }
});
