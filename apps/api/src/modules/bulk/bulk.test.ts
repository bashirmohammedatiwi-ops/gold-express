import { randomUUID } from "node:crypto";
import { ASSIGN_QUESTIONS, type BulkResult } from "@dahab/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type BranchWork, createBranchWork, inDays } from "../../../test/branch-work.ts";

let w: BranchWork;
let supervisor: string;
let manager: string;

beforeAll(async () => {
  w = await createBranchWork();
  ({ supervisor, manager } = w.cookies);
});
afterAll(() => w.close());

const PREVIEW = "/api/shipments/bulk/preview";
const EXECUTE = "/api/shipments/bulk";
const listed = (numbers: string[]) =>
  numbers.map((number) => ({ number, requestId: randomUUID() }));
const bulk = (cookie: string, url: string, body: object) =>
  w.must<BulkResult>(cookie, "POST", url, body);
const outcomes = ({ items }: BulkResult) => items.map(({ outcome, code }) => code ?? outcome);
const plannedFor = async (number: string) =>
  (
    await w.owner.query<{ id: string | null }>(
      "select planned_courier_id as id from shipments where number = $1",
      [number],
    )
  ).rows[0]?.id;
const setUp = (courierId: string, load: number | null) =>
  w.must(supervisor, "PUT", `/api/couriers/${courierId}/setup`, { load, areaIds: [] });

test("المعاينة تقول ما سيحدث ولا تغيّر شيئاً، والتنفيذ يفعله، وتكراره لا يفعله مرتين", async () => {
  const [ready, late, gone] = [await w.stored(), await w.stored(), await w.create()];
  await w.owner.query("update shipments set postponed_to = $1 where number = $2", [
    inDays(3),
    late,
  ]);
  const body = {
    action: "assign",
    courierId: w.people.courier.id,
    items: listed([ready, late, gone, "9999999999"]),
  };
  const before = await bulk(supervisor, PREVIEW, body);
  expect(outcomes(before)).toEqual(["changes", "before_its_date", "other_branch", "not_found"]);
  expect(before.courier).toMatchObject({ before: 0, after: 1 });
  expect(await plannedFor(ready)).toBeNull();

  expect(await bulk(supervisor, EXECUTE, body)).toEqual(before);
  expect(await plannedFor(ready)).toBe(w.people.courier.id);
  expect(outcomes(await bulk(supervisor, EXECUTE, body))[0]).toBe("changes");
  const { rows } = await w.owner.query(
    `select 1 from audit_log where action = 'courier.assigned' and after->>'shipment' = $1`,
    [ready],
  );
  expect(rows).toHaveLength(1);
  // طلب جديد على ما وُزع عليه: لا يتكرر، ويقول لماذا
  const again = { ...body, items: listed([ready]) };
  expect(outcomes(await bulk(supervisor, EXECUTE, again))).toEqual(["already_his"]);
});

test("ما فوق حمولته أو مع مندوب آخر ينتظر موافقة من يوزع، وباقي القائمة يمضي", async () => {
  const { courier, courier2 } = w.people;
  await setUp(courier2.id, 2);
  const numbers = [await w.stored(), await w.stored(), await w.stored()];
  const [elsewhere] = numbers;
  const move = { action: "assign", items: listed(numbers) };
  await bulk(supervisor, EXECUTE, {
    action: "assign",
    courierId: courier.id,
    items: listed([elsewhere ?? ""]),
  });
  const to2 = { ...move, courierId: courier2.id };
  expect(outcomes(await bulk(supervisor, PREVIEW, to2))).toEqual([
    "planned_elsewhere",
    "changes",
    "changes",
  ]);
  const accepted = { ...to2, accepted: ["planned_elsewhere"] };
  const seen = await bulk(supervisor, PREVIEW, accepted);
  expect(outcomes(seen)).toEqual(["changes", "changes", "over_load"]);
  expect(outcomes(await bulk(supervisor, EXECUTE, accepted))).toEqual(outcomes(seen));
  // إعادة ما بقي وحده بعد الموافقة
  const rest = { ...accepted, items: to2.items.slice(2), accepted: ["over_load"] };
  expect(outcomes(await bulk(supervisor, EXECUTE, rest))).toEqual(["changes"]);
  await setUp(courier2.id, null);
});

