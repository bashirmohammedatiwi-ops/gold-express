import { randomUUID } from "node:crypto";
import {
  addDays,
  type FollowUp,
  type FollowUpBoard,
  isoDayOf,
  type NextFollowUp,
  type Shipment,
} from "@dahab/shared";
import readXlsx from "read-excel-file/node";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";

let w: BranchWork;
let support: string;
let support2: string;
let najafSupport: string;
const today = isoDayOf(new Date());

beforeAll(async () => {
  w = await createBranchWork();
  const add = async (branchId: number) =>
    w.signIn(await w.addPerson("support", "branch", { branchId }));
  support = await add(w.basra.id);
  support2 = await add(w.basra.id);
  najafSupport = await add(w.najaf.id);
  // الدوام طول اليوم، فلا يغيّر وقت تشغيل الاختبار نتيجته
  await w.owner.query(
    `insert into work_rules (branch_id, rules) values (null, '{"opensAt": 0, "closesAt": 24}')`,
  );
});
afterAll(() => w.close());
beforeEach(() =>
  w.owner.query(
    "update follow_ups set closed_at = now(), outcome = 'stopped', holder_id = null, holder_name = null, held_until = null where closed_at is null",
  ),
);

const list = async (cookie = support, query = "") =>
  (await w.must<{ items: FollowUp[] }>(cookie, "GET", `/api/follow-ups${query}`)).items;
const mine = (cookie = support) => w.must<NextFollowUp>(cookie, "GET", "/api/follow-ups/mine");
const next = (cookie = support) => w.must<NextFollowUp>(cookie, "POST", "/api/follow-ups/next");
const taskOf = async (number: string) => {
  const task = (await list()).find((one) => one.number === number);
  if (!task) throw new Error(`no follow-up for ${number}`);
  return task;
};
const call = (number: string, party: string, result: string, over: object = {}, cookie = support) =>
  w.call(cookie, "POST", `/api/shipments/${number}/calls`, {
    requestId: randomUUID(),
    party,
    result,
    postponedTo: null,
    phone: null,
    note: null,
    ...over,
  });
const mustCall = async (...args: Parameters<typeof call>) => {
  const res = await call(...args);
  if (res.statusCode !== 200) throw new Error(res.body);
};
/** خرجت مع المندوب ولم تُسلَّم */
const failed = async (reason = "no_answer", over: object = {}) => {
  const number = await w.stored(over);
  await w.goOut(w.people.courier, number);
  await w.mustAct(w.cookies.courier, number, "fail_attempt", { reason });
  return number;
};
/** مضى وقت الانتظار بعد آخر اتصال */
const later = () =>
  w.owner.query(`update follow_ups set next_at = now() - interval '1 minute',
    unanswered_at = unanswered_at - interval '3 hours' where closed_at is null`);
const visits = (number: string, attempts: number) =>
  w.owner.query("update shipments set attempts = $1 where number = $2", [attempts, number]);

describe("ما يفتح المتابعة", () => {
  test("زيارة فشلت تفتح مهمة واحدة، والتي بعدها تجددها", async () => {
    const number = await failed("no_answer");
    expect(await taskOf(number)).toMatchObject({ kind: "no_answer", party: "customer" });
    await w.mustAct(w.cookies.courier, number, "fail_attempt", { reason: "address_problem" });
    expect(await list()).toMatchObject([{ kind: "address", attempts: 1 }]);
  });

  test("ما له قضية أو أوقفه التاجر لا يُتصل به", async () => {
    await failed("wrong_content");
    await failed("stopped_by_merchant");
    expect(await list()).toEqual([]);
  });

  test("العالية القيمة يُتصل بزبونها عند وصولها فرع الوجهة، قبل خروجها", async () => {
    const number = await w.create({ codAmount: 2_000_000 });
    await w.owner.query(
      "update shipments set status = 'in_transit', next_branch_id = $1 where number = $2",
      [w.basra.id, number],
    );
    expect(await list(w.cookies.admin)).toEqual([]);
    await w.mustAct(w.cookies.store, number, "arrive");
    expect(await taskOf(number)).toMatchObject({ kind: "high_value", status: "at_warehouse" });
  });

  test("الباقية مع المندوب ثلاثة أيام تدخل مرة واحدة في كل خروج", async () => {
    const number = await w.stored();
    await w.goOut(w.people.courier, number);
    const tick = () => w.app.background.runNow("kept_long");
    await tick();
    expect(await list()).toEqual([]);
    await w.owner.query(
      "update shipments set went_out_at = now() - interval '4 days' where number = $1",
      [number],
    );
    await tick();
    expect(await list()).toMatchObject([{ number, kind: "kept_long" }]);
    await mustCall(number, "customer", "address_given", { note: "خلف الجامع" });
    await tick();
    expect(await list()).toEqual([]);
  });

  test("التسليم يغلقها", async () => {
    const number = await failed();
    await w.mustAct(w.cookies.courier, number, "deliver");
    expect(await list()).toEqual([]);
  });
});

