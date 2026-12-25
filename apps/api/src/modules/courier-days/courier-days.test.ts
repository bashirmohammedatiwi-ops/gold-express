import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork, inDays } from "../../../test/branch-work.ts";
import type { Person } from "../../../test/world.ts";

let w: BranchWork;
let courier: Person;
let courier2: Person;

beforeAll(async () => {
  w = await createBranchWork();
  ({ courier, courier2 } = w.people);
});
beforeEach(async () => {
  await w.owner.query(
    "truncate courier_days, courier_leaves, courier_setups, courier_areas, cases",
  );
  await w.owner.query(
    `update shipments set status = 'cancelled', holder_user_id = null, planned_courier_id = null`,
  );
});
afterAll(() => w.close());

const keepSession = () => w.openSession(w.cookies.witness, "keep", { courierId: courier.id });
const keep = async (...numbers: string[]) => {
  const session = await keepSession();
  const scans = [];
  for (const number of numbers) scans.push((await w.scan(w.cookies.witness, session, number)).scan);
  return scans;
};

describe("بداية اليوم", () => {
  test("يوافق على العدد والمبلغ كما رآهما، وإذا تغيرا تُعرض القائمة من جديد", async () => {
    await w.goOut(courier, await w.stored(), await w.stored());
    const before = await w.day(courier);
    expect(before).toMatchObject({
      state: "not_started",
      offer: { fresh: 2, kept: 0, amount: 100_000 },
    });

    await w.goOut(courier, await w.stored());
    const url = `/api/couriers/${courier.id}/day/accept`;
    const old = await w.call(w.cookies.courier, "POST", url, { count: 2, amount: 100_000 });
    expect(old.json().code).toBe("list_changed");
    const accepted = await w.call(w.cookies.courier, "POST", url, { count: 3, amount: 150_000 });
    expect(accepted.json()).toMatchObject({
      state: "working",
      acceptedCount: 3,
      acceptedAmount: 150_000,
    });

    await w.goOut(courier, await w.stored());
    expect((await w.day(courier)).offer).toMatchObject({ fresh: 1, amount: 50_000 });
    expect(await w.accept(courier)).toMatchObject({ acceptedCount: 4, acceptedAmount: 200_000 });
  });

  test("مندوب لا يفتح يوم زميله، وفرع آخر لا يرى مندوبيه", async () => {
    const url = `/api/couriers/${courier.id}/day`;
    expect((await w.call(w.cookies.courier2, "GET", url)).statusCode).toBe(403);
    expect((await w.call(w.cookies.mosulManager, "GET", url)).statusCode).toBe(404);
  });

  test("ما بقي معه وحل موعده يبدأ زيارة جديدة، والمؤجل ليوم آخر ينتظر", async () => {
    const [failed, later] = [await w.stored(), await w.stored()];
    await w.goOut(courier, failed, later);
    await w.accept(courier);
    await w.mustAct(w.cookies.courier, failed, "fail_attempt", { reason: "no_answer" });
    await w.mustAct(w.cookies.courier, later, "postpone", { postponedTo: inDays(2) });
    await keep(failed, later);
    expect((await w.closeDay(courier)).statusCode).toBe(200);
    await w.passDays(1);

    const morning = await w.day(courier);
    expect(morning.offer).toMatchObject({ fresh: 0, kept: 1, amount: 50_000 });
    await w.accept(courier);
    expect(await w.get(failed)).toMatchObject({ attempts: 2, failureReason: null });
    expect(await w.get(later)).toMatchObject({ attempts: 1 });
  });
});