test("حد النقد يُسأل عنه كما كان قبل القائمة، فلا تكشف معاينة بعد معاينة ما معه", async () => {
  const id = w.people.courier.id;
  const url = `/api/couriers/${id}/pay`;
  const pay = { commission: null, takesAtClosing: true };
  const big = await w.stored({ codAmount: 900_000 });
  const body = { action: "assign", courierId: id, items: listed([big]) };
  try {
    await w.must(manager, "PUT", url, { ...pay, cashLimit: 200_000 });
    const initial = await bulk(supervisor, PREVIEW, body);
    expect(outcomes(initial)).toEqual(["changes"]);
    await w.must(manager, "PUT", url, { ...pay, cashLimit: 0 });
    const full = await bulk(supervisor, PREVIEW, body);
    // قد يظهر 900 داخل المعرّف العشوائي. نتحقق من الحقول والرسالة والحمولة نفسها.
    expect(full).toEqual({
      items: [
        { number: big, outcome: "waits", code: "cash_full", message: ASSIGN_QUESTIONS.cash_full },
      ],
      courier: {
        courierId: id,
        courierName: initial.courier?.courierName,
        load: initial.courier?.load,
        before: initial.courier?.before,
        after: initial.courier?.before,
      },
    });
  } finally {
    await w.must(manager, "PUT", url, { ...pay, cashLimit: null });
  }
});

test("المجاز والمتوقف لا يُسند إليهما، ولا يوزع من ليس من عمله ولا من فرع آخر", async () => {
  const number = await w.stored();
  const { courier, courier2 } = w.people;
  const body = { action: "assign", courierId: courier.id, items: listed([number]) };
  expect((await w.call(w.cookies.store, "POST", EXECUTE, body)).statusCode).toBe(403);
  expect((await w.call(w.cookies.mosulManager, "POST", EXECUTE, body)).statusCode).toBe(404);
  expect((await w.call(supervisor, "POST", EXECUTE, { ...body, day: inDays(-1) })).statusCode).toBe(
    422,
  );
  const leave = { from: inDays(0), to: inDays(0), note: null };
  const { id } = await w.must<{ id: number }>(
    supervisor,
    "POST",
    `/api/couriers/${courier2.id}/leaves`,
    leave,
  );
  const refused = await w.call(supervisor, "POST", EXECUTE, { ...body, courierId: courier2.id });
  expect(refused.json().fields).toHaveProperty("courierId");
  await w.must(supervisor, "DELETE", `/api/courier-leaves/${id}`);
  expect(await plannedFor(number)).toBeNull();
});

test("مشرفان معاً: كل شحنة لواحد منهما، والثاني يُسأل قبل أن ينقلها", async () => {
  const numbers = [await w.stored(), await w.stored()];
  const [first, second] = await Promise.all(
    [w.people.courier.id, w.people.courier2.id].map((courierId, i) =>
      bulk(i === 0 ? supervisor : manager, EXECUTE, {
        action: "assign",
        courierId,
        items: listed(numbers),
      }),
    ),
  );
  for (const i of [0, 1]) {
    expect([first, second].map((result) => result && outcomes(result)[i]).sort()).toEqual([
      "changes",
      "planned_elsewhere",
    ]);
  }
});

