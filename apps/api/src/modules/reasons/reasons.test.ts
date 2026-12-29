import { randomUUID } from "node:crypto";
import {
  type CourierAppDay,
  type CourierReason,
  type CourierResultAnswer,
  type FollowUp,
  isoDayOf,
  type Reason,
  type ShipmentList,
} from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";

let w: BranchWork;
let hq: string;
let support: string;
const today = isoDayOf(new Date());

beforeAll(async () => {
  w = await createBranchWork();
  hq = w.cookies.admin;
  support = await w.signIn(await w.addPerson("support", "branch", { branchId: w.basra.id }));
  // الدوام طول اليوم وكل الأيام، فلا يغيّر وقت تشغيل الاختبار نتيجته
  await w.owner.query(`insert into work_rules (branch_id, rules, days_off)
    values (null, '{"opensAt": 0, "closesAt": 24}', '{}')`);
});
afterAll(() => w.close());
/** الأسباب إعداد يبقى بين الملفات، فتعود كما كانت */
const reset = () =>
  w.owner.query(`update automatic_steps set closed_at = now(), outcome = 'dropped' where closed_at is null;
    update shipments set reason_id = null where reason_id in (select id from reasons where not is_built_in);
    delete from reasons where not is_built_in and kind = 'failure';
    update reasons set is_active = true, action = 'none', times = 1, wait_hours = 2;
    update reasons set label = 'لا يرد' where code = 'no_answer' and is_built_in;`);
beforeEach(reset);

const list = (cookie = hq) => w.must<Reason[]>(cookie, "GET", "/api/reasons");
const builtIn = async (code: string): Promise<Reason> => {
  const found = (await list()).find((r) => r.code === code && r.isBuiltIn);
  if (!found) throw new Error(`no reason for ${code}`);
  return found;
};
const add = async (body: object, cookie = hq) =>
  (await w.must<{ id: number }>(cookie, "POST", "/api/reasons", body)).id;
const change = (reason: Reason, over: object, cookie = hq) => {
  const { label, isActive, action, waitHours, times } = reason;
  return w.call(cookie, "PUT", `/api/reasons/${reason.id}`, {
    ...{ label, isActive, action, waitHours, times },
    ...over,
  });
};
const mustChange = async (reason: Reason, over: object) => {
  const res = await change(reason, over);
  if (res.statusCode !== 200) throw new Error(res.body);
};
const goneOut = async (over: object = {}) => {
  const number = await w.stored(over);
  await w.goOut(w.people.courier, number);
  return number;
};
const fail = (number: string, over: object = {}) =>
  w.mustAct(w.cookies.courier, number, "fail_attempt", { reason: "no_answer", ...over });
const taskOf = async (number: string) =>
  (await w.must<{ items: FollowUp[] }>(support, "GET", "/api/follow-ups")).items.find(
    (one) => one.number === number,
  );
/** حان وقت ما ينتظر */
const tick = async () => {
  await w.owner.query(
    "update automatic_steps set due_at = now() - interval '1 minute' where closed_at is null",
  );
  await w.app.background.runNow("automatic_steps");
};
const outcomes = async (number: string) =>
  (
    await w.owner.query<{ outcome: string | null }>(
      `select a.outcome from automatic_steps a join shipments s on s.id = a.shipment_id
       where s.number = $1 order by a.id`,
      [number],
    )
  ).rows.map(({ outcome }) => outcome);

describe("قائمة الأسباب", () => {
  test("كل ما كان في الكود موجود، ومعه أسباب للتأجيل", async () => {
    const all = await list();
    expect(all.filter((r) => r.isBuiltIn)).toHaveLength(13);
    expect(all.some((r) => r.kind === "postpone")).toBe(true);
  });

  test("الإدارة تضيف سبباً وتفصيلاً تحته، والتفصيل يأخذ معنى سببه", async () => {
    const refused = await builtIn("refused");
    const id = await add({ under: "reason", parentId: refused.id, label: "غيّر رأيه" });
    const own = await add({ under: "failure", label: "المدخل مغلق", code: "not_available" });
    const all = await list();
    expect(all.find((r) => r.id === id)).toMatchObject({ code: "refused", parentId: refused.id });
    expect(all.find((r) => r.id === own)).toMatchObject({ code: "not_available", parentId: null });
    const again = await w.call(hq, "POST", "/api/reasons", {
      ...{ under: "reason", parentId: refused.id, label: "غيّر رأيه" },
    });
    expect(again.statusCode).toBe(409);
    const deeper = await w.call(hq, "POST", "/api/reasons", {
      ...{ under: "reason", parentId: id, label: "تفصيل التفصيل" },
    });
    expect(deeper.statusCode).toBe(404);
  });

  test("مدير الفرع يقرؤها ولا يغيرها، والتغيير في السجل باسم صاحبه", async () => {
    const reason = await builtIn("no_answer");
    expect((await change(reason, { label: "لم يجب" }, w.cookies.manager)).statusCode).toBe(403);
    const res = await w.call(w.cookies.manager, "POST", "/api/reasons", {
      ...{ under: "postpone", label: "مسافر" },
    });
    expect(res.statusCode).toBe(403);
    expect(await list(w.cookies.manager)).toHaveLength((await list()).length);
    await mustChange(reason, { label: "لم يجب" });
    const { rows } = await w.owner.query(
      "select after from audit_log where action = 'reason.updated' order by id desc limit 1",
    );
    expect(rows[0].after).toEqual({ السبب: "لم يجب" });
  });

  test("لا عمل تلقائي لما له قضية أو قرار، ولا للتفصيل", async () => {
    expect((await change(await builtIn("wrong_content"), { action: "retry" })).statusCode).toBe(
      422,
    );
    expect((await change(await builtIn("no_code"), { action: "retry" })).statusCode).toBe(422);
    const parent = await builtIn("no_answer");
    const id = await add({ under: "reason", parentId: parent.id, label: "رن ولم يجب" });
    const own = (await list()).find((r) => r.id === id) as Reason;
    expect((await change(own, { action: "retry" })).statusCode).toBe(422);
  });

  test("لا يُخفى آخر سبب، ولو أخفى اثنان معاً", async () => {
    const main = (await list()).filter((r) => r.kind === "failure" && r.parentId === null);
    const [one, two, ...others] = main as [Reason, Reason, ...Reason[]];
    for (const reason of others) await mustChange(reason, { isActive: false });
    const answers = await Promise.all([
      change(one, { isActive: false }),
      change(two, { isActive: false }),
    ]);
    expect(answers.map((res) => res.statusCode).sort()).toEqual([200, 409]);
  });
});