describe("إقفال اليوم", () => {
  test("لا يُقفل حتى تُعرف نتيجة كل شحنة ويُعرف مكانها", async () => {
    const [failed, untouched, refused] = [await w.stored(), await w.stored(), await w.stored()];
    await w.goOut(courier, failed, untouched, refused);
    await w.accept(courier);
    await w.mustAct(w.cookies.courier, failed, "fail_attempt", { reason: "no_answer" });
    await w.mustAct(w.cookies.courier, refused, "fail_attempt", { reason: "damaged_or_missing" });
    expect((await w.day(courier)).blockers).toEqual({ result: 1, return: 1, scan: 1 });
    expect((await w.closeDay(courier)).json().code).toBe("day_not_ready");

    const [kept, noResult, mustReturn] = await keep(failed, untouched, refused);
    expect(kept?.ok).toBe(true);
    expect(noResult?.reason).toBe("needs_result");
    expect(mustReturn?.reason).toBe("must_return");

    await w.mustAct(w.cookies.witness, untouched, "not_reached", { courierId: courier.id });
    expect(await w.get(untouched)).toMatchObject({ attempts: 0 });
    await keep(untouched);
    const back = await w.scanAll(w.cookies.store, "back", [refused], { courierId: courier.id });
    expect(back).toMatchObject({ ok: true, place: { kind: "shelf", name: "العشار" } });
    expect((await w.closeDay(courier)).statusCode).toBe(200);
    expect(await w.day(courier)).toMatchObject({
      state: "closed",
      blockers: { result: 0, return: 0, scan: 0 },
    });
    expect(await w.rowOf(courier)).toMatchObject({
      state: "closed",
      held: 2,
      kept: 2,
      heldValue: 100_000,
    });
  });

  test("المندوب لا يشهد لنفسه، ورقم الشحنة لا يُكتب باليد", async () => {
    const number = await w.stored();
    await w.goOut(courier, number);
    await w.mustAct(w.cookies.courier, number, "fail_attempt", { reason: "no_answer" });
    expect((await w.closeDay(courier, w.cookies.courier)).statusCode).toBe(403);
    const session = await keepSession();
    const typed = await w.scan(w.cookies.witness, session, number, { typedReason: "الملصق ممزق" });
    expect(typed.scan.reason).toBe("typed_not_allowed");
    const other = await w.stored();
    await w.goOut(courier2, other);
    expect((await w.scan(w.cookies.witness, session, other)).scan.reason).toBe("other_courier");
  });

  test("بعد الإقفال لا يأخذ شحنة جديدة، والمشرف يعيد فتحه بسبب", async () => {
    const [number, late] = [await w.stored(), await w.stored()];
    await w.goOut(courier, number);
    await w.mustAct(w.cookies.courier, number, "deliver");
    expect((await w.closeDay(courier)).statusCode).toBe(200);
    expect((await w.goOut(courier, late)).reason).toBe("day_closed");
    expect((await w.get(late)).status).toBe("at_warehouse");

    const url = `/api/couriers/${courier.id}/day/reopen`;
    expect((await w.call(w.cookies.witness, "POST", url, { note: "خطأ" })).statusCode).toBe(403);
    expect((await w.call(w.cookies.supervisor, "POST", url, { note: null })).statusCode).toBe(422);
    expect((await w.call(w.cookies.supervisor, "POST", url, { note: "خطأ" })).statusCode).toBe(200);
    expect((await w.goOut(courier, late)).ok).toBe(true);
  });

  test("يوم أمس المفتوح يُقفل قبل أن يأخذ شيئاً اليوم", async () => {
    const [number, today] = [await w.stored(), await w.stored()];
    await w.goOut(courier, number);
    await w.mustAct(w.cookies.courier, number, "fail_attempt", { reason: "no_answer" });
    await w.passDays(1);
    expect((await w.day(courier)).day).toBe(inDays(-1));
    expect((await w.goOut(courier, today)).reason).toBe("previous_day_open");
    await keep(number);
    expect((await w.closeDay(courier)).statusCode).toBe(200);
    expect((await w.goOut(courier, today)).ok).toBe(true);
  });

  test("شحنة لم يعثر عليها تُفتح لها قضية، فلا تمنع إقفال بقية اليوم", async () => {
    const [found, lost] = [await w.stored(), await w.stored()];
    await w.goOut(courier, found, lost);
    for (const number of [found, lost]) {
      await w.mustAct(w.cookies.courier, number, "fail_attempt", { reason: "no_answer" });
    }
    await keep(found);
    await w.mustAct(w.cookies.witness, lost, "report_missing", { note: "ليست مع المندوب" });
    expect((await w.closeDay(courier)).statusCode).toBe(200);
    const cases = async (open: boolean) =>
      (await w.must<{ items: object[] }>(w.cookies.manager, "GET", `/api/cases?open=${open}`))
        .items;
    expect(await cases(true)).toMatchObject([{ number: lost, value: 50_000, kind: "missing" }]);
    await w.scanAll(w.cookies.store, "back", [lost], { courierId: courier.id });
    expect(await cases(true)).toEqual([]);
    expect(await cases(false)).toMatchObject([{ number: lost, outcome: "found" }]);
  });
});