test("إلغاء الجديدة وإرجاع الراجع وإعادة إرساله، بقواعد كل عملية وصلاحيتها", async () => {
  const [fresh, stored] = [await w.create(), await w.stored()];
  const cancel = { action: "cancel", items: listed([fresh, stored]) };
  const missingNote = await w.call(w.cookies.admin, "POST", EXECUTE, cancel);
  expect(outcomes(await bulk(w.cookies.admin, PREVIEW, cancel))).toEqual([
    "changes",
    "wrong_status",
  ]);
  expect(missingNote.json().fields).toHaveProperty("note");
  const note = "طلبها التاجر";
  expect((await w.call(w.cookies.witness, "POST", PREVIEW, { ...cancel, note })).statusCode).toBe(
    403,
  );
  expect(outcomes(await bulk(w.cookies.admin, EXECUTE, { ...cancel, note }))).toEqual([
    "changes",
    "wrong_status",
  ]);
  expect((await w.get(fresh)).status).toBe("cancelled");

  // بلا جواب من أحد: تنتظر اتصالاً، ولا يكفي أن يوافق من ينفذ
  const back = { action: "confirm_return", note, items: listed([stored]) };
  const [waiting] = (await bulk(manager, EXECUTE, back)).items;
  expect(waiting).toMatchObject({ outcome: "waits", code: "needs_answer" });
  await w.confirmReturn(manager, stored);
  expect((await w.get(stored)).direction).toBe("return");
  const resend = { action: "resend", note, items: listed([stored]) };
  expect(outcomes(await bulk(manager, PREVIEW, resend))).toEqual(["changes"]);
  expect((await w.get(stored)).direction).toBe("return");
  expect(outcomes(await bulk(manager, EXECUTE, resend))).toEqual(["changes"]);
  expect((await w.get(stored)).direction).toBe("forward");
});

test("لا تتكرر شحنة في القائمة، ولا تزيد على مئة", async () => {
  const number = await w.stored();
  const send = (items: object[]) =>
    w.call(supervisor, "POST", PREVIEW, {
      action: "assign",
      courierId: w.people.courier.id,
      items,
    });
  expect((await send(listed([number, number]))).statusCode).toBe(422);
  const many = Array.from({ length: 101 }, (_, i) => String(1_000_000_000 + i));
  expect((await send(listed(many))).statusCode).toBe(422);
});

test("المسحة قبل الإسناد تعرف الشحنة وتقول ما يمنعها، ولا تسندها حتى تُعتمد", async () => {
  const { courier, courier2 } = w.people;
  const [ready, back] = [await w.stored({ reference: "R-77" }), await w.create()];
  const pick = (code: string, over: object = {}, cookie = supervisor) =>
    w.call(cookie, "POST", "/api/dispatch/pick", {
      courierId: courier.id,
      day: inDays(0),
      code,
      picked: 0,
      ...over,
    });
  // وصل التاجر أيضاً يدل عليها
  expect((await pick("R-77")).json()).toMatchObject({ number: ready, answer: "picked" });
  expect((await pick(back)).json()).toMatchObject({ answer: "refused" });
  expect((await pick("لا شيء")).json()).toMatchObject({ number: null, answer: "refused" });
  await setUp(courier.id, 5);
  expect((await pick(ready, { picked: 5 })).json()).toMatchObject({
    answer: "asks",
    message: "فوق حمولة المندوب",
  });
  await setUp(courier.id, null);
  expect(await plannedFor(ready)).toBeNull();
  await bulk(supervisor, EXECUTE, {
    action: "assign",
    courierId: courier2.id,
    items: listed([ready]),
  });
  expect((await pick(ready)).json()).toMatchObject({ answer: "asks" });
  expect((await pick(ready, {}, w.cookies.store)).statusCode).toBe(403);
  expect((await pick(ready, {}, w.cookies.mosulManager)).statusCode).toBe(404);
});

test("إعادة إسناد نجح سابقاً لا تستهلك الحمولة المتبقية لشحنة جديدة", async () => {
  const courier = await w.addPerson("courier", "branch", { branchId: w.basra.id });
  await setUp(courier.id, 2);
  const numbers = [await w.stored(), await w.stored(), await w.stored()];
  const body = { action: "assign", courierId: courier.id, items: listed(numbers) };
  const first = await bulk(supervisor, EXECUTE, { ...body, items: body.items.slice(0, 1) });
  expect(first.courier).toMatchObject({ before: 0, after: 1, load: 2 });
  // نجح أول إسناد ثم انقطع الاتصال. تُعاد القائمة بالأرقام نفسها.
  const preview = await bulk(supervisor, PREVIEW, body);
  expect(outcomes(preview)).toEqual(["changes", "changes", "over_load"]);
  expect(preview.courier).toMatchObject({ before: 1, after: 2 });
  const assignments = async () => {
    const current = [];
    for (const number of numbers) current.push(await plannedFor(number));
    return current;
  };
  expect(await assignments()).toEqual([courier.id, null, null]);
  expect(await bulk(supervisor, EXECUTE, body)).toEqual(preview);
  const repeated = await bulk(supervisor, EXECUTE, body);
  expect(outcomes(repeated)).toEqual(outcomes(preview));
  expect(repeated.courier).toMatchObject({ before: 2, after: 2 });
  expect(await assignments()).toEqual([courier.id, courier.id, null]);
});

