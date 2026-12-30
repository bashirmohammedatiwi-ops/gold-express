import { randomUUID } from "node:crypto";
import {
  AMOUNT_REASON_CODES,
  type CourierAppDay,
  type CourierDay,
  type CourierResultAnswer,
} from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork, inDays } from "../../../test/branch-work.ts";
import { balances, resetMoney } from "../../../test/money.ts";
import type { Person } from "../../../test/world.ts";

let w: BranchWork;
let courier: Person;

beforeAll(async () => {
  w = await createBranchWork();
  courier = w.people.courier;
});
beforeEach(async () => {
  await w.owner.query("truncate unplaced_results, amount_requests, shipment_changes cascade");
  await resetMoney(w);
});
afterAll(() => w.close());

const MINUTE = 60_000;
const ago = (minutes: number) => new Date(Date.now() - minutes * MINUTE).toISOString();
const myDay = (cookie = w.cookies.courier) =>
  w.must<CourierAppDay>(cookie, "GET", "/api/courier-app/day");
const stopOf = async (number: string) =>
  (await myDay()).stops.find((stop) => stop.number === number);

interface Result {
  number: string;
  result?: string;
  [field: string]: unknown;
}
/** كما يكتبها الهاتف لحظة الضغط */
const record = ({ number, result = "deliver", ...rest }: Result) => ({
  requestId: randomUUID(),
  number,
  result,
  at: new Date().toISOString(),
  knownAt: new Date().toISOString(),
  ...(result === "deliver" && { collected: 50_000 }),
  ...rest,
});
const send = (
  results: ReturnType<typeof record>[],
  { cookie = w.cookies.courier, sentAt = new Date().toISOString() } = {},
) => w.must<CourierResultAnswer[]>(cookie, "POST", "/api/courier-app/results", { sentAt, results });
const outcomes = (answers: CourierResultAnswer[]) => answers.map(({ outcome }) => outcome);

/** في الشارع منذ ساعة، ووافق على قائمته */
async function out(count = 1): Promise<string[]> {
  const numbers = [];
  for (let i = 0; i < count; i++) numbers.push(await w.stored());
  await w.goOut(courier, ...numbers);
  await w.accept(courier);
  await w.owner.query("update shipments set went_out_at = went_out_at - interval '1 hour'");
  return numbers;
}
const one = async () => (await out())[0] as string;

describe("قائمة اليوم", () => {
  test("فيها ما يحتاجه عند الباب، وتنتقل الشحنة بين أقسامها", async () => {
    const number = await w.stored();
    await w.goOut(courier, number);
    const morning = await myDay();
    expect(morning).toMatchObject({
      state: "not_started",
      offer: { fresh: 1, kept: 0, amount: 50_000 },
      stops: [{ number, state: "offered", visit: 1, codAmount: 50_000, isFromBefore: false }],
    });
    // يتصل به بلا إنترنت، فالرقم كامل
    expect(morning.stops[0]?.phone).toMatch(/^07\d{9}$/);

    await w.accept(courier);
    expect(await myDay()).toMatchObject({ state: "working", offer: { fresh: 0 } });
    expect((await stopOf(number))?.state).toBe("to_visit");

    await send([record({ number, result: "fail_attempt", reason: "no_answer" })]);
    expect(await myDay()).toMatchObject({ delivered: 0, cash: 0 });
    expect(await stopOf(number)).toMatchObject({ state: "visited", failureReason: "no_answer" });

    await send([record({ number })]);
    expect(await myDay()).toMatchObject({
      ...{ delivered: 1, cash: 50_000, stops: [] },
    });
  });

  test("رقم الإسعاف الذي أكده الفرع، وقبله رقم المحافظة المعروف", async () => {
    expect((await myDay()).emergencyPhone).toBe("911");
    const confirm = (emergencyPhone: string) =>
      w.call(w.cookies.admin, "PATCH", `/api/branches/${w.basra.id}`, { emergencyPhone });
    expect((await confirm("12")).statusCode).toBe(422);
    expect((await confirm("122")).statusCode).toBe(200);
    expect((await myDay()).emergencyPhone).toBe("122");
    await confirm("");
    expect((await myDay()).emergencyPhone).toBe("911");
  });

  test("كل مندوب يرى يومه وحده، ومن ليس مندوباً لا يفتحه", async () => {
    await one();
    expect((await myDay(w.cookies.courier2)).stops).toEqual([]);
    expect((await w.call(w.cookies.store, "GET", "/api/courier-app/day")).statusCode).toBe(403);
  });

  test("ما بقي معه: المؤجل لاحقاً، وما حل يومه يعود إلى موافقته بزيارة جديدة", async () => {
    const [failed, later] = (await out(2)) as [string, string];
    await send([
      record({ number: failed, result: "fail_attempt", reason: "no_answer" }),
      record({ number: later, result: "postpone", postponedTo: inDays(2) }),
    ]);
    const session = await w.openSession(w.cookies.witness, "keep", { courierId: courier.id });
    await w.scan(w.cookies.witness, session, failed);
    await w.scan(w.cookies.witness, session, later);
    expect((await w.closeDay(courier)).statusCode).toBe(200);
    await w.passDays(1);
    expect(await stopOf(failed)).toMatchObject({ state: "offered", visit: 2, isFromBefore: true });
    expect(await stopOf(later)).toMatchObject({ state: "later", visit: 1 });
  });
});

