import {
  type BoxCheck,
  type BoxFlag,
  type BoxMove,
  type BranchBoard,
  type BranchDay,
  type BranchDayNow,
  type Case,
  notesOf,
  type Overview,
} from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { balances, putInBox, resetMoney } from "../../../test/money.ts";
import type { Person } from "../../../test/world.ts";
import { dayBefore } from "../dashboard/figures.ts";
import { workingDay } from "./working-day.ts";

let w: BranchWork;
let cashier: Person;
let cashierCookie: string;
let treasurer: Person;
let treasurerCookie: string;
let manager: string;
let courier: Person;

beforeAll(async () => {
  w = await createBranchWork();
  cashier = await w.addPerson("accountant", "branch", { branchId: w.basra.id });
  cashierCookie = await w.signIn(cashier);
  treasurer = await w.addPerson("accountant", "company");
  treasurerCookie = await w.signIn(treasurer);
  manager = w.cookies.manager;
  courier = w.people.courier;
});
beforeEach(() => resetMoney(w));
afterAll(() => w.close());

const post = (cookie: string, path: string, body?: object) =>
  w.call(cookie, "POST", `/api/${path}`, body);
const check = async (amount: number, cookie = cashierCookie): Promise<BoxCheck> =>
  (await post(cookie, "box-checks", { notes: notesOf(amount) })).json();
const now = () => w.must<BranchDayNow>(manager, "GET", `/api/branch-day?branchId=${w.basra.id}`);
const closeDay = (cookie = manager) =>
  post(cookie, "branch-days", { branchId: w.basra.id, note: null });
const openCases = async () =>
  (await w.must<{ items: Case[] }>(w.cookies.admin, "GET", "/api/cases?open=true")).items;
/** شحنة سُلّمت، ومعها 50,000 بذمة المندوب، ويومه ما زال مفتوحاً */
async function deliver(): Promise<string> {
  const number = await w.stored();
  await w.goOut(courier, number);
  await w.mustAct(w.cookies.courier, number, "deliver");
  return number;
}

test("يوم الفرع وسجل الأيام يتحققان من الحساب الحالي ونطاق الفرع", async () => {
  await putInBox(w, cashier.id, w.basra.id, 300_000);
  for (const path of ["/api/branch-day", "/api/branch-days"]) {
    const read = (id: string, branchId = w.basra.id) =>
      w.app.inject({
        method: "GET",
        url: `${path}?branchId=${branchId}`,
        headers: { "x-expected-user-id": id },
        cookies: { dahab_session: cashierCookie },
      });
    const valid = await read(cashier.id);
    expect(valid.statusCode).toBe(200);
    expect(valid.headers["cache-control"]).toContain("no-store");
    const changed = await read(treasurer.id);
    expect(changed.statusCode).toBe(409);
    expect(changed.json()).toMatchObject({ code: "work_changed" });
    expect(changed.body).not.toContain(cashier.id);
    expect((await read("bad")).statusCode).toBe(422);
    const foreign = await read(cashier.id, w.mosul.id);
    if (path === "/api/branch-day") expect(foreign.statusCode).toBe(422);
    else expect(foreign.json()).toMatchObject({ items: [] });
  }
});

