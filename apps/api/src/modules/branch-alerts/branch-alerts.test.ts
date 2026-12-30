import type { BranchAlert } from "@dahab/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { putInBox, resetMoney } from "../../../test/money.ts";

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

test("نقد الفرع: فوق الحد، ويوم لم يُقفل، ونقل تأخر. ولا يراه من لا يعمل بالنقد", async () => {
  await resetMoney(w);
  await w.owner.query("update trips set arrived_at = now()");
  const cashier = await w.addPerson("accountant", "branch", { branchId: w.basra.id });
  const kinds = async (cookie: string) =>
    (await w.must<BranchAlert[]>(cookie, "GET", `/api/branch-alerts?branchId=${w.basra.id}`)).map(
      ({ kind }) => kind,
    );
  await putInBox(w, cashier.id, w.basra.id, 15_000_000);
  expect(await kinds(w.cookies.manager)).toEqual([]);
  await w.owner.query(
    `select post_entry('transfer_received', now() - interval '2 days', $1, null, null, null,
       'اختبار', null, $2::jsonb)`,
    [
      w.basra.id,
      JSON.stringify([
        { kind: "cash_box", branch_id: w.basra.id, user_id: cashier.id, amount: 1000 },
        { kind: "bank", amount: -1000 },
      ]),
    ],
  );
  await w.owner.query(
    `insert into cash_transfers (kind, branch_id, status, sender_id, sender_name, carrier_id,
       carrier_name, sent, sent_at)
     values ('remit', $1, 'sent', $2, 'محاسب', $3, 'سائق', 1000, now() - interval '25 hours')`,
    [w.basra.id, cashier.id, w.people.courier.id],
  );
  await w.owner.query(
    `insert into payouts (merchant_id, merchant_name, branch_id, amount, line_count, due_at, method,
       status, prepared_by, prepared_by_name, carrier_id, carrier_name, out_at)
     values ($1, 'متجر ليان', $2, 45000, 1, now(), 'sent', 'out', $3, 'محاسب', $4, 'سائق',
       now() - interval '25 hours')`,
    [w.shop, w.basra.id, cashier.id, w.people.courier.id],
  );
  const money = ["branch_day_open", "cash_over_limit", "late_transfers", "late_payouts"];
  expect(await kinds(w.cookies.manager)).toEqual(money);
  expect(await kinds(await w.signIn(cashier))).toEqual(money);
  expect(await kinds(w.cookies.store)).toEqual([]);
});

test("تنبيه الخطر يسبق الأقدم ولا يقرأه المخزن أو فرع آخر أو حساب تبدل", async () => {
  const { manager, store, mosulManager } = w.cookies;
  const courier = w.people.courier;
  await w.owner.query(
    `insert into courier_reports(request_id,kind,courier_id,courier_name,branch_id,number,happened_at)
 select gen_random_uuid(),'lost',$1,'قديم',$2,i::text,now() from generate_series(1,7) as series(i)`,
    [courier.id, w.basra.id],
  );
  await w.owner.query(
    `insert into courier_reports(request_id,kind,courier_id,courier_name,branch_id,happened_at)
 values(gen_random_uuid(),'danger',$1,'طارئ',$2,now())`,
    [courier.id, w.basra.id],
  );
  const url = `/api/branch-alerts?branchId=${w.basra.id}`;
  const userId = (await w.must<{ user: { id: string } }>(manager, "GET", "/api/auth/me")).user.id;
  const read = (cookie: string, id: string) =>
    w.app.inject({
      method: "GET",
      url,
      headers: { "x-expected-user-id": id },
      cookies: { dahab_session: cookie },
    });
  const result = await read(manager, userId);
  expect(result.statusCode).toBe(200);
  expect(result.headers["cache-control"]).toContain("no-store");
  const alert = result.json<BranchAlert[]>().find((a) => a.kind === "courier_reports");
  expect(alert?.count).toBe(8);
  expect(alert?.first[0]?.label).toContain("طارئ");
  expect(
    (await w.must<BranchAlert[]>(store, "GET", url)).some((a) => a.kind === "courier_reports"),
  ).toBe(false);
  expect((await read(store, userId)).statusCode).toBe(409);
  expect((await w.call(mosulManager, "GET", url)).statusCode).toBe(404);
});