describe("المهمة التالية", () => {
  const userId = async (cookie: string) =>
    (await w.must<{ user: { id: string } }>(cookie, "GET", "/api/auth/me")).user.id;

  test("طلبان متزامنان من موظف واحد يحجزان مهمة واحدة ويكشفان رقماً واحداً", async () => {
    const numbers = [await failed(), await failed()];
    const body = { expectedUserId: await userId(support) };
    const take = () => w.must<NextFollowUp>(support, "POST", "/api/follow-ups/next", body);
    const [first, second] = await Promise.all([take(), take()]);
    expect(first.task).not.toBeNull();
    expect(second.task?.id).toBe(first.task?.id);
    expect(await mine()).toMatchObject({ waiting: 1 });
    const { rows } = await w.owner.query(
      "select 1 from audit_log where action='shipment.phone_revealed' and entity_id=any($1::text[])",
      [numbers],
    );
    expect(rows).toHaveLength(1);
  });

  test("تبدّل الحساب يمنع الحجز والكشف والتحرير وتسجيل الاتصال", async () => {
    const number = await failed();
    const expectedUserId = await userId(support2);
    const wrong = { expectedUserId };
    const denied = await w.call(support, "POST", "/api/follow-ups/next", wrong);
    expect(denied.statusCode).toBe(409);
    expect(denied.json()).toMatchObject({ code: "work_changed" });
    expect((await mine()).task).toBeNull();
    const { task } = await next();
    const read = (id: string) =>
      w.app.inject({
        method: "GET",
        url: "/api/follow-ups/mine",
        cookies: { dahab_session: support },
        headers: { "x-expected-user-id": id },
      });
    const valid = await read(await userId(support));
    expect(valid.statusCode).toBe(200);
    expect(valid.headers["cache-control"]).toContain("no-store");
    for (const response of [
      await read(expectedUserId),
      await w.call(support, "POST", "/api/follow-ups/release", { ...wrong, includeState: true }),
      await call(number, "customer", "no_answer", wrong),
    ]) {
      expect(response.statusCode).toBe(409);
      expect(response.json()).toMatchObject({ code: "work_changed" });
      expect(response.body).not.toContain("07701234567");
    }
    expect((await mine()).task).toMatchObject({ id: task?.id, calls: [] });
  });

  test("التحرير يطابق حجز الموظف ويرجع الحالة دون استلام مهمة أخرى", async () => {
    const number = await failed();
    const { id } = await taskOf(number);
    const original = await next();
    const path = "/api/follow-ups/release";
    const params = {
      expectedUserId: await userId(support),
      expectedTaskId: id,
      expectedHeldUntil: original.task?.heldUntil,
      includeState: true,
    };
    for (const response of [
      await w.call(support, "POST", path, { ...params, expectedTaskId: id + 1 }),
      await w.call(najafSupport, "POST", path, { expectedTaskId: id }),
      await call(number, "customer", "no_answer", { ...params, expectedTaskId: id + 1 }),
      await call(number, "customer", "no_answer", { expectedTaskId: id }, support2),
    ]) {
      expect(response.statusCode).toBe(409);
      expect(response.json()).toMatchObject({ code: "task_changed" });
    }
    expect((await mine()).task?.id).toBe(id);
    expect(await w.must(support, "POST", path, params)).toEqual({ ok: true, state: await mine() });
    expect(await mine()).toMatchObject({ task: null, waiting: 1 });
    expect((await call(number, "customer", "no_answer", params)).json()).toMatchObject({
      code: "task_changed",
    });
    const renewed = await next();
    expect(renewed.task?.id).toBe(id);
    expect(renewed.task?.heldUntil).not.toBe(params.expectedHeldUntil);
    for (const stale of [
      await w.call(support, "POST", path, params),
      await call(number, "customer", "no_answer", params),
    ]) {
      expect(stale.statusCode).toBe(409);
      expect(stale.json()).toMatchObject({ code: "task_changed" });
    }
    expect((await mine()).task?.heldUntil).toBe(renewed.task?.heldUntil);
    expect(await w.must(support, "POST", path)).toEqual({ ok: true });
  });

  test("الحجز المنتهي لا يسمح بحفظ جديد، أما إعادة الإرسال بعد الإغلاق فتنجح لصاحبها", async () => {
    const number = await failed();
    const { id } = await taskOf(number);
    await next();
    const body = {
      requestId: randomUUID(),
      expectedUserId: await userId(support),
      expectedTaskId: id,
      postponedTo: addDays(today, 2),
    };
    await w.owner.query("update follow_ups set held_until=now()-interval '1 minute' where id=$1", [
      id,
    ]);
    const expired = await call(number, "customer", "date_set", body);
    expect(expired.statusCode).toBe(409);
    expect(expired.json()).toMatchObject({ code: "task_changed" });
    const current = { ...body, expectedHeldUntil: (await next()).task?.heldUntil };
    await mustCall(number, "customer", "date_set", current);
    expect(await list()).toEqual([]);
    await mustCall(number, "customer", "date_set", current);
    const stale = await call(number, "customer", "date_set", {
      ...body,
      expectedUserId: await userId(support2),
    });
    expect(stale.json()).toMatchObject({ code: "work_changed" });
  });

  test("الأهم أولاً، وموظفان لا يأخذان المهمة نفسها", async () => {
    const usual = await failed("refused");
    const big = await failed("no_answer", { codAmount: 3_000_000 });
    const urgent = await w.stored();
    await w.goOut(w.people.courier, urgent);
    await w.must(w.cookies.courier, "POST", `/api/shipments/${urgent}/call-requests`, {
      note: "يريد تقليل المبلغ",
    });
    expect((await list()).map(({ number }) => number)).toEqual([urgent, big, usual]);

    const [one, two] = await Promise.all([next(support), next(support2)]);
    expect([one.task?.number, two.task?.number].sort()).toEqual([urgent, big].sort());
    // من بيده مهمة لا يأخذ ثانية قبلها
    expect((await next(support)).task?.number).toBe(one.task?.number);
    expect(await mine(support)).toMatchObject({ waiting: 1 });
  });

  test("العاجلة تُحجز خمس دقائق، ثم تعود لغيره", async () => {
    const number = await w.stored();
    await w.goOut(w.people.courier, number);
    await w.must(w.cookies.supervisor, "POST", `/api/shipments/${number}/call-requests`, {
      note: "الباب مقفل",
    });
    const { task } = await next(support);
    const left = new Date(task?.heldUntil ?? 0).getTime() - Date.now();
    expect(left).toBeLessThanOrEqual(5 * 60_000);
    expect((await next(support2)).task).toBeNull();
    expect((await call(number, "customer", "no_answer", {}, support2)).json()).toMatchObject({
      code: "taken",
    });
    await w.owner.query("update follow_ups set held_until = now() where holder_id is not null");
    expect((await next(support2)).task).toMatchObject({ number, note: "الباب مقفل" });
    expect((await mine(support)).task).toBeNull();
  });

  test("أخذها كشف لرقم الزبون ويُسجل، والقائمة لا تعرضه", async () => {
    const number = await failed();
    expect(JSON.stringify(await list())).not.toContain("07701234567");
    const { task } = await next();
    expect(task).toMatchObject({ number, phones: ["07701234567"], canConfirmReturn: false });
    const { rows } = await w.owner.query(
      "select 1 from audit_log where action = 'shipment.phone_revealed' and entity_id = $1",
      [number],
    );
    expect(rows).toHaveLength(1);
    await w.must(support, "POST", "/api/follow-ups/release");
    expect((await mine()).task).toBeNull();
  });

  test("كل فرع يرى مهامه، والمندوب لا يراها", async () => {
    await failed();
    expect(await list(w.cookies.mosulManager)).toEqual([]);
    expect((await next(najafSupport)).task).toBeNull();
    expect((await w.call(w.cookies.courier, "GET", "/api/follow-ups")).statusCode).toBe(403);
  });

  test("المهمة لا يغيرها مباشرة من يستطيع حجزها", async () => {
    await failed();
    const actor = await w.addPerson("support", "branch", { branchId: w.basra.id });
    const change = w.owner.query(`
      begin; set local role dahab_app;
      select set_config('app.scope', 'branch', true), set_config('app.role', 'support', true),
        set_config('app.user_id', '${actor.id}', true),
        set_config('app.branch_id', '${w.basra.id}', true);
      update follow_ups set next_at = now() + interval '1 year'; commit`);
    await expect(change).rejects.toThrow("only be taken or released");
    await w.owner.query("rollback");
  });
});

