/** ما ينتهي نفعه يُحذف حتى لا يكبر بلا حد، وما هو دليل أو ينتظر وقته يبقى */
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../test/branch-work.ts";
import { cleanUp } from "./cleanup.ts";

let w: BranchWork;
let old: number;
let fresh: number;

beforeAll(async () => {
  w = await createBranchWork();
});
afterAll(() => w.close());
beforeEach(async () => {
  await w.owner.query(
    "truncate delivery_places, delivery_codes, automatic_steps, scans, scan_sessions cascade",
  );
  [old, fresh] = [await idOf(await w.create()), await idOf(await w.create())];
  await w.owner.query(
    "update shipments set created_at = now() - interval '400 days' where id = $1",
    [old],
  );
});

const idOf = async (number: string): Promise<number> =>
  (await w.owner.query("select id from shipments where number = $1", [number])).rows[0].id;
const left = async (query: string) =>
  (await w.owner.query<{ what: string }>(query)).rows.map(({ what }) => what);

test("مكان التسليم وهاتف صاحبه يبقيان سنة", async () => {
  await w.owner.query(
    `insert into delivery_places (shipment_id, courier_id, at, phone, has_code)
     select s.id, $1, s.created_at + interval '1 day', s.recipient_phone, true from shipments s`,
    [w.people.courier.id],
  );
  await cleanUp(w.db);
  const kept = "select shipment_id as what from delivery_places where shipment_id in ($1, $2)";
  const { rows } = await w.owner.query(kept, [old, fresh]);
  expect(rows).toEqual([{ what: fresh }]);
});

test("رمز لم يكتبه أحد يُحذف بعد شهر، وما كُتب صحيحاً دليل يبقى", async () => {
  await w.owner.query(
    `insert into delivery_codes (shipment_id, courier_id, way, code_hash, issued_by,
       issued_by_name, expires_at, used_at)
     select $1, $2, 'customer', what, $2, 'مندوب', now() - age, used
     from (values ('قديم', interval '31 days', null::timestamptz),
       ('كُتب', interval '900 days', now() - interval '900 days'),
       ('أمس', interval '1 day', null)) t (what, age, used)`,
    [fresh, w.people.courier.id],
  );
  await cleanUp(w.db);
  expect(await left("select code_hash as what from delivery_codes order by id")).toEqual([
    "كُتب",
    "أمس",
  ]);
});

test("ما تم وحده يُحذف بعد نصف سنة، وما ينتظر وقته يبقى مهما طال", async () => {
  await w.owner.query(
    `insert into automatic_steps (shipment_id, action, due_at, created_at, closed_at, outcome)
     values ($1, 'retry', now(), now() - interval '181 days', now() - interval '181 days', 'done'),
       ($1, 'return', now() + interval '1 day', now() - interval '181 days', null, null),
       ($2, 'retry', now(), now() - interval '9 days', now() - interval '9 days', 'refused')`,
    [old, fresh],
  );
  await cleanUp(w.db);
  expect(
    await left("select action || shipment_id as what from automatic_steps order by id"),
  ).toEqual([`return${old}`, `retry${fresh}`]);
});

test("عمل المسح يُحذف مع آخر مسحاته، لا قبلها", async () => {
  await w.owner.query(
    `insert into scan_sessions (kind, branch_id, opened_by, opened_by_name, created_at, closed_at, subject)
     select 'receive', $1, $2, 'موظف', now() - age, now() - age, what
     from (values ('كله قديم', interval '100 days'), ('فيه مسحة أمس', interval '101 days'),
       ('جديد', interval '2 days')) t (what, age)`,
    [w.basra.id, w.people.courier.id],
  );
  await w.owner.query(
    `insert into scans (session_id, request_id, code, count, message, actor_id, at)
     select id, gen_random_uuid(), 'x', 1, 'تم', opened_by,
       case subject when 'فيه مسحة أمس' then now() - interval '1 day' else created_at end
     from scan_sessions`,
  );
  await cleanUp(w.db);
  expect(await left("select subject as what from scan_sessions order by id")).toEqual([
    "فيه مسحة أمس",
    "جديد",
  ]);
});
