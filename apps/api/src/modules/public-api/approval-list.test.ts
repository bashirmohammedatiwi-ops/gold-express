import type { ApiShipmentList } from "@dahab/shared";
import { Client } from "pg";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { type ApiWorld, createApiWorld } from "../../../test/api-world.ts";

let a: ApiWorld;
beforeAll(async () => {
  a = await createApiWorld();
});
afterAll(() => a.b.close());

test("قائمة واحدة بحدّين للاستلام تقارن كل شحنة بأعلى موافقة لها في قراءة واحدة", async () => {
  const { b } = a;
  const { secret } = await a.newKey();
  const make = () => b.create({ codAmount: 1_500_000, declaredValue: 1_500_000 });
  const [approved, raised, refused, other, pending] = [
    await make(),
    await make(),
    await make(),
    await make(),
    await make(),
  ];
  await b.owner.query(
    "update shipments set origin_branch_id=$1, current_branch_id=$1 where number=$2",
    [b.basra.id, other],
  );
  await b.owner.query(
    `insert into work_rules (branch_id, rules, days_off)
    values ($1, '{"approveFrom": 1500000}', '{}'), ($2, '{"approveFrom": 1000000}', '{}')`,
    [b.basra.id, b.najaf.id],
  );
  const driver = b.people.najafDriver;
  const { id } = await b.must<{ id: number }>(await b.signIn(driver), "POST", "/api/handovers", {
    merchantId: b.shop,
    storeId: null,
  });
  const answer = (number: string, value: number, result: string) =>
    b.owner.query(
      `insert into pickup_checks
       (shipment_id, handover_id, asked_by, asked_by_name, kind, value, is_open, answer, answered_at)
     select id, $2, $3, 'مندوب', 'value', $4, false, $5, now() from shipments where number=$1`,
      [number, id, driver.id, value, result],
    );
  await answer(approved, 1_500_000, "agreed");
  await answer(approved, 1_250_000, "agreed");
  await answer(raised, 1_250_000, "agreed");
  await answer(refused, 1_500_000, "refused");

  const spy = vi.spyOn(Client.prototype, "query");
  try {
    const res = await a.call<ApiShipmentList>("GET", "shipments", undefined, secret);
    expect(res.status).toBe(200);
    expect(res.body.items.map((s) => [s.number, s.pending_approval])).toEqual([
      [pending, true],
      [other, false],
      [refused, true],
      [raised, true],
      [approved, false],
    ]);
    const reads = spy.mock.calls.filter(([q]) => {
      const cmd: unknown = q;
      return (
        cmd &&
        typeof cmd === "object" &&
        "text" in cmd &&
        typeof cmd.text === "string" &&
        /from "pickup_checks"/i.test(cmd.text)
      );
    });
    expect(reads).toHaveLength(1);
  } finally {
    spy.mockRestore();
  }
});