describe("نتيجة الاتصال", () => {
  test("موعد من الزبون: تنتهي المهمة، وتبقى مع المندوب إلى يومه، ولا يُحسب اتصال مرتين", async () => {
    const number = await failed();
    const requestId = randomUUID();
    const date = { requestId, postponedTo: addDays(today, 2) };
    await mustCall(number, "customer", "date_set", date);
    await mustCall(number, "customer", "date_set", date);
    expect(await list()).toEqual([]);
    const { rows } = await w.owner.query(
      "select postponed_to::text, postponed_days, attempts from shipments where number = $1",
      [number],
    );
    expect(rows).toEqual([{ postponed_to: addDays(today, 2), postponed_days: 2, attempts: 1 }]);
    const { events } = await w.get(number);
    expect(events.filter(({ type }) => type === "call")).toMatchObject([
      { details: { party: "customer", result: "date_set", date: addDays(today, 2) } },
    ]);
  });

  test("الموعد ضمن أيام التأجيل، واليوم نفسه مقبول", async () => {
    const number = await failed();
    const far = await call(number, "customer", "date_set", { postponedTo: addDays(today, 9) });
    expect(far.json()).toMatchObject({ fields: { postponedTo: expect.any(String) } });
    expect((await call(number, "customer", "date_set")).statusCode).toBe(422);
    await mustCall(number, "customer", "date_set", { postponedTo: today });
  });

  test("موعد قبل أن يصلها المندوب لا يُحسب زيارة", async () => {
    const number = await w.stored();
    await w.goOut(w.people.courier, number);
    await mustCall(number, "customer", "date_set", { postponedTo: addDays(today, 1) });
    const { rows } = await w.owner.query("select attempts from shipments where number = $1", [
      number,
    ]);
    expect(rows).toEqual([{ attempts: 0 }]);
  });

  test("شحنة لها موعد قادم لا تدخل توزيع اليوم", async () => {
    const number = await w.stored();
    const ready = async (day: string) =>
      (
        await w.must<{ total: number; areas: { count: number }[] }>(
          w.cookies.manager,
          "GET",
          `/api/dispatch?branchId=${w.basra.id}&day=${day}`,
        )
      ).areas.reduce((sum, { count }) => sum + count, 0);
    const before = await ready(today);
    await mustCall(number, "customer", "date_set", { postponedTo: addDays(today, 1) });
    expect(await ready(today)).toBe(before - 1);
    expect(await ready(addDays(today, 1))).toBe(before);
  });

  test("ثلاث محاولات متباعدة، وبعد الثانية نسأل التاجر", async () => {
    const number = await failed();
    await mustCall(number, "customer", "no_answer");
    expect(await taskOf(number)).toMatchObject({ unanswered: 1, party: "customer" });
    expect((await next()).task).toBeNull();
    // قبل ساعتين لا تُعد محاولة ثانية
    await mustCall(number, "customer", "phone_off");
    expect(await taskOf(number)).toMatchObject({ unanswered: 1 });
    await later();
    await mustCall(number, "customer", "no_answer");
    expect(await taskOf(number)).toMatchObject({ unanswered: 2, party: "merchant" });
    expect((await next()).task).toMatchObject({ phones: ["07801111111"] });
    await mustCall(number, "merchant", "new_phone", { phone: "07709999999" });
    expect((await mine()).task).toMatchObject({
      party: "customer",
      phones: ["07701234567", "07709999999"],
    });
    await later();
    await mustCall(number, "customer", "no_answer");
    expect(await list()).toEqual([]);
  });

  test("ما قاله الزبون وقراره للتاجر يبقى عند التاجر حتى يرد", async () => {
    const number = await failed("price_difference");
    await mustCall(number, "customer", "our_fault", { note: "المبلغ غير المتفق عليه" });
    expect(await taskOf(number)).toMatchObject({ party: "merchant" });
    await mustCall(number, "merchant", "no_answer");
    expect(await taskOf(number)).toMatchObject({ party: "merchant", unanswered: 0 });
    await mustCall(number, "merchant", "merchant_return");
    expect(await list()).toEqual([]);
    expect((await w.get(number)).events.at(-1)).toMatchObject({ type: "confirm_return" });
  });

  test("نتيجة ليست لهذا الطرف مرفوضة", async () => {
    const number = await failed();
    expect((await call(number, "customer", "merchant_return")).statusCode).toBe(422);
  });
});