describe("جرد الصندوق", () => {
  test("المطابق يُقفل في خطوة، والفرق ينتظر إعادة العدّ أو تثبيته", async () => {
    await putInBox(w, cashier.id, w.basra.id, 300_000);
    expect(await check(300_000)).toMatchObject({ difference: 0, closedAt: expect.any(String) });
    const short = await check(290_000);
    expect(short).toMatchObject({ expected: 300_000, difference: -10_000, closedAt: null });
    const again = await check(295_000);
    expect(again.id).toBe(short.id);
    expect(again.counts.map(({ total }) => total)).toEqual([290_000, 295_000]);
    const accepted = (
      await post(cashierCookie, `box-checks/${again.id}/accept`, { note: "عددته مرتين" })
    ).json();
    expect(accepted).toMatchObject({ closedAt: expect.any(String), caseId: expect.any(Number) });
    expect(await balances(w)).toMatchObject({ cash_box: 295_000, difference: 5000 });
    expect(await openCases()).toMatchObject([{ value: 5000, boxCheckId: again.id }]);
  });

  test("الزيادة أمانة، وصندوق الإدارة يُجرد مثل غيره", async () => {
    await putInBox(w, treasurer.id, null, 100_000);
    const { id } = await check(101_000, treasurerCookie);
    await post(treasurerCookie, `box-checks/${id}/accept`, { note: "زيادة" });
    expect(await balances(w)).toMatchObject({ cash_box: 101_000, customer_deposit: 1000 });
    expect(await openCases()).toMatchObject([{ kind: "cash_surplus", branchName: null }]);
    expect((await w.call(manager, "GET", "/api/cases?open=true")).json().items).toEqual([]);
  });

  test("من يغطي فرعاً له فيه صندوق: عدّ صندوق فرعه لا يمحو نقص الآخر", async () => {
    const person = await w.addPerson("accountant", "branch", { branchId: w.basra.id });
    const cookie = await w.signIn(person);
    await putInBox(w, person.id, w.basra.id, 300_000);
    await putInBox(w, person.id, w.najaf.id, 50_000);
    const { rows } = await w.owner.query<{ id: number }>(
      `insert into branch_covers(user_id,role,branch_id,starts_on,ends_on,reason,given_by,given_by_name)
       values ($1,'accountant',$2,current_date - 1,current_date + 2,'إجازة زميله',$3,'مدير')
       returning id`,
      [person.id, w.najaf.id, w.people.courier2.id],
    );
    const workAt = async (coverId: number | null) =>
      expect((await w.call(cookie, "PUT", "/api/auth/work", { coverId })).statusCode).toBe(200);
    await workAt(rows[0]?.id ?? 0);
    const there = await check(40_000, cookie);
    expect(there).toMatchObject({ branchId: w.najaf.id, difference: -10_000, closedAt: null });
    await workAt(null);
    const here = await check(300_000, cookie);
    expect(here).toMatchObject({ branchId: w.basra.id, closedAt: expect.any(String) });
    expect(here.counts.map(({ total }) => total)).toEqual([300_000]);
    const day = await w.must<BranchDayNow>(
      w.cookies.admin,
      "GET",
      `/api/branch-day?branchId=${w.najaf.id}`,
    );
    expect(day.boxes).toMatchObject([{ ownerId: person.id, state: "difference" }]);
    // ويثبّته من مكانه، فيُكتب في الفرع الذي نقص صندوقه
    const accepted = await post(cookie, `box-checks/${there.id}/accept`, { note: "نقص" });
    expect(accepted.json()).toMatchObject({ branchId: w.najaf.id, closedAt: expect.any(String) });
    expect(await openCases()).toMatchObject([{ value: 10_000, boxCheckId: there.id }]);
  });

  test("ما تحرك بعد الجرد لا يُثبّت فرقه", async () => {
    await putInBox(w, cashier.id, w.basra.id, 300_000);
    const { id } = await check(290_000);
    await putInBox(w, cashier.id, w.basra.id, 25_000);
    const res = await post(cashierCookie, `box-checks/${id}/accept`, { note: "نقص" });
    expect(res.json().code).toBe("box_moved");
  });
});

describe("ملاحظات المدير على الحركات", () => {
  const moves = async () =>
    (await w.must<{ items: BoxMove[] }>(manager, "GET", `/api/box-moves?branchId=${w.basra.id}`))
      .items;
  const flags = async (cookie = manager) =>
    (await w.must<{ items: BoxFlag[] }>(cookie, "GET", "/api/box-flags?open=true")).items;

  test("المؤشر عليها يبقى مالها في الفرع حتى يوضّحها المحاسب ويغلقها المدير", async () => {
    await putInBox(w, cashier.id, w.basra.id, 1_000_000);
    await putInBox(w, cashier.id, w.basra.id, 200_000);
    const [last] = await moves();
    expect(last).toMatchObject({ amount: 200_000, flagId: null });
    const flag = { entryId: last?.entryId, reason: "من أين؟" };
    expect((await post(cashierCookie, "box-flags", flag)).statusCode).toBe(403);
    expect((await post(w.cookies.mosulManager, "box-flags", flag)).statusCode).toBe(404);
    expect((await post(manager, "box-flags", flag)).statusCode).toBe(200);
    expect((await post(manager, "box-flags", flag)).json().code).toBe("already_flagged");
    const plan = () =>
      w.must<{ required: number }>(manager, "GET", `/api/remit-plan?branchId=${w.basra.id}`);
    expect((await plan()).required).toBe(500_000);

    const [open] = await flags(cashierCookie);
    expect(open).toMatchObject({ canExplain: true, canClear: false });
    expect((await post(manager, `box-flags/${open?.id}/clear`)).statusCode).toBe(403);
    await post(cashierCookie, `box-flags/${open?.id}/explain`, { explanation: "تمويل الصباح" });
    expect((await post(manager, `box-flags/${open?.id}/clear`)).statusCode).toBe(200);
    expect(await flags()).toEqual([]);
    expect((await plan()).required).toBe(700_000);
  });
});

