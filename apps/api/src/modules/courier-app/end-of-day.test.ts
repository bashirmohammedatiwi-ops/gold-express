import { randomUUID } from "node:crypto";
import { type CashClosing, type CourierAppDay, notesOf } from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { resetMoney } from "../../../test/money.ts";
import type { Person } from "../../../test/world.ts";

let w: BranchWork;
let courier: Person;
let cashier: string;

beforeAll(async () => {
  w = await createBranchWork();
  courier = w.people.courier;
  cashier = w.cookies.witness;
});
beforeEach(() => resetMoney(w));
afterAll(() => w.close());

const myDay = () => w.must<CourierAppDay>(w.cookies.courier, "GET", "/api/courier-app/day");
const stopOf = async (number: string) =>
  (await myDay()).stops.find((stop) => stop.number === number);
const show = (code: string, cookie = w.cookies.courier) =>
  w.call(cookie, "POST", "/api/courier-app/shown", { code });
const close = (kept: number) =>
  w.call(w.cookies.witness, "POST", `/api/couriers/${courier.id}/day/close`, { note: null, kept });

/** زارها ولم يُسلّمها أحد */
async function failed(count: number, reason = "no_answer"): Promise<string[]> {
  const numbers = [];
  for (let i = 0; i < count; i++) numbers.push(await w.stored());
  await w.goOut(courier, ...numbers);
  await w.accept(courier);
  for (const number of numbers) {
    await w.mustAct(w.cookies.courier, number, "fail_attempt", { reason });
  }
  return numbers;
}

describe("المندوب يمسح ما يبقى معه بهاتفه", () => {
  test("لا يبقى شيء حتى يعدّه الشاهد ويؤكده باسمه", async () => {
    const [a, b] = (await failed(2)) as [string, string];
    expect(await stopOf(a)).toMatchObject({ needs: "scan", isShown: false });
    expect((await show(a)).json()).toEqual({ number: a });
    expect(await stopOf(a)).toMatchObject({ needs: null, isShown: true });
    expect((await w.get(a)).events.some(({ type }) => type === "keep")).toBe(false);
    expect((await close(1)).json().code).toBe("day_not_ready");

    await show(b);
    // عدّ واحدة وأمامه اثنتان في النظام
    expect((await close(1)).json().code).toBe("kept_changed");
    expect((await close(2)).statusCode).toBe(200);
    const kept = (await w.get(a)).events.find(({ type }) => type === "keep");
    expect(kept).toMatchObject({ note: "مسحها المندوب بهاتفه" });
    expect(await myDay()).toMatchObject({ state: "closed" });
  });

  test("ومعه شحنات من تاجر: يمسحها المخزن أولاً", async () => {
    const [a] = (await failed(1)) as [string];
    await show(a);
    const taken = await w.stored();
    await w.owner.query(
      `update shipments set status = 'picked_up', origin_branch_id = current_branch_id,
         holder_type = 'courier', holder_user_id = $1
       where number = $2`,
      [courier.id, taken],
    );
    expect((await myDay()).errands.taken).toBe(1);
    expect((await w.day(courier)).blockers.taken).toBe(1);
    expect((await close(1)).json().message).toContain("معه شحنة واحدة من التجار");
    await w.mustAct(w.cookies.manager, taken, "warehouse_in");
    expect((await close(1)).statusCode).toBe(200);
  });

  test("مسحها صباحاً قبل أن يوافق على قائمته: الموافقة تطلب لها نتيجة جديدة", async () => {
    const [a] = (await failed(1)) as [string];
    await show(a);
    expect((await close(1)).statusCode).toBe(200);
    await w.owner.query(`update courier_days set day = day - 1 where courier_id = $1`, [
      courier.id,
    ]);
    await w.owner.query(
      `update shipments set kept_at = kept_at - interval '1 day',
      attempt_failed_at = attempt_failed_at - interval '1 day',
      listed_at = listed_at - interval '1 day' where number = $1`,
      [a],
    );
    // أول ما يُمسح له اليوم يبدأ يومه، قبل أن يوافق
    const fresh = await w.stored();
    await w.goOut(courier, fresh);
    expect((await myDay()).offer).toMatchObject({ fresh: 1, kept: 1 });
    await show(a);
    await w.accept(courier);
    expect(await stopOf(a)).toMatchObject({ needs: "result", isShown: false });
    await w.mustAct(w.cookies.courier, fresh, "deliver", { collected: 50_000 });
    expect((await close(1)).json().code).toBe("day_not_ready");
  });

  test("ما يجب أن يعود يُرفض بسببه، وما بلا نتيجة أيضاً", async () => {
    const [damaged] = (await failed(1, "damaged_or_missing")) as [string];
    expect((await show(damaged)).json().code).toBe("must_return");
    const untouched = await w.stored();
    await w.goOut(courier, untouched);
    await w.accept(courier);
    expect(await stopOf(untouched)).toMatchObject({ needs: "result" });
    expect((await show(untouched)).json().code).toBe("needs_result");
  });

  test("شحنة ليست معه لا تُمسح، ولو كانت في فرعه", async () => {
    const other = await w.stored();
    expect((await show(other)).statusCode).toBeGreaterThanOrEqual(400);
    const [his] = (await failed(1)) as [string];
    expect((await show(his, w.cookies.courier2)).statusCode).toBeGreaterThanOrEqual(400);
    expect((await show(his, w.cookies.store)).statusCode).toBe(403);
    expect(await stopOf(his)).toMatchObject({ isShown: false });
  });

  test("بدّل رأيه: تعود إلى ما يُمسح أو يُعاد", async () => {
    const [number] = (await failed(1)) as [string];
    await show(number);
    await w.must(w.cookies.courier, "DELETE", `/api/courier-app/shown/${number}`);
    expect(await stopOf(number)).toMatchObject({ needs: "scan", isShown: false });
    await w.scanAll(w.cookies.store, "back", [number], { courierId: courier.id });
    expect((await close(0)).statusCode).toBe(200);
  });

  test("ما مسحه أمس لا يكفي لليوم", async () => {
    const [number] = (await failed(1)) as [string];
    await show(number);
    expect((await close(1)).statusCode).toBe(200);
    await w.passDays(1);
    await w.accept(courier);
    expect(await stopOf(number)).toMatchObject({ isShown: false });
  });

  test("حد ما يبقى معه يشمل ما مسحه ولم يؤكده الشاهد", async () => {
    const [a, b] = (await failed(2)) as [string, string];
    await w.owner.query("update shipments set declared_value = 900000 where number = any($1)", [
      [a, b],
    ]);
    await w.owner.query(
      `update shipments set kept_at = null, declared_value = 1000000 where number = $1`,
      [a],
    );
    expect((await show(a)).statusCode).toBe(200);
    expect((await show(b)).statusCode).toBe(200);
    const [c, d] = (await failed(2)) as [string, string];
    await w.owner.query("update shipments set declared_value = 1000000 where number = any($1)", [
      [c, d],
    ]);
    expect((await show(c)).statusCode).toBe(200);
    expect((await show(d)).json().code).toBe("over_limit");
  });
});