describe("تأكيد الراجع", () => {
  const operationsOf = async (number: string) =>
    (await w.must<Shipment>(support, "GET", `/api/shipments/${number}`)).operations;

  test("كلمة المندوب وحدها لا تكفي", async () => {
    const number = await failed("refused");
    expect(await operationsOf(number)).not.toContain("confirm_return");
    const res = await w.act(support, number, "confirm_return", { note: "المندوب قال رفضها" });
    expect(res.json()).toMatchObject({ code: "needs_answer" });
    await mustCall(number, "customer", "refused_on_arrival");
    expect((await call(number, "customer", "no_answer")).json()).toMatchObject({
      code: "nothing_to_follow",
    });
  });

  test("ثلاث زيارات فاشلة تكفي بلا جواب", async () => {
    const number = await failed();
    await visits(number, 3);
    await w.mustAct(w.cookies.courier, number, "fail_attempt", { reason: "no_answer" });
    expect(await taskOf(number)).toMatchObject({ kind: "confirm_return" });
    expect(await operationsOf(number)).toContain("confirm_return");
    await w.mustAct(support, number, "confirm_return", { note: "انتهت زياراتها" });
    expect(await list()).toEqual([]);
  });
});

test("لوحة المسؤول: من يعمل، وما أنقذه، ومواعيدنا", async () => {
  const board = () => w.must<FollowUpBoard>(w.cookies.manager, "GET", "/api/follow-up-board");
  const before = await board();
  const kept = await failed();
  await mustCall(kept, "customer", "date_set", { postponedTo: today });
  await failed();
  await next(support2);
  const after = await board();
  expect(after.doneToday).toBe(before.doneToday + 1);
  expect(after.kinds).toEqual([{ kind: "no_answer", count: 1 }]);
  expect(after.team.filter(({ isBusy }) => isBusy)).toHaveLength(1);
  expect(after.waiting).toBe(0);
  // مضى يوم موعدها وقد سُلّمت فيه
  await w.mustAct(w.cookies.courier, kept, "deliver");
  await w.owner.query("alter table follow_up_calls disable trigger user");
  await w.owner.query("update follow_up_calls set date = null");
  await w.owner.query(
    `update follow_up_calls set date = (now() at time zone 'Asia/Baghdad')::date - 1 where id =
      (select max(c.id) from follow_up_calls c join shipments s on s.id = c.shipment_id
        where s.number = $1)`,
    [kept],
  );
  await w.owner.query(
    "update shipments set status_changed_at = now() - interval '1 day' where number = $1",
    [kept],
  );
  await w.owner.query("alter table follow_up_calls enable trigger user");
  expect((await board()).promises).toEqual({ total: 1, kept: 1 });
});