describe("على الشحنة", () => {
  test("التفصيل يُحفظ مع معناه ونصه، ولا يتغير ما كُتب إذا سُمّي باسم آخر", async () => {
    const parent = await builtIn("no_answer");
    const id = await add({ under: "reason", parentId: parent.id, label: "رن ولم يجب" });
    const number = await goneOut();
    await fail(number, { reasonId: id });
    await mustChange(parent, { label: "لم يجب" });
    const shipment = await w.get(number);
    expect(shipment).toMatchObject({
      failureReason: "no_answer",
      reasonText: "لا يرد: رن ولم يجب",
    });
    expect(shipment.events.at(-1)).toMatchObject({
      reason: "no_answer",
      details: { reasonText: "لا يرد: رن ولم يجب" },
    });
    const found = async (filter: string) =>
      (await w.must<ShipmentList>(hq, "GET", `/api/shipments?${filter}`)).items.map(
        (one) => one.number,
      );
    expect(await found(`reasonId=${id}`)).toEqual([number]);
    // السبب يجمع تفصيله
    expect(await found(`reasonId=${parent.id}`)).toContain(number);
    expect(await found("reason=no_answer")).toContain(number);
  });

  test("بلا رقم، أو برقم لا يطابق معناه، يُكتب سبب النظام", async () => {
    const [first, second] = [await goneOut(), await goneOut()];
    await fail(first);
    const refused = await builtIn("refused");
    await fail(second, { reasonId: refused.id });
    for (const number of [first, second]) {
      expect(await w.get(number)).toMatchObject({
        failureReason: "no_answer",
        reasonText: "لا يرد",
      });
    }
  });

  test("التأجيل له سببه، ويزول بخروجها من جديد", async () => {
    const reason = (await list()).find((r) => r.kind === "postpone") as Reason;
    const number = await goneOut();
    const postponedTo = isoDayOf(new Date(Date.now() + 86_400_000));
    await w.mustAct(w.cookies.courier, number, "postpone", { postponedTo, reasonId: reason.id });
    expect(await w.get(number)).toMatchObject({ failureReason: null, reasonText: reason.label });
    await w.mustAct(w.cookies.store, number, "back_to_warehouse");
    await w.owner.query("update shipments set postponed_to = $1 where number = $2", [
      today,
      number,
    ]);
    await w.goOut(w.people.courier, number);
    expect(await w.get(number)).toMatchObject({ status: "out_for_delivery", reasonText: null });
  });
});