describe("نتائج تصل بعد انقطاع", () => {
  test("تُحفظ بترتيبها، والمعادة لا تُسجل مرتين", async () => {
    const [a, b] = (await out(2)) as [string, string];
    const batch = [
      record({ number: a, result: "fail_attempt", reason: "no_answer" }),
      record({ number: a }),
      record({ number: b }),
    ];
    expect(outcomes(await send(batch))).toEqual(["saved", "saved", "saved"]);
    // انقطع الاتصال قبل أن يصله الجواب
    expect(outcomes(await send(batch))).toEqual(["saved", "saved", "saved"]);
    expect(await myDay()).toMatchObject({ delivered: 2, cash: 100_000 });
    const types = (await w.get(a)).events.map(({ type }) => type);
    expect(types.filter((type) => type === "deliver")).toHaveLength(1);
  });

  test("وصولها مرتين في اللحظة نفسها تسليم واحد", async () => {
    const batch = [record({ number: await one() })];
    const both = await Promise.all([send(batch), send(batch)]);
    expect(both.map(outcomes)).toEqual([["saved"], ["saved"]]);
    expect(await balances(w)).toMatchObject({ courier_cash: 50_000 });
  });

  test("إعادة استعمال رقم النتيجة لشحنة أخرى لا تغيّر جواب التسليم الأصلي أو تعطل اليوم", async () => {
    const [first, next] = (await out(2)) as [string, string];
    const delivered = record({ number: first });
    const mixed = { ...delivered, number: next };
    const saved = await send([delivered]);
    expect(outcomes(saved)).toEqual(["saved"]);
    const conflict = await send([mixed]);
    const replay = await send([delivered]);
    expect(outcomes(conflict)).toEqual(["again"]);
    expect(replay).toEqual(saved);
    expect(await stopOf(next)).toMatchObject({ state: "to_visit" });
    expect(await balances(w)).toMatchObject({ courier_cash: 50_000 });
    expect((await w.owner.query("select id from unplaced_results")).rows).toEqual([]);
    expect(outcomes(await send([record({ number: next })]))).toEqual(["saved"]);
    expect(await balances(w)).toMatchObject({ courier_cash: 100_000 });
  });

  test("تسليم صالح وآخر للمشرف بالمعرّف نفسه لا يحجزان سجلين مهما كان ترتيب وصولهما", async () => {
    const [back, active] = (await out(2)) as [string, string];
    await w.mustAct(w.cookies.courier, back, "not_reached");
    await w.scanAll(w.cookies.store, "back", [back], { courierId: courier.id });
    const returned = record({ number: back });
    const valid = { ...returned, number: active };
    const run = () => Promise.all([send([returned]), send([valid])]);
    const answers = await run();
    const results = answers.map(outcomes);
    expect([
      [["supervisor"], ["again"]],
      [["again"], ["saved"]],
    ]).toContainEqual(results);
    expect(await run()).toEqual(answers);
    const kept = results[0]?.[0] === "supervisor";
    expect((await balances(w)).courier_cash ?? 0).toBe(kept ? 0 : 50_000);
    const { rows } = await w.owner.query("select request_id from unplaced_results");
    expect(rows).toEqual(kept ? [{ request_id: returned.requestId }] : []);
  });

  test("يُكتب متى حدثت فعلاً، ولو كانت ساعة الهاتف خطأ", async () => {
    const number = await one();
    const clock = -3 * 60;
    await send([record({ number, at: ago(-clock + 40) })], { sentAt: ago(-clock) });
    const event = (await w.get(number)).events.find(({ type }) => type === "deliver");
    const happened = Date.parse(String(event?.details?.happenedAt));
    expect(Math.abs(Date.now() - 40 * MINUTE - happened)).toBeLessThan(MINUTE);
  });

  test("ولا تُكتب قبل أن تخرج الشحنة معه", async () => {
    const number = await one();
    await send([record({ number, at: "2025-01-01T08:00:00.000Z" })]);
    const { events } = await w.get(number);
    const happened = events.find(({ type }) => type === "deliver")?.details?.happenedAt;
    expect(Date.parse(String(happened))).toBeGreaterThan(Date.now() - 61 * MINUTE);
  });

  test("مرفوضة واحدة لا توقف ما بعدها، ويسجلها من جديد", async () => {
    const [a, b] = (await out(2)) as [string, string];
    const answers = await send([
      record({ number: a, result: "postpone", postponedTo: inDays(30) }),
      record({ number: b }),
    ]);
    expect(outcomes(answers)).toEqual(["again", "saved"]);
    expect(answers[0]?.message).toContain("اختر موعداً");
    expect((await stopOf(a))?.state).toBe("to_visit");
  });

  test("تأكد راجعها قبل أن يصل هاتفه: التسليم الفعلي يُقبل", async () => {
    const number = await one();
    await w.confirmReturn(w.cookies.manager, number);
    expect((await stopOf(number))?.state).toBe("returning");
    expect(outcomes(await send([record({ number })]))).toEqual(["saved"]);
    expect(await w.get(number)).toMatchObject({ status: "delivered", direction: "forward" });
  });

  test("تغيير لم يصل هاتفه لا يوقف التسليم، وما وصله يُجاب عنه أولاً", async () => {
    const [unseen, seen] = (await out(2)) as [string, string];
    const knownAt = new Date().toISOString();
    for (const number of [unseen, seen]) {
      await w.must(w.cookies.manager, "POST", `/api/shipments/${number}/changes`, {
        ...{ requestId: randomUUID(), asker: "customer", reason: "اتصل بنا" },
        ...{ kind: "note", value: "الباب الأزرق" },
      });
    }
    expect((await stopOf(seen))?.changes).toMatchObject([{ kind: "note", after: "الباب الأزرق" }]);
    const answers = await send([record({ number: unseen, knownAt }), record({ number: seen })]);
    expect(outcomes(answers)).toEqual(["saved", "again"]);
  });
});

