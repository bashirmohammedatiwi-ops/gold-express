import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";

let w: BranchWork;
let caller: string;
let manager: string;
beforeAll(async () => {
  w = await createBranchWork();
  caller = await w.signIn(await w.addPerson("support", "branch", { branchId: w.basra.id }));
  manager = (await w.addPerson("branch_manager", "branch", { branchId: w.basra.id })).id;
});
afterAll(() => w.close());
const make = (over: object = {}) => ({
  kind: "road_closed",
  note: "طريق تجريبي مغلق",
  value: 0,
  branchId: null,
  courierId: null,
  merchantId: null,
  number: null,
  requestId: randomUUID(),
  ...over,
});
const submit = (body: object, cookie = caller) => w.call(cookie, "POST", "/api/cases", body);
test("معرّف البلاغ يُحجز قبل تشغيل آثار الشحنة ويطابق المرسل والحقول", async () => {
  const body = make({ kind: "duplicate_order", number: await w.stored() });
  const replies = await Promise.all([
    submit(body),
    submit({ ...body, requestId: body.requestId.toUpperCase() }),
  ]);
  const id = replies[0].json().id;
  expect(id).toBeGreaterThan(0);
  for (const r of replies) {
    expect(r.statusCode).toBe(201);
    expect(r.json()).toEqual({ id });
  }
  expect((await submit({ ...body, note: "بلاغ مختلف" })).statusCode).toBe(409);
  expect((await submit(body, w.cookies.admin)).statusCode).toBe(409);
  expect((await submit({ ...body, requestId: randomUUID() })).json()).toMatchObject({
    code: "already_reported",
    message: "توجد قضية مفتوحة من النوع نفسه لهذه الشحنة.",
  });
  const { rows } = await w.owner.query(
    "select count(*)::int as events from case_events where case_id=$1 and kind='opened'",
    [id],
  );
  expect(rows[0].events).toBe(1);
  expect(
    (
      await w.owner.query(
        "select entity_id from audit_log where action='case.opened' and entity_id=$1",
        [String(id)],
      )
    ).rows,
  ).toHaveLength(1);
});
test("الإيصال الخاص لا يفتح ملف الشكوى أو يكشف التدقيق للفرع", async () => {
  const body = make({ kind: "complaint", courierId: manager });
  const first = await submit(body);
  expect(first.statusCode).toBe(201);
  const { id } = first.json();
  expect(first.json()).toEqual({ id, restricted: true });
  expect((await submit(body)).json()).toEqual(first.json());
  expect((await w.call(caller, "GET", `/api/cases/${id}`)).statusCode).toBe(404);
  expect(
    (
      await w.owner.query(
        "select branch_id,region_id from audit_log where action='case.opened' and entity_id=$1",
        [String(id)],
      )
    ).rows,
  ).toEqual([{ branch_id: null, region_id: null }]);
});
test("رفض الحقول لا يحجز المعرّف، وتكرار بلاغ بلا شحنة لا يفتح سجلين", async () => {
  const body = make();
  expect((await submit({ ...body, number: "1234567890" })).statusCode).toBe(422);
  const [a, b] = await Promise.all([submit(body), submit(body)]);
  expect(a.statusCode).toBe(201);
  expect(a.json()).toEqual(b.json());
  expect((await submit({ ...body, value: 400 })).statusCode).toBe(409);
});