test("تبديل الموظف في الفرع نفسه يوقف المسح والمعاينة والإسناد قبل تنفيذ أي شحنة", async () => {
  const { user } = await w.must<{ user: { id: string } }>(supervisor, "GET", "/api/auth/me");
  const courier = await w.addPerson("courier", "branch", { branchId: w.basra.id });
  const first = await w.stored();
  const second = await w.stored();
  const target = { courierId: courier.id, day: inDays(0), expectedUserId: user.id };
  const pick = (cookie: string) =>
    w.call(cookie, "POST", "/api/dispatch/pick", {
      ...target,
      code: first,
      picked: 0,
    });
  const stalePick = await pick(manager);
  expect(stalePick.statusCode).toBe(409);
  expect(stalePick.json()).toMatchObject({ code: "work_changed" });
  expect((await pick(supervisor)).json()).toMatchObject({ number: first, answer: "picked" });

  const body = { ...target, action: "assign", items: listed([first, second]) };
  const preview = await bulk(supervisor, PREVIEW, body);
  expect(outcomes(preview)).toEqual(["changes", "changes"]);
  for (const path of [PREVIEW, EXECUTE]) {
    const changed = await w.call(manager, "POST", path, body);
    expect(changed.statusCode).toBe(409);
    expect(changed.json()).toMatchObject({ code: "work_changed" });
  }
  for (const { number } of body.items) expect(await plannedFor(number)).toBeNull();
  // بقيت أرقام العمليات صالحة للموظف الأصلي حتى بعد محاولة الحساب الثاني.
  expect(await bulk(supervisor, EXECUTE, body)).toEqual(preview);
  for (const { number } of body.items) expect(await plannedFor(number)).toBe(courier.id);
  expect((await w.call(manager, "POST", EXECUTE, body)).statusCode).toBe(409);
});