describe("إقفال يوم الفرع", () => {
  test("ينتظر المندوبين والجرد، ثم يعتمده غير من جرد، ولا يُقفل مرتين", async () => {
    await deliver();
    expect(await now()).toMatchObject({
      canClose: false,
      couriers: [{ courierId: courier.id, state: "out", absentCaseId: null }],
    });
    expect((await closeDay()).json().code).toBe("not_ready");
    await w.closeDay(courier);
    await post(cashierCookie, `couriers/${courier.id}/cash-counts`, { notes: notesOf(48_000) });
    expect(await now()).toMatchObject({ couriers: [], boxes: [{ state: "waiting" }] });
    expect((await closeDay()).json().code).toBe("not_ready");
    await check(48_000);
    expect(await now()).toMatchObject({
      canClose: true,
      boxes: [{ ownerId: cashier.id, state: "checked", counted: 48_000 }],
    });
    expect((await closeDay(cashierCookie)).statusCode).toBe(403);
    const day = (await closeDay()).json<BranchDay>();
    expect(day.sums).toEqual({
      opening: 0,
      couriers: 48_000,
      funded: 0,
      payouts: 0,
      expenses: 0,
      sent: 0,
      other: 0,
      closing: 48_000,
    });
    expect((await closeDay()).json().code).toBe("day_closed");
    expect((await now()).closedAt).not.toBeNull();
  });

  test("فرع عمل أمس ولم يُقفل يظهر في رئيسية الإدارة، وفرع في عطلة لا يظهر", async () => {
    const unclosed = async (cookie: string) =>
      (await w.must<Overview>(cookie, "GET", "/api/overview")).unclosed;
    const board = async () =>
      (await w.must<BranchBoard>(treasurerCookie, "GET", "/api/overview/branches")).items;
    const ofBasra = async () =>
      (await board()).find(({ id }) => id === w.basra.id)?.isYesterdayClosed;
    await w.owner.query("delete from branch_days");
    expect(await unclosed(treasurerCookie)).toMatchObject({ count: 0, first: [] });
    expect(await ofBasra()).toBeNull();

    const yesterday = dayBefore(workingDay());
    await w.owner.query(
      "insert into branch_days (day, branch_id, out_for_delivery) values ($1, $2, 4)",
      [yesterday, w.basra.id],
    );
    expect(await unclosed(treasurerCookie)).toEqual({
      ...{ day: yesterday, count: 1 },
      first: [{ id: w.basra.id, name: w.basra.name }],
    });
    expect(await ofBasra()).toBe(false);
    const alone = await w.must<BranchBoard>(
      ...([treasurerCookie, "GET", "/api/overview/branches?show=unclosed"] as const),
    );
    expect(alone.items.map(({ id }) => id)).toEqual([w.basra.id]);
    // ويسبق في اللوحة من عنده شحنات متأخرة
    expect((await board())[0]?.id).toBe(w.basra.id);
    expect(await unclosed(w.cookies.store)).toBeNull();

    // من أقفل اليوم أقفل معه ما قبله
    await putInBox(w, cashier.id, w.basra.id, 100_000);
    await check(100_000);
    expect((await closeDay()).statusCode).toBe(200);
    expect(await unclosed(treasurerCookie)).toMatchObject({ count: 0, first: [] });
    expect(await ofBasra()).toBe(true);
  });

  test("أي حركة بعد الجرد تطلب جرداً جديداً", async () => {
    await putInBox(w, cashier.id, w.basra.id, 100_000);
    await check(100_000);
    expect((await now()).canClose).toBe(true);
    await putInBox(w, cashier.id, w.basra.id, 5000);
    expect((await now()).boxes).toMatchObject([{ state: "waiting" }]);
  });

  test("ما يحدث بعد الإقفال يدخل في اليوم التالي، والمجموع يتسلسل", async () => {
    await putInBox(w, cashier.id, w.basra.id, 100_000);
    await check(100_000);
    await closeDay();
    await putInBox(w, cashier.id, w.basra.id, 30_000);
    await check(130_000);
    await w.owner.query(`alter table branch_closings disable trigger branch_closings_no_change;
      update branch_closings set day = day - 1;
      alter table branch_closings enable trigger branch_closings_no_change`);
    const day = (await closeDay()).json<BranchDay>();
    expect(day.sums).toMatchObject({ opening: 100_000, other: 30_000, closing: 130_000 });
  });

  test("المندوب المنقطع لا يوقف الإقفال: قضية باسمه، ونقده بذمته", async () => {
    await deliver();
    const report = (cookie: string) =>
      post(cookie, `couriers/${courier.id}/absence`, { note: "هاتفه مغلق" });
    expect((await report(cashierCookie)).statusCode).toBe(403);
    expect((await report(manager)).statusCode).toBe(200);
    expect((await report(manager)).json().code).toBe("already_reported");
    await check(0);
    expect(await now()).toMatchObject({ canClose: true, couriers: [{ state: "out" }] });
    expect((await closeDay()).json<BranchDay>().absent).toBe(1);
    expect(await balances(w)).toMatchObject({ courier_cash: 50_000 });
    expect(await openCases()).toMatchObject([
      { kind: "courier_absent", value: 50_000, decisions: [] },
    ]);
  });

  test("بعد المدة يُقفل حسابه إدارياً: النقص باسمه، وحق التاجر جاهز", async () => {
    await deliver();
    await post(manager, `couriers/${courier.id}/absence`, { note: "هاتفه مغلق" });
    const [absence] = await openCases();
    // من قد يعدّ نقده إذا رجع لا يعرف كم هو
    for (const cookie of [cashierCookie, manager]) {
      const { items } = await w.must<{ items: Case[] }>(cookie, "GET", "/api/cases?open=true");
      expect(items).toMatchObject([{ kind: "courier_absent", value: null }]);
    }
    const { rows: logged } = await w.owner.query(
      "select after from audit_log where action = 'cash.courier_absent' order by id desc limit 1",
    );
    expect(JSON.stringify(logged)).not.toContain("50000");
    const settle = () =>
      post(manager, `cases/${absence?.id}/decision`, { decision: "settle_absent", note: "انقطع" });
    expect((await settle()).statusCode).toBe(403);
    await w.owner.query("update cases set created_at = created_at - interval '25 hours'");
    expect((await settle()).statusCode).toBe(200);
    expect(await balances(w)).toEqual({
      difference: 50_000,
      merchant_due: 45_000,
      fee_revenue: 5000,
      commission_expense: 2000,
      courier_commission: 2000,
    });
    const { rows } = await w.owner.query("select cash_at from merchant_dues");
    expect(rows[0].cash_at).not.toBeNull();
    expect(await openCases()).toMatchObject([
      { kind: "cash_shortage", value: 50_000, closingId: expect.any(Number) },
    ]);
  });

  test("عاد وأقفل نقده، فتُغلق قضية انقطاعه وحدها", async () => {
    await deliver();
    await post(manager, `couriers/${courier.id}/absence`, { note: "هاتفه مغلق" });
    await w.closeDay(courier);
    await post(cashierCookie, `couriers/${courier.id}/cash-counts`, { notes: notesOf(48_000) });
    expect(await openCases()).toEqual([]);
    const { rows } = await w.owner.query("select outcome from cases");
    expect(rows).toEqual([{ outcome: "came_back" }]);
  });

  test("حركة تصل أثناء الإقفال تقع في يوم واحد لا بين يومين", async () => {
    await putInBox(w, cashier.id, w.basra.id, 100_000);
    await check(100_000);
    const deposits = async () => {
      for (let i = 0; i < 5; i++) await putInBox(w, cashier.id, w.basra.id, 1000);
    };
    const [closed] = await Promise.all([closeDay(), deposits()]);
    const { rows } = await w.owner.query(
      `select coalesce(max(c.last_entry_id), 0) as last, (select count(*)::int from ledger_lines l
         join accounts a on a.id = l.account_id where a.kind = 'cash_box' and a.user_id = $1
           and l.entry_id > max(c.last_entry_id)) as later from branch_closings c`,
      [cashier.id],
    );
    if (closed.statusCode === 200) {
      expect(closed.json<BranchDay>().sums.closing + rows[0].later * 1000).toBe(105_000);
    } else {
      expect(closed.json().code).toBe("not_ready");
    }
  });
});