describe("تطبيق المندوب", () => {
  const send = (result: object) =>
    w.must<CourierResultAnswer[]>(w.cookies.courier, "POST", "/api/courier-app/results", {
      sentAt: new Date().toISOString(),
      results: [
        {
          requestId: randomUUID(),
          at: new Date().toISOString(),
          knownAt: new Date().toISOString(),
          ...result,
        },
      ],
    });
  const seen = () => w.must<CourierReason[]>(w.cookies.courier, "GET", "/api/courier-app/reasons");

  test("يأخذ من السيرفر ما يظهر منها، وما أُخفي سببه يختفي تفصيله", async () => {
    const parent = await builtIn("no_answer");
    const id = await add({ under: "reason", parentId: parent.id, label: "رن ولم يجب" });
    expect((await seen()).map((r) => r.id)).toEqual(expect.arrayContaining([parent.id, id]));
    await mustChange(parent, { isActive: false });
    const ids = (await seen()).map((r) => r.id);
    expect(ids).not.toContain(parent.id);
    expect(ids).not.toContain(id);
    const refused = await w.call(w.cookies.store, "GET", "/api/courier-app/reasons");
    expect(refused.statusCode).toBe(403);
  });

  test("نسخة قديمة ترسل المعنى وحده، وجديدة ترسل التفصيل، وكلاهما في يومه", async () => {
    const parent = await builtIn("no_answer");
    const id = await add({ under: "reason", parentId: parent.id, label: "رن ولم يجب" });
    const [old, fresh] = [await goneOut(), await goneOut()];
    const failed = { result: "fail_attempt", reason: "no_answer" };
    expect(await send({ number: old, ...failed })).toMatchObject([{ outcome: "saved" }]);
    expect(await send({ number: fresh, ...failed, reasonId: id })).toMatchObject([
      { outcome: "saved" },
    ]);
    const { stops } = await w.must<CourierAppDay>(w.cookies.courier, "GET", "/api/courier-app/day");
    const textOf = (number: string) => stops.find((s) => s.number === number)?.reasonText;
    expect([textOf(old), textOf(fresh)]).toEqual(["لا يرد", "لا يرد: رن ولم يجب"]);
  });
});

describe("ما يحدث وحده", () => {
  test("لا يرد: تُعاد المحاولة بعد وقتها مرتين، ثم يتصل الموظف", async () => {
    await mustChange(await builtIn("no_answer"), { action: "retry", times: 2, waitHours: 3 });
    const number = await goneOut();
    await fail(number);
    expect(await taskOf(number)).toBeUndefined();
    const waiting = (await w.get(number)).automatic;
    expect(waiting?.action).toBe("retry");
    const wait = Date.parse(waiting?.dueAt ?? "") - Date.now();
    expect(wait).toBeGreaterThan(2.9 * 3_600_000);
    // لم يحن وقتها بعد
    await w.app.background.runNow("automatic_steps");
    expect((await w.get(number)).failureReason).toBe("no_answer");

    await tick();
    const retried = await w.get(number);
    expect(retried).toMatchObject({ postponedTo: today, failureReason: null, automatic: null });
    expect(retried.events.at(-1)).toMatchObject({
      type: "set_date",
      actorName: "تلقائي",
      note: "لا يرد، تُعاد المحاولة 1 من 2",
    });
    await fail(number);
    await tick();
    expect((await w.get(number)).postponedTo).toBe(today);
    await fail(number);
    expect(await taskOf(number)).toMatchObject({ kind: "no_answer" });
    expect(await outcomes(number)).toEqual(["done", "done"]);
  });

  test("ما سبقه أحد لا يحدث", async () => {
    await mustChange(await builtIn("no_answer"), { action: "retry" });
    const number = await goneOut();
    await fail(number);
    await w.mustAct(w.cookies.store, number, "back_to_warehouse");
    await w.goOut(w.people.courier, number);
    await tick();
    expect(await w.get(number)).toMatchObject({ postponedTo: null, status: "out_for_delivery" });
    expect(await outcomes(number)).toEqual(["dropped"]);
  });

  test("سبب آخر بعده يلغي الأول، والغالية يتصل بها موظف دائماً", async () => {
    await mustChange(await builtIn("no_answer"), { action: "retry" });
    const number = await goneOut();
    await fail(number);
    await fail(number, { reason: "address_problem" });
    expect(await outcomes(number)).toEqual(["dropped"]);
    expect(await taskOf(number)).toMatchObject({ kind: "address" });
    const dear = await goneOut({ codAmount: 5_000_000 });
    await fail(dear);
    expect(await outcomes(dear)).toEqual([]);
    expect(await taskOf(dear)).toMatchObject({ kind: "high_value" });
  });

  test("انتهت أيام تأجيلها، فلا تبقى بلا أحد", async () => {
    await mustChange(await builtIn("no_answer"), { action: "retry" });
    const number = await goneOut();
    await fail(number);
    await w.owner.query("update shipments set postponed_days = 99 where number = $1", [number]);
    await tick();
    expect(await outcomes(number)).toEqual(["refused"]);
    expect(await taskOf(number)).toMatchObject({ kind: "no_answer" });
  });

  test("رفض الطلب: يتأكد الراجع وحده بعد آخر زيارة، وقبلها يتصل الموظف", async () => {
    await mustChange(await builtIn("refused"), { action: "return", waitHours: 0 });
    const number = await goneOut();
    await fail(number, { reason: "refused" });
    expect(await taskOf(number)).toMatchObject({ kind: "refused" });
    await w.owner.query("update shipments set attempts = 3 where number = $1", [number]);
    await fail(number, { reason: "refused" });
    expect(await taskOf(number)).toBeUndefined();
    await tick();
    const { events, direction } = await w.get(number);
    expect(events.at(-1)).toMatchObject({ type: "confirm_return", actorName: "تلقائي" });
    // ما زالت مع المندوب، فتبدأ رجوعها حين يعيدها
    expect(direction).toBe("forward");
    await w.mustAct(w.cookies.store, number, "back_to_warehouse");
    expect((await w.get(number)).direction).toBe("return");
  });
});