test("القائمة واللوحة تتحققان من الحساب والفرع قبل عرض العمل", async () => {
  const number = await failed();
  const { user } = await w.must<{ user: { id: string } }>(support, "GET", "/api/auth/me");
  for (const path of ["/api/follow-ups", "/api/follow-up-board"]) {
    const read = (id: string, branchId: number) =>
      w.app.inject({
        method: "GET",
        url: `${path}?branchId=${branchId}`,
        headers: { "x-expected-user-id": id },
        cookies: { dahab_session: support },
      });
    const valid = await read(user.id, w.basra.id);
    expect(valid.statusCode).toBe(200);
    expect(valid.headers["cache-control"]).toContain("no-store");
    expect(valid.json()).toMatchObject(
      path.endsWith("board") ? { waiting: 1 } : { items: [{ number }] },
    );
    const switched = await read(randomUUID(), w.basra.id);
    expect(switched.statusCode).toBe(409);
    expect(switched.json()).toMatchObject({ code: "work_changed" });
    expect(switched.body).not.toContain(number);
    expect((await read("wrong", w.basra.id)).statusCode).toBe(422);
    const outside = await read(user.id, w.najaf.id);
    expect(outside.statusCode).toBe(404);
    expect(outside.json()).toMatchObject({ code: "not_found" });
    expect(outside.body).not.toContain(number);
  }
});