describe("صندوق صاحبه غائب", () => {
  const countFor = (cookie: string, amount: number, ownerId = cashier.id) =>
    post(cookie, "absent-boxes", { ownerId, branchId: w.basra.id, notes: notesOf(amount) });
  const witness = (cookie: string, id: number, takesCash: boolean) =>
    post(cookie, `box-checks/${id}/witness`, { takesCash, note: "صاحبه في المستشفى" });
  const boxOf = async ({ id }: Person) => (await now()).boxes.find(({ ownerId }) => ownerId === id);
  const waiting = (cookie: string) => w.must<BoxCheck[]>(cookie, "GET", "/api/box-witness");

  test("يتبع كل صندوق آخر من عدّه دون خلط صناديق لها الاسم نفسه", async () => {
    const first = await w.addPerson(
      "accountant",
      "branch",
      { branchId: w.basra.id },
      { fullName: "موظف الصندوق" },
    );
    const second = await w.addPerson(
      "accountant",
      "branch",
      { branchId: w.basra.id },
      { fullName: "موظف الصندوق" },
    );
    await putInBox(w, first.id, w.basra.id, 100_000);
    await putInBox(w, second.id, w.basra.id, 200_000);
    const a = (await countFor(manager, 90_000, first.id)).json<BoxCheck>();
    const b = (await countFor(manager, 190_000, second.id)).json<BoxCheck>();
    expect((await waiting(w.cookies.supervisor)).map((row) => row.id)).toEqual([a.id, b.id]);
    expect(await waiting(manager)).toEqual([]);
    const firstAgain = await check(95_000, await w.signIn(first));
    expect(firstAgain.id).toBe(a.id);
    expect(firstAgain.counts.map((row) => row.total)).toEqual([90_000, 95_000]);
    expect(await waiting(w.cookies.supervisor)).toMatchObject([
      { id: b.id, counts: [{ total: 190_000 }] },
    ]);
    const state = await now();
    expect(state.boxes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ ownerId: first.id, state: "difference", counted: null }),
        expect.objectContaining({ ownerId: second.id, state: "witness", counted: null }),
      ]),
    );
    expect(state.canClose).toBe(false);
  });

  test("يعدّه المدير ويشهد غيره، فيُقفل الفرع والفرق باسم صاحبه", async () => {
    await check(0);
    const gone = await w.addPerson("accountant", "branch", { branchId: w.basra.id });
    await putInBox(w, gone.id, w.basra.id, 300_000);
    await w.owner.query("update users set is_active = false where id = $1", [gone.id]);
    expect((await countFor(w.cookies.witness, 290_000, gone.id)).statusCode).toBe(403);
    expect((await countFor(w.cookies.mosulManager, 290_000, gone.id)).statusCode).toBe(404);
    expect((await countFor(manager, 0, courier.id)).statusCode).toBe(404);
    const counted = (await countFor(manager, 290_000, gone.id)).json<BoxCheck>();
    expect(counted).toMatchObject({ waitsFor: "witness", difference: -10_000 });
    expect((await now()).canClose).toBe(false);
    expect((await boxOf(gone))?.state).toBe("witness");

    expect(await waiting(manager)).toEqual([]);
    expect(await waiting(w.cookies.mosulManager)).toEqual([]);
    expect(await waiting(w.cookies.supervisor)).toMatchObject([{ id: counted.id }]);
    expect((await witness(manager, counted.id, false)).statusCode).toBe(403);
    expect((await witness(w.cookies.mosulManager, counted.id, false)).statusCode).toBe(404);
    expect((await witness(w.cookies.supervisor, counted.id, true)).statusCode).toBe(403);
    expect((await witness(w.cookies.supervisor, counted.id, false)).statusCode).toBe(200);
    expect(await balances(w)).toMatchObject({ cash_box: 290_000, difference: 10_000 });
    expect(await openCases()).toMatchObject([{ value: 10_000, boxCheckId: counted.id }]);
    const { rows } = await w.owner.query("select held_by_id from cases");
    expect(rows).toEqual([{ held_by_id: gone.id }]);
    expect((await closeDay()).statusCode).toBe(200);
  });

  test("الشاهد من موظفي النقد يستلمه، ويبقى صندوق الغائب مجروداً فارغاً", async () => {
    await putInBox(w, cashier.id, w.basra.id, 300_000);
    const { id } = (await countFor(manager, 300_000)).json<BoxCheck>();
    const taken = await witness(w.cookies.witness, id, true);
    expect(taken.statusCode, taken.body).toBe(200);
    expect(await boxOf(cashier)).toMatchObject({ state: "checked", counted: 0 });
    expect(await balances(w)).toMatchObject({ cash_box: 300_000 });
    const { rows } = await w.owner.query("select kind, status, received from cash_transfers");
    expect(rows).toEqual([{ kind: "handover", status: "received", received: "300000" }]);
  });

  test("رجع صاحبه قبل الشهادة: لا يثبّت عدّ غيره، ويعدّه هو", async () => {
    await putInBox(w, cashier.id, w.basra.id, 300_000);
    const { id } = (await countFor(manager, 290_000)).json<BoxCheck>();
    const accept = await post(cashierCookie, `box-checks/${id}/accept`, { note: "أعرفه" });
    expect(accept.json().code).toBe("counted_by_other");
    expect(await check(300_000)).toMatchObject({ id, closedAt: expect.any(String) });
    expect((await witness(w.cookies.supervisor, id, false)).statusCode).toBe(404);
  });

  test("ما تحرك بعد العدّ يُعدّ من جديد", async () => {
    await putInBox(w, cashier.id, w.basra.id, 300_000);
    const { id } = (await countFor(manager, 300_000)).json<BoxCheck>();
    await putInBox(w, cashier.id, w.basra.id, 1000);
    expect((await witness(w.cookies.supervisor, id, false)).json().code).toBe("box_moved");
  });
});