describe("لا يجد واحدة", () => {
  const report = (number: string, cookie = w.cookies.courier) =>
    w.call(cookie, "POST", `/api/shipments/${number}/operations`, {
      ...{ requestId: randomUUID(), operation: "report_missing", note: "لم أجدها في السيارة" },
    });

  test("تُفتح قضيتها ويُقفل اليوم، وإذا وجدها مسحها وأكدها الشاهد", async () => {
    const [lost, here] = (await failed(2)) as [string, string];
    await show(here);
    expect((await report(lost)).statusCode).toBe(200);
    const day = await myDay();
    expect(day.missing).toMatchObject([{ number: lost }]);
    expect(day.stops.map(({ number }) => number)).toEqual([here]);

    // مسحه وحده لا يغلق القضية
    expect((await show(lost)).statusCode).toBe(200);
    expect(await myDay()).toMatchObject({ missing: [] });
    const openCases = async () =>
      (await w.owner.query("select 1 from cases where closed_at is null")).rowCount;
    expect(await openCases()).toBe(1);
    expect((await close(2)).statusCode).toBe(200);
    expect(await openCases()).toBe(0);
  });

  test("الشاهد لا يراها أمامه: لا يكفي أن المندوب مسحها", async () => {
    const [number] = (await failed(1)) as [string];
    await show(number);
    expect((await report(number, w.cookies.witness)).statusCode).toBe(200);
    expect((await myDay()).missing).toHaveLength(1);
    expect((await close(0)).statusCode).toBe(200);
  });

  test("يبلّغ عما معه وحده", async () => {
    const [number] = (await failed(1)) as [string];
    expect((await report(number, w.cookies.courier2)).statusCode).toBeGreaterThanOrEqual(400);
    expect((await report(await w.stored())).statusCode).toBeGreaterThanOrEqual(400);
  });
});

describe("نقده", () => {
  const count = (amount: number) =>
    w.must<CashClosing>(cashier, "POST", `/api/couriers/${courier.id}/cash-counts`, {
      notes: notesOf(amount),
    });
  async function delivered() {
    const number = await w.stored();
    await w.goOut(courier, number);
    await w.accept(courier);
    await w.mustAct(w.cookies.courier, number, "deliver");
    await close(0);
  }

  test("يرى العدّ والفرق في هاتفه ويجيب، ويبقى أمامه بعد الإقفال", async () => {
    await delivered();
    const before = await myDay();
    expect(before.cashClosing).toBeNull();
    const { id, expected } = await count(40_000);
    // ما قيل له أن يسلّمه هو ما يُطلب منه
    expect(before.cash - before.commission).toBe(expected);
    expect((await myDay()).cashClosing).toMatchObject({
      ...{ id, counted: 40_000, difference: 40_000 - expected, canAnswer: true },
    });
    await w.must(w.cookies.courier, "POST", `/api/cash-closings/${id}/answer`, {
      answer: "agreed",
    });
    expect((await myDay()).cashClosing).toMatchObject({ canAnswer: false });
    expect((await myDay()).cashClosing?.closedAt).not.toBeNull();
    await w.passDays(1);
    await w.goOut(courier, await w.stored());
    await w.accept(courier);
    expect((await myDay()).cashClosing).toBeNull();
  });
});