describe("ما لا تقبله حال الشحنة", () => {
  async function deliveredElsewhere() {
    const number = await one();
    await w.mustAct(w.cookies.courier, number, "not_reached");
    await w.scanAll(w.cookies.store, "back", [number], { courierId: courier.id });
    const result = record({ number });
    return { number, result, answers: await send([result]) };
  }
  const witnessDay = (cookie: string) =>
    w.must<CourierDay>(cookie, "GET", `/api/couriers/${courier.id}/day`);

  test("تسليم شحنة عادت إلى المخزن يبقى أمام المشرف، ولا يُقفل اليوم قبله", async () => {
    const { number, result, answers } = await deliveredElsewhere();
    expect(outcomes(answers)).toEqual(["supervisor"]);
    expect(outcomes(await send([result]))).toEqual(["supervisor"]);
    const day = await witnessDay(w.cookies.supervisor);
    expect(day.unplaced).toMatchObject([{ number, result: "deliver" }]);
    expect(day.blockers.unplaced).toBe(1);
    expect((await w.closeDay(courier)).json().code).toBe("day_not_ready");

    const url = `/api/couriers/${courier.id}/day/unplaced/${day.unplaced[0]?.id}/settle`;
    expect((await w.call(w.cookies.supervisor, "POST", url, { note: null })).statusCode).toBe(422);
    expect((await w.call(w.cookies.courier, "POST", url, { note: "سلمتها" })).statusCode).toBe(403);
    expect((await w.call(w.cookies.mosulManager, "POST", url, { note: "x" })).statusCode).not.toBe(
      200,
    );
    await w.must(w.cookies.supervisor, "POST", url, { note: "ضغط على شحنة أخرى بالخطأ" });
    expect((await witnessDay(w.cookies.supervisor)).unplaced).toEqual([]);
    expect(await send([result])).toEqual(answers);
    expect((await w.closeDay(courier)).statusCode).toBe(200);
  });

  test("جواب المشرف يخص مندوبه وشحنته ونوع نتيجته فقط", async () => {
    const { result, answers } = await deliveredElsewhere();
    const others = [
      await send([result], { cookie: w.cookies.courier2 }),
      await send([{ ...result, number: "1000000008" }]),
      await send([
        record({ number: result.number, requestId: result.requestId, result: "not_reached" }),
      ]),
    ];
    expect(others.map(outcomes)).toEqual([["again"], ["again"], ["again"]]);
    expect(await send([result])).toEqual(answers);
    expect((await witnessDay(w.cookies.supervisor)).unplaced).toHaveLength(1);
  });

  test("تزامن فرعين على رقم نتيجة لا يوهم مندوباً بإحالة لم تُحفظ ولا يسمح بتسليم آخر", async () => {
    const { result, answers } = await deliveredElsewhere();
    const driver = await w.addPerson("courier", "branch", { branchId: w.mosul.id });
    const cookie = await w.signIn(driver);
    const remote = () => w.stored({ governorate: "nineveh", areaId: w.areas.mosul }, w.mosul);
    const [back, active] = [await remote(), await remote()];
    const subject = { courierId: driver.id };
    await w.scanAll(w.cookies.mosulManager, "go_out", [back, active], subject, w.mosul);
    await w.must(cookie, "POST", `/api/couriers/${driver.id}/day/accept`, {
      count: 2,
      amount: 100_000,
    });
    await w.mustAct(cookie, back, "not_reached");
    await w.scanAll(w.cookies.mosulManager, "back", [back], subject, w.mosul);
    const id = randomUUID();
    const both = () =>
      Promise.all([
        send([{ ...result, requestId: id }]),
        send([record({ number: back, requestId: id })], { cookie }),
      ]);
    const race = await both();
    expect(race.flatMap(outcomes).sort()).toEqual(["again", "supervisor"]);
    expect(await both()).toEqual(race);
    const conflict = await send([{ ...result, number: active }], { cookie });
    expect(outcomes(conflict)).toEqual(["again"]);
    expect(conflict[0]?.message).not.toEqual(answers[0]?.message);
    expect((await balances(w)).courier_cash ?? 0).toBe(0);
    expect((await w.owner.query("select id from unplaced_results")).rows).toHaveLength(2);
  });

  test("من يعدّ نقده لا يرى ما قبضه، حتى هنا", async () => {
    await deliveredElsewhere();
    expect((await witnessDay(w.cookies.witness)).unplaced).toMatchObject([{ collected: null }]);
  });

  test("هاتف يعيد ما لا يخصه لا يملأ شاشة المشرف", async () => {
    const { number } = await deliveredElsewhere();
    await w.owner.query(
      `insert into unplaced_results (request_id, courier_id, branch_id, shipment_id, result, happened_at, message)
       select gen_random_uuid(), courier_id, branch_id, shipment_id, result, happened_at, message
       from unplaced_results, generate_series(1, 99)`,
    );
    expect(outcomes(await send([record({ number })]))).toEqual(["again"]);
    expect((await witnessDay(w.cookies.supervisor)).unplaced).toHaveLength(100);
  });

  test("رقم لا نعرفه وشحنة لم تكن معه يوماً جوابهما واحد، ولا يُحفظ منهما نتيجة ولا صورة", async () => {
    const number = await one();
    const photo = randomUUID();
    const stranger = await w.addPerson("courier", "branch", { branchId: w.mosul.id });
    const by = { cookie: await w.signIn(stranger) };
    const [his, none] = [record({ number, photos: [photo] }), record({ number: "1000000008" })];
    const [toHis, toNone] = await send([his, none], by);
    expect(toHis).toEqual({ ...toNone, requestId: his.requestId });
    expect(toHis?.outcome).toBe("again");
    const { rows } = await w.owner.query(
      `select id::text from shipment_photos where id = $1
       union all select request_id::text from unplaced_results`,
      [photo],
    );
    expect(rows).toEqual([]);
  });
});