test("تغيّر الحساب يوقف أوامر الغياب والإقفال وقراءات لوحة المحاسب", async () => {
  const changed = async (path: string, payload?: Record<string, unknown>) => {
    const response = await w.app.inject({
      url: `/api/${path}`,
      method: payload ? "POST" : "GET",
      ...(payload ? { payload } : {}),
      headers: { "x-expected-user-id": courier.id },
      cookies: { dahab_session: payload ? manager : w.cookies.admin },
    });
    expect(response.json().code, path).toBe("work_changed");
    expect(response.statusCode, path).toBe(409);
  };
  const branchId = w.basra.id;
  await changed("branch-days", { branchId, note: null });
  await changed("absent-boxes", { ownerId: cashier.id, branchId, notes: notesOf(5000) });
  await changed(`couriers/${courier.id}/absence`, { note: "تعذّر الاتصال بالمندوب" });
  for (const path of [
    `remit-plan?branchId=${branchId}`,
    "remit-branches",
    "box-flags?open=true",
    "box-checks",
    "old-cash",
    `box-moves?branchId=${branchId}`,
    "cash-transfers?kind=remit&open=true",
    `payout-counts?branchId=${branchId}`,
    "official-fees",
    "reports/position",
    "reports/profits?from=2026-01-01&to=2026-01-02&by=branch",
    "reports/settlements?from=2026-01-01&to=2026-01-02",
  ])
    await changed(path);
});