test("التحقق بعد انقطاع الرد يعيد أرقام الإسناد المنفذ فقط وبترتيب الاختيار دون إعادة التنفيذ", async () => {
  const path = "/api/dispatch/pick-status";
  const userId = async (cookie: string) =>
    (await w.must<{ user: { id: string } }>(cookie, "GET", "/api/auth/me")).user.id;
  const expectedUserId = await userId(supervisor);
  const courier = await w.addPerson("courier", "branch", { branchId: w.basra.id });
  await setUp(courier.id, 5);
  const a = { number: await w.stored(), requestId: randomUUID() };
  const b = { number: await w.stored(), requestId: randomUUID() };
  const skipped = { number: await w.stored(), requestId: randomUUID() };
  const body = { expectedUserId, courierId: courier.id, day: inDays(0), items: [b, skipped, a] };
  const assign = { ...body, action: "assign", items: [a, b] };
  const status = (over: object = {}, cookie = supervisor) =>
    w.must(cookie, "POST", path, { ...body, ...over });
  expect(outcomes(await bulk(supervisor, PREVIEW, assign))).toEqual(["changes", "changes"]);
  expect(await status()).toEqual({ confirmed: [] });
  expect(outcomes(await bulk(supervisor, EXECUTE, assign))).toEqual(["changes", "changes"]);
  expect(await status()).toEqual({ confirmed: [b.number, a.number] });
  expect(
    await status({
      items: [
        { ...a, requestId: b.requestId },
        { ...b, requestId: a.requestId },
      ],
    }),
  ).toEqual({ confirmed: [] });
  expect(await status({ expectedUserId: await userId(manager) }, manager)).toEqual({
    confirmed: [],
  });
  expect(await status({ courierId: w.people.courier.id })).toEqual({ confirmed: [] });
  expect(await plannedFor(skipped.number)).toBeNull();
  const otherId = randomUUID();
  await w.owner.query(
    "insert into processed_requests (id, actor_id, operation, shipment_id) select $1, $2, 'create', id from shipments where number=$3",
    [otherId, expectedUserId, a.number],
  );
  expect(await status({ items: [{ ...a, requestId: otherId }] })).toEqual({ confirmed: [] });
  const audit = await w.owner.query(
    "select 1 from audit_log where action = 'courier.assigned' and after->>'shipment' = any($1::text[])",
    [[a.number, b.number, skipped.number]],
  );
  expect(audit.rows).toHaveLength(2);

  const switched = await w.call(manager, "POST", path, body);
  expect(switched.statusCode).toBe(409);
  expect(switched.json()).toMatchObject({ code: "work_changed" });
  expect((await w.call(w.cookies.store, "POST", path, body)).statusCode).toBe(403);
  const code = async (over: object) =>
    (await w.call(supervisor, "POST", path, { ...body, ...over })).statusCode;
  expect(await code({ courierId: w.people.najafDriver.id })).toBe(404);
  expect(await code({ expectedUserId: undefined })).toBe(422);
  expect(await code({ day: inDays(-1) })).toBe(422);
  expect(await code({ items: [a, a] })).toBe(422);
  expect(await code({ items: [a, { ...b, requestId: a.requestId.toUpperCase() }] })).toBe(422);
  expect(await code({ items: listed(Array.from({ length: 101 }, (_, i) => String(i))) })).toBe(422);

  const moved = await bulk(supervisor, EXECUTE, {
    action: "assign",
    courierId: w.people.courier.id,
    items: listed([a.number]),
    accepted: ["planned_elsewhere", "over_load"],
  });
  expect(outcomes(moved)).toEqual(["changes"]);
  expect(await status()).toEqual({ confirmed: [b.number] });
  // الوجهة ما زالت في فرع المشرف، لكن الشحنة لم تعد عنده.
  await w.owner.query("update shipments set current_branch_id=$1 where number=$2", [
    w.najaf.id,
    b.number,
  ]);
  expect(await status()).toEqual({ confirmed: [] });
});

test("تنفيذ الجاهز وحده يستبعد ما أصبح مؤهلاً لاحقاً ويعيد فحص ما تغيّر قبل الاعتماد", async () => {
  const branch = { branchId: w.basra.id };
  const target = await w.addPerson("courier", "branch", branch);
  const other = await w.addPerson("courier", "branch", branch);
  await setUp(target.id, 2);
  const stable = await w.stored();
  const changed = await w.stored();
  const excluded = await w.stored();
  const body = {
    action: "assign",
    courierId: target.id,
    items: listed([stable, changed, excluded]),
  };
  const preview = await bulk(supervisor, PREVIEW, body);
  expect(outcomes(preview)).toEqual(["changes", "changes", "over_load"]);
  const ready = body.items.filter((_, index) => preview.items[index]?.outcome === "changes");
  expect(ready.map(({ number }) => number)).toEqual([stable, changed]);

  // زادت الحمولة، وأسند زميله الشحنة الثانية إلى مندوب آخر أثناء قراءة المعاينة.
  await setUp(target.id, 3);
  const moved = await bulk(manager, EXECUTE, {
    action: "assign",
    courierId: other.id,
    items: listed([changed]),
  });
  expect(outcomes(moved)).toEqual(["changes"]);
  expect(outcomes(await bulk(supervisor, PREVIEW, body))).toEqual([
    "changes",
    "planned_elsewhere",
    "changes",
  ]);

  const result = await bulk(supervisor, EXECUTE, { ...body, items: ready });
  expect(result.items).toMatchObject([
    { number: stable, outcome: "changes" },
    { number: changed, outcome: "waits", code: "planned_elsewhere" },
  ]);
  expect(result.courier).toMatchObject({ before: 0, after: 1, load: 3 });
  expect(await plannedFor(stable)).toBe(target.id);
  expect(await plannedFor(changed)).toBe(other.id);
  expect(await plannedFor(excluded)).toBeNull();
  const { rows } = await w.owner.query(
    "select id from processed_requests where id = any($1::uuid[])",
    [body.items.map(({ requestId }) => requestId)],
  );
  expect(rows).toEqual([{ id: body.items[0]?.requestId }]);
});