describe("حدود ما يبقى مع المندوب", () => {
  const rules = (values: object) =>
    w.must(w.cookies.admin, "PUT", "/api/work-rules", {
      branchId: w.basra.id,
      rules: values,
      daysOff: null,
    });

  test("العدد والقيمة حدان لكل فرع، وقيمة الشحنة تُحسب من مبلغها أو قيمتها المعلنة", async () => {
    await rules({ keepCount: 2, keepTotal: 1_000_000, keepValue: 800_000 });
    const plain = [await w.stored(), await w.stored(), await w.stored()];
    const dear = await w.stored({ declaredValue: 900_000 });
    await w.goOut(courier, ...plain, dear);
    for (const number of [...plain, dear]) {
      await w.mustAct(w.cookies.courier, number, "fail_attempt", { reason: "no_answer" });
    }
    const results = await keep(dear, ...plain);
    expect(results.map(({ reason }) => reason)).toEqual(["must_return", null, null, "over_limit"]);
    await rules({});
  });

  test("تنتهي مدتها فتعود، إلا إذا مددها المشرف مرة واحدة", async () => {
    await rules({ keepDays: 2 });
    const number = await w.stored();
    await w.goOut(courier, number);
    await w.mustAct(w.cookies.courier, number, "fail_attempt", { reason: "no_answer" });
    await keep(number);
    expect((await w.closeDay(courier)).statusCode).toBe(200);
    await w.passDays(1);
    expect((await w.day(courier)).held[0]).toMatchObject({ dayNumber: 2, mustReturn: "time_over" });
    const extend = (cookie: string) =>
      w.act(cookie, number, "extend_keep", { note: "الزبون مسافر" });
    expect((await extend(w.cookies.witness)).statusCode).toBe(403);
    expect((await extend(w.cookies.supervisor)).statusCode).toBe(200);
    expect((await extend(w.cookies.supervisor)).json().code).toBe("already_extended");
    expect((await w.day(courier)).held[0]).toMatchObject({ mustReturn: null, isExtended: true });
    await rules({});
  });

  test("المجاز غداً يعيد كل ما معه، ولا يُوزع عليه", async () => {
    const number = await w.stored();
    await w.goOut(courier, number);
    await w.mustAct(w.cookies.courier, number, "fail_attempt", { reason: "no_answer" });
    const url = `/api/couriers/${courier.id}/leaves`;
    const leave = { from: inDays(1), to: inDays(2), note: null };
    expect((await w.call(w.cookies.witness, "POST", url, leave)).statusCode).toBe(403);
    const { id } = await w.must<{ id: number }>(w.cookies.supervisor, "POST", url, leave);
    expect((await w.day(courier)).held[0]?.mustReturn).toBe("courier_leaves");
    expect(await w.rowOf(courier)).toMatchObject({ leavesNext: true, mustReturn: 1 });
    await w.must(w.cookies.supervisor, "DELETE", `/api/courier-leaves/${id}`);
    expect((await w.day(courier)).held[0]?.mustReturn).toBeNull();
  });

  test("تأكيد الراجع والشحنة مع المندوب يعيدها في الإقفال، ويتغير اتجاهها عند دخول المخزن", async () => {
    const number = await w.stored();
    await w.goOut(courier, number);
    await w.mustAct(w.cookies.manager, number, "confirm_return", { note: "التاجر طلبها" });
    expect((await w.get(number)).direction).toBe("forward");
    expect((await w.day(courier)).held[0]?.mustReturn).toBe("return_decided");
    const back = await w.scanAll(w.cookies.store, "back", [number], { courierId: courier.id });
    expect(back.place).toEqual({ kind: "transfer", name: "النجف" });
    expect((await w.get(number)).direction).toBe("return");
  });
});
