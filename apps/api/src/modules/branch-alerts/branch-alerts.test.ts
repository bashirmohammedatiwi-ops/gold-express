import type { BranchAlert } from "@dahab/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";

let w: BranchWork;
beforeAll(async () => {
  w = await createBranchWork();
});
afterAll(() => w.close());

const alerts = async () =>
  Object.fromEntries(
    (
      await w.must<BranchAlert[]>(
        w.cookies.manager,
        "GET",
        `/api/branch-alerts?branchId=${w.basra.id}`,
      )
    ).map(({ kind, count, first }) => [kind, { count, id: first[0]?.id }]),
  );

test("كل تنبيه يظهر من حاله، ويختفي عندما يُحل", async () => {
  expect(await alerts()).toEqual({});
  const { courier, najafDriver } = w.people;
  const [idle, unclear, held] = [
    await w.stored(),
    await w.stored({ areaId: null }),
    await w.stored(),
  ];
  await w.owner.query(
    "update shipments set status_changed_at = now() - interval '30 hours' where number = $1",
    [idle],
  );
  await w.goOut(courier, held);
  await w.mustAct(w.cookies.courier, held, "not_reached");
  await w.passDays(3);
  await w.owner.query("update shipments set not_reached_days = 2 where number = $1", [held]);
  const { rows } = await w.owner.query<{ id: number }>(
    `insert into trips (from_branch_id, to_branch_id, driver_id, driver_name, status, expected_at,
       left_at, opened_by)
     values ($1, $2, $3, 'سائق', 'on_road', now() - interval '7 hours', now(), $3) returning id`,
    [w.najaf.id, w.basra.id, najafDriver.id],
  );
  expect(await alerts()).toEqual({
    day_not_closed: { count: 1, id: courier.id },
    late_trips: { count: 1, id: String(rows[0]?.id) },
    kept_long: { count: 1, id: held },
    not_reached: { count: 1, id: held },
    idle: { count: 2, id: idle },
    no_area: { count: 1, id: unclear },
  });
  await w.owner.query(
    "update trips set status = 'arrived', arrived_at = now() - interval '4 hours'",
  );
  await w.mustAct(w.cookies.store, held, "back_to_warehouse");
  expect(await alerts()).toMatchObject({ unmatched_trips: { count: 1 } });
  expect(await alerts()).not.toHaveProperty("kept_long");
  const elsewhere = `/api/branch-alerts?branchId=${w.basra.id}`;
  expect((await w.call(w.cookies.mosulManager, "GET", elsewhere)).statusCode).toBe(404);
});