describe("المبلغ تغيّر والمندوب بلا إنترنت", () => {
  /** وافقت عليه قاعدة التاجر الثابتة، والهاتف لم يعلم */
  async function lowered(number: string, minutesAgo: number) {
    await w.owner.query(`insert into merchant_rules (merchant_id, min_percent)
      select merchant_id, 80 from shipments on conflict do nothing`);
    await w.must(w.cookies.courier, "POST", `/api/shipments/${number}/amounts`, {
      ...{ requestId: randomUUID(), amount: 45_000, reason: AMOUNT_REASON_CODES[0], note: null },
    });
    expect(await stopOf(number)).toMatchObject({
      codAmount: 45_000,
      askedAmount: { amount: 45_000, status: "approved" },
    });
    await w.owner.query("update shipment_changes set created_at = $1", [ago(minutesAgo)]);
    await w.owner.query("update amount_requests set answered_at = $1", [ago(minutesAgo)]);
  }

  test("وافق التاجر 2:00 وقبض القديم 2:10: حقه على الجديد، والزيادة أمانة للزبون", async () => {
    const number = await one();
    await lowered(number, 20);
    expect(outcomes(await send([record({ number, at: ago(10) })]))).toEqual(["saved"]);
    expect(await w.get(number)).toMatchObject({ status: "delivered", codAmount: 45_000 });
    expect(await balances(w)).toMatchObject({
      ...{ courier_cash: 50_000, merchant_due: 40_000, customer_deposit: 5_000 },
    });
    expect((await myDay()).cash).toBe(50_000);
    const { rows } = await w.owner.query("select kind, value from cases where closed_at is null");
    expect(rows).toEqual([{ kind: "cash_surplus", value: "5000" }]);
    // الأمانة تُحسم قبل أن يُلغى التسليم، وإلا بقيت بلا صاحب
    const undone = await w.act(w.cookies.manager, number, "correct_delivery", { note: "خطأ" });
    expect(undone.json().code).toBe("deposit_open");
  });

  test("سلّم قبل موافقة التاجر: يبقى المبلغ القديم ولا أثر للموافقة", async () => {
    const number = await one();
    await lowered(number, 5);
    expect(outcomes(await send([record({ number, at: ago(15) })]))).toEqual(["saved"]);
    expect(await w.get(number)).toMatchObject({ status: "delivered", codAmount: 50_000 });
    expect(await balances(w)).toMatchObject({ courier_cash: 50_000, merchant_due: 45_000 });
    const { rows } = await w.owner.query("select status, way from amount_requests");
    expect(rows).toEqual([{ status: "dropped", way: null }]);
  });

  test("قبض مبلغاً لم تكن عليه الشحنة أبداً: يصل المشرف ولا يُحسب شيء", async () => {
    const number = await one();
    const answers = await send([record({ number, collected: 30_000 })]);
    expect(outcomes(answers)).toEqual(["supervisor"]);
    expect(await balances(w)).toEqual({});
  });
});

