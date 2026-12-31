import { randomUUID } from "node:crypto";
import { type CourierResultAnswer, INITIAL_WORK_RULES } from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { balances, resetMoney } from "../../../test/money.ts";
import { actorOf } from "../../../test/world.ts";
import { commissionOf } from "./pay-levels.ts";

let w: BranchWork;
beforeAll(async () => {
  w = await createBranchWork();
});
beforeEach(() => resetMoney(w));
afterAll(() => w.close());

const setRates = () =>
  w.owner.query(
    `insert into work_rules (branch_id, rules, courier_rates) values
       (null, '{"courierCommission":1500}', '[]'),
       ($1, '{"courierCommission":1750}', '[{"governorate":"basra","isCenter":true,"fee":2500}]'),
       ($2, '{"courierCommission":3500}', '[]')`,
    [w.basra.id, w.najaf.id],
  );

test("قراءة واحدة للعمولة حتى بلا إعدادات، ولا يرث المندوب أرقام فرع لا يراه", async () => {
  const actor = actorOf("courier", w.people.courier.id, {
    branchId: w.basra.id,
    branchRegionId: w.south.id,
  });
  const read = (currentBranchId: number, areaId: number | null) =>
    w.db.asActor(actor, async (tx) => {
      const reads = vi.spyOn(tx, "select");
      try {
        const fee = await commissionOf(tx, actor.id, {
          currentBranchId,
          governorate: "basra",
          areaId,
        });
        expect(reads).toHaveBeenCalledTimes(1);
        return fee;
      } finally {
        reads.mockRestore();
      }
    });
  expect(await read(w.basra.id, null)).toBe(INITIAL_WORK_RULES.courierCommission);
  await setRates();
  expect(await read(w.basra.id, w.areas.ashar)).toBe(2500);
  expect(await read(w.basra.id, null)).toBe(1750);
  expect(await read(w.najaf.id, null)).toBe(1500);
  await w.db.asSystem(async (tx) => {
    expect(
      await commissionOf(tx, actor.id, {
        currentBranchId: w.najaf.id,
        governorate: "najaf",
        areaId: null,
      }),
    ).toBe(3500);
  });
});

test("التسليم من الهاتف يحفظ عمولة المركز مرة واحدة ولو تغير أجر المندوب قبل إعادة الإرسال", async () => {
  await setRates();
  const number = await w.stored();
  await w.goOut(w.people.courier, number);
  await w.accept(w.people.courier);
  await w.proveDoor(number);
  const at = new Date().toISOString();
  const result = {
    number,
    requestId: randomUUID(),
    at,
    knownAt: at,
    result: "deliver",
    collected: 50_000,
  };
  const submit = async () => {
    const reply = await w.must<CourierResultAnswer[]>(
      w.cookies.courier,
      "POST",
      "/api/courier-app/results",
      {
        sentAt: new Date().toISOString(),
        results: [result],
      },
    );
    expect(reply).toMatchObject([{ outcome: "saved" }]);
    expect(await balances(w)).toMatchObject({
      courier_cash: 50_000,
      merchant_due: 45_000,
      courier_commission: 2500,
    });
  };
  await submit();
  await w.owner.query(
    "insert into courier_setups (courier_id, commission) values ($1, 0) on conflict (courier_id) do update set commission = 0",
    [w.people.courier.id],
  );
  await submit();
  await w.db.asSystem(async (tx) => {
    expect(
      await commissionOf(tx, w.people.courier.id, {
        currentBranchId: w.basra.id,
        governorate: "basra",
        areaId: w.areas.ashar,
      }),
    ).toBe(0);
  });
});