test("الانتظار والتأخر في القائمة والتصدير يطابقان لوحة الفرع حتى عند انتهاء الحجز", async () => {
  const held = await failed();
  const heldTask = (await next()).task;
  expect(heldTask?.number).toBe(held);
  const old = await failed("address_problem");
  const recent = await failed();
  const future = await failed();
  const closed = await failed();
  await w.owner.query(
    `update follow_ups f set next_at = case s.number
      when $1 then now()-interval '29 minutes'
      when $2 then now()+interval '15 minutes'
      else now()-interval '31 minutes' end
      from shipments s where s.id=f.shipment_id and f.closed_at is null`,
    [recent, future],
  );
  await w.owner.query("update follow_ups set closed_at=now(), outcome='stopped' where id=$1", [
    (await taskOf(closed)).id,
  ]);
  const board = () =>
    w.must<FollowUpBoard>(support, "GET", `/api/follow-up-board?branchId=${w.basra.id}`);
  const matching = async (query: string, cookie = support) =>
    (await list(cookie, query)).map((row) => row.number).sort();
  expect(await matching("")).toEqual([old, recent, held, future].sort());
  expect(await board()).toMatchObject({ waiting: 2, untaken: 1 });
  expect(await matching("?timing=waiting")).toEqual([old, recent].sort());
  expect(await matching("?timing=overdue")).toEqual([old]);
  expect(await matching("?timing=overdue&kind=no_answer")).toEqual([]);
  expect(await matching("?timing=waiting&kind=no_answer")).toEqual([recent]);
  expect(await matching("?timing=overdue", najafSupport)).toEqual([]);
  expect((await w.call(support, "GET", "/api/follow-ups?timing=invalid")).statusCode).toBe(422);
  for (const prefix of ["/api/follow-ups?", "/api/exports/follow-ups?format=xlsx&"]) {
    const foreign = await w.call(support, "GET", `${prefix}timing=overdue&branchId=${w.najaf.id}`);
    expect(foreign.statusCode).toBe(404);
    expect(foreign.body).not.toContain(old);
  }
  const file = await w.call(
    support,
    "GET",
    `/api/exports/follow-ups?format=xlsx&timing=overdue&branchId=${w.basra.id}`,
  );
  expect(file.statusCode).toBe(200);
  const [sheet] = await readXlsx(file.rawPayload);
  const cells = sheet?.data.flat();
  expect(cells).toContain(old);
  for (const excluded of [recent, held, future, closed]) expect(cells).not.toContain(excluded);
  await w.owner.query("update follow_ups set held_until=now()-interval '1 minute' where id=$1", [
    heldTask?.id,
  ]);
  expect(await board()).toMatchObject({ waiting: 3, untaken: 2 });
  expect(await matching("?timing=overdue")).toEqual([old, held].sort());
});

test("الحجوزات القديمة لا تكرر الموظف ولا تدمج موظفين بالاسم نفسه ولا تُعدّ انتظاراً", async () => {
  const first = await w.addPerson("support", "branch", { branchId: w.basra.id });
  const second = await w.addPerson("support", "branch", { branchId: w.basra.id });
  const board = () =>
    w.must<FollowUpBoard>(support, "GET", `/api/follow-up-board?branchId=${w.basra.id}`);
  const before = await board();
  const held = [await failed(), await failed(), await failed()];
  const delayed = await failed("address_problem");
  await failed();
  await w.owner.query(
    `update follow_ups f set holder_id = case when s.number = $1 then $2::uuid else $3::uuid end,
      holder_name = 'اسم مشترك', held_until = now()+interval '5 minutes', next_at=now()-interval '40 minutes'
      from shipments s where s.id=f.shipment_id and f.closed_at is null and s.number=any($4::text[])`,
    [held[0], second.id, first.id, held],
  );
  await w.owner.query(`update follow_ups set next_at=now()-interval '40 minutes' where id=$1`, [
    (await taskOf(delayed)).id,
  ]);
  const result = await board();
  expect(result).toMatchObject({
    waiting: 2,
    untaken: 1,
    doneToday: before.doneToday,
    kinds: [
      { kind: "no_answer", count: 4 },
      { kind: "address", count: 1 },
    ],
  });
  expect(result.team.filter((person) => person.isBusy)).toEqual(
    Array.from({ length: 2 }, () => ({
      name: "اسم مشترك",
      calls: 0,
      done: 0,
      saved: 0,
      isBusy: true,
    })),
  );
});