test("يأخذ شحنة زميل تعطلت مركبته: تدخل قائمته جديدة، والزيارة نفسها لا تُحسب مرتين", async () => {
  const take = (code: string) =>
    w.call(w.cookies.courier2, "POST", "/api/courier-app/taken-over", { code });
  const [number, visited] = [await w.stored(), await w.stored()];
  await w.goOut(courier, number, visited);
  await w.accept(courier);
  await w.mustAct(w.cookies.courier, visited, "fail_attempt", { reason: "no_answer" });
  // يومه هو بدأ بعد خروجها مع زميله
  await w.goOut(w.people.courier2, await w.stored());
  await w.accept(w.people.courier2);
  // كتب رقمها: يرى لمن هي وعند من، ولا تنتقل بالسؤال
  const ask = (code: string) =>
    w.call(w.cookies.courier2, "POST", "/api/courier-app/with-colleague", { code });
  const asked = (await ask(number)).json();
  expect(asked).toMatchObject({ number, holderName: expect.any(String) });
  expect(asked.areaName).toBeTruthy();
  // أرقامنا متسلسلة، فلا يجمع بها أسماء زبائن زملائه
  for (let again = 1; again < 40; again++) await ask(number);
  expect((await ask(number)).json().code).toBe("asked_too_much");
  expect((await take(number)).json()).toMatchObject({ number });
  expect((await ask(number)).json().code).toBe("already_holder");
  expect((await take(visited)).statusCode).toBe(200);
  expect((await take(number)).json().code).toBe("already_holder");
  const his = await w.must<CourierAppDay>(w.cookies.courier2, "GET", "/api/courier-app/day");
  expect(his.offer).toMatchObject({ fresh: 1 });
  expect(his.stops.find((stop) => stop.number === number)).toMatchObject({
    ...{ state: "offered", visit: 1 },
  });
  const mine = await w.must<CourierAppDay>(w.cookies.courier, "GET", "/api/courier-app/day");
  expect(mine.stops).toEqual([]);
});