test("تطابق الحساب يسبق فتح دفعة أو توريد أو اتخاذ قرار في جلسة أخرى", async () => {
  for (const [method, path] of [
    ["GET", "cash-transfers/1"],
    ["GET", "payouts/1"],
    ["GET", "payouts?view=approve"],
    ["POST", "payouts/1/approve"],
    ["POST", "box-flags/1/clear"],
    ["POST", `old-cash/${cashier.id}/merge`],
    ["POST", "cash-transfers/1/witness"],
  ] as const) {
    const response = await w.app.inject({
      method,
      url: `/api/${path}`,
      headers: { "x-expected-user-id": courier.id },
      cookies: { dahab_session: manager },
    });
    expect(response.statusCode, path).toBe(409);
    expect(response.json().code, path).toBe("work_changed");
  }
});

test("الجلسة المتغيرة لا تكتب جرداً أو توضيحاً أو تأشيراً على حركة", async () => {
  for (const [path, payload, cookie] of [
    ["box-checks", { notes: notesOf(5000) }, cashierCookie],
    ["box-checks/1/accept", { note: "راجعت المبلغ" }, cashierCookie],
    ["box-checks/1/undo", { note: null }, cashierCookie],
    ["box-flags", { entryId: 1, reason: "حركة للمراجعة" }, manager],
    ["box-flags/1/explain", { explanation: "تمويل الصباح" }, cashierCookie],
  ] as const) {
    const res = await w.app.inject({
      method: "POST",
      url: `/api/${path}`,
      payload,
      headers: { "x-expected-user-id": courier.id },
      cookies: { dahab_session: cookie },
    });
    expect(res.statusCode, path).toBe(409);
    expect(res.json().code, path).toBe("work_changed");
  }
});
