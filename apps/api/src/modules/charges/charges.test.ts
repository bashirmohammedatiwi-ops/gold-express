import type { BoxCheck, Case, CaseDetail, Charge, ChargeDetail } from "@dahab/shared";
import { notesOf } from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { balances, putInBox, resetMoney } from "../../../test/money.ts";
import type { Person } from "../../../test/world.ts";
import { checkLedger } from "../ledger-checks/nightly.ts";

let w: BranchWork;
let courier: Person;
let me: string;
let manager: string;
let region: string;
let hq: string;
let hq2: string;
let cashierPerson: Person;
let cashier: string;

beforeAll(async () => {
  w = await createBranchWork();
  courier = w.people.courier;
  me = w.cookies.courier;
  manager = w.cookies.manager;
  hq = w.cookies.admin;
  region = await w.signIn(await w.addPerson("region_manager", "region", { regionId: w.south.id }));
  hq2 = await w.signIn(await w.addPerson("hq_admin", "company"));
  cashierPerson = await w.addPerson("accountant", "branch", { branchId: w.basra.id });
  cashier = await w.signIn(cashierPerson);
});
beforeEach(() => resetMoney(w));
afterAll(() => w.close());

const post = (cookie: string, path: string, body: object) =>
  w.call(cookie, "POST", `/api/${path}`, body);
const step = (cookie: string, id: number, name: string, over: object = {}) =>
  post(cookie, `charges/${id}/steps`, { step: name, note: "سبب مكتوب", paper: null, ...over });
const mustStep = async (cookie: string, id: number, name: string, over: object = {}) => {
  const res = await step(cookie, id, name, over);
  if (res.statusCode !== 200) throw new Error(`${name}: ${res.body}`);
};
const read = (id: number, cookie = hq) => w.must<ChargeDetail>(cookie, "GET", `/api/charges/${id}`);
const caseFile = (id: number, cookie = hq) => w.must<CaseDetail>(cookie, "GET", `/api/cases/${id}`);
const PLAN = { amount: 10_000, monthlyWage: 50_000, instalment: 5_000 };
const passTime = async (id: number) => {
  await w.owner.query(
    "update charges set due_at = now() - interval '1 minute' where id = $1 and due_at is not null",
    [id],
  );
  await w.app.background.runNow("charge_deadlines");
};

/** سلّم 38,000 بدل 48,000، فبقي 10,000 نقصاً باسمه */
async function shortage(): Promise<number> {
  const number = await w.stored();
  await w.goOut(courier, number);
  await w.mustAct(me, number, "deliver");
  await w.closeDay(courier);
  const notes = { "25000": 1, "10000": 1, "1000": 3 };
  const closing = await w.must<{ id: number }>(
    w.cookies.witness,
    "POST",
    `/api/couriers/${courier.id}/cash-counts`,
    { notes },
  );
  const ended = await post(me, `cash-closings/${closing.id}/answer`, { answer: "agreed" });
  return ended.json().caseId;
}
const open = (cookie: string, caseId: number, over: object = {}) =>
  post(cookie, `cases/${caseId}/charges`, {
    userId: courier.id,
    ground: "gross_negligence",
    reason: "ترك الحقيبة مفتوحة، ومعها صور الكاميرا",
    ...over,
  });
async function opened(caseId: number, over: object = {}): Promise<number> {
  const res = await open(manager, caseId, over);
  if (res.statusCode !== 201) throw new Error(res.body);
  return res.json().id;
}
/** نقص ثان على الشخص نفسه، بلا إعادة يوم عمل كامل */
async function openCashCaseOf({ id }: Person): Promise<number> {
  const { rows } = await w.owner.query<{ id: number }>(
    `insert into cases (kind, branch_id, held_by_id, held_by_name, value, note, closing_id)
     select 'cash_shortage', branch_id, $1, 'مندوب', 10000, 'نقص ثان', closing_id
     from cases where kind = 'cash_shortage' limit 1 returning id`,
    [id],
  );
  return rows[0]?.id ?? 0;
}
const earn = (amount: number) =>
  w.owner.query(
    `select post_entry('delivery', now(), $1, null, null, null, 'اختبار', null, $2::jsonb)`,
    [
      w.basra.id,
      JSON.stringify([
        { kind: "courier_commission", user_id: courier.id, amount: -amount },
        { kind: "commission_expense", branch_id: w.basra.id, amount },
      ]),
    ],
  );
/** حتى القرار الأول */
async function decided(plan: object = PLAN) {
  const caseId = await shortage();
  const id = await opened(caseId);
  await mustStep(me, id, "reply", { note: "لم تكن الحقيبة معي" });
  await mustStep(region, id, "decide", plan);
  return { caseId, id };
}
async function owed(plan: object = PLAN) {
  const { caseId, id } = await decided(plan);
  await mustStep(me, id, "agree");
  return { caseId, id };
}

describe("الإجراء قبل أي تحميل", () => {
  test("لا قرار قبل رده أو نهاية مهلته، وغير مديره يقرر", async () => {
    const caseId = await shortage();
    const id = await opened(caseId);
    expect(await read(id)).toMatchObject({ stage: "reply", value: 10_000, amount: null });
    expect((await step(region, id, "decide", PLAN)).statusCode).toBe(403);
    await passTime(id);
    expect(await read(id)).toMatchObject({ stage: "decision" });
    expect((await step(manager, id, "decide", PLAN)).statusCode).toBe(403);
    // من لم يرد في مهلته يُسمع قبل القرار
    await mustStep(me, id, "reply", { note: "كنت مريضاً" });
    await mustStep(region, id, "decide", PLAN);
    const charge = await read(id);
    expect(charge).toMatchObject({ stage: "objection", amount: 10_000, remaining: 10_000 });
    expect(charge.events.map(({ kind }) => kind)).toEqual([
      "opened",
      "no_reply",
      "reply",
      "decide",
    ]);
    // لا شيء عليه حتى يوافق
    expect(await balances(w)).toMatchObject({ difference: 10_000 });
    expect(await balances(w)).not.toHaveProperty("employee_debt");
  });

  test("يعترض مرة واحدة ضمن مهلته، وينظر فيه من الإدارة من لم يقرر، ولا يزيد عليه", async () => {
    const caseId = await shortage();
    const id = await opened(caseId);
    await mustStep(me, id, "reply");
    await mustStep(hq, id, "decide", PLAN);
    await mustStep(me, id, "object", { note: "المبلغ أكبر من خطئي" });
    expect((await step(hq, id, "review", PLAN)).statusCode).toBe(403);
    expect((await step(region, id, "review", PLAN)).statusCode).toBe(403);
    const more = await step(hq2, id, "review", { ...PLAN, amount: 10_250 });
    expect(more.json().fields).toHaveProperty("amount");
    await mustStep(hq2, id, "review", { ...PLAN, amount: 4_000, instalment: 4_000 });
    expect(await read(id)).toMatchObject({ stage: "consent", amount: 4_000 });
    expect((await step(me, id, "object")).statusCode).toBe(403);
  });

  test("بعد مهلة الاعتراض لا يعترض، ويبقى المبلغ بلا أثر حتى يوافق", async () => {
    const { id, caseId } = await decided();
    await w.owner.query("update charges set due_at = now() - interval '1 minute'");
    expect((await step(me, id, "object")).statusCode).toBe(403);
    await passTime(id);
    expect(await read(id)).toMatchObject({ stage: "consent", dueAt: null });
    expect(await caseFile(caseId)).toMatchObject({ closedAt: null, stage: "decided" });
    expect(await balances(w)).toMatchObject({ difference: 10_000 });
  });

  test("القسط لا يتجاوز خُمس أجره، ولو توزع على قضيتين", async () => {
    const id = await opened(await shortage());
    await mustStep(me, id, "reply");
    const over = await step(region, id, "decide", { ...PLAN, instalment: 10_000 + 250 });
    expect(over.json().fields).toHaveProperty("instalment");
    const large = await step(region, id, "decide", { ...PLAN, monthlyWage: 20_000 });
    expect(large.json().fields).toHaveProperty("instalment");
    await mustStep(region, id, "decide", { ...PLAN, instalment: 10_000 });

    const again = await openCashCaseOf(courier);
    const second = await opened(again);
    await mustStep(me, second, "reply");
    const both = await step(region, second, "decide", { ...PLAN, instalment: 250 });
    expect(both.json().fields.instalment).toContain("أقصى قسط له في الشهر 0");
  });

  test("من لا علاقة له لا يراه، وصاحبه لا يفتحه على نفسه ولا يقرر فيه", async () => {
    const caseId = await shortage();
    expect((await open(w.cookies.mosulManager, caseId)).statusCode).toBe(404);
    expect((await open(cashier, caseId)).statusCode).toBe(403);
    expect(
      (await open(manager, caseId, { userId: w.people.courier2.id })).json().fields,
    ).toHaveProperty("userId");
    const id = await opened(caseId);
    expect((await open(region, caseId)).json().code).toBe("not_chargeable");
    const url = `/api/charges/${id}`;
    for (const cookie of [w.cookies.courier2, w.cookies.mosulManager, w.cookies.store]) {
      expect((await w.call(cookie, "GET", url)).statusCode).toBe(404);
    }
    expect(await w.must<Charge[]>(me, "GET", "/api/my-charges")).toMatchObject([
      { id, steps: ["reply"] },
    ]);
    expect(await w.must<Charge[]>(w.cookies.courier2, "GET", "/api/my-charges")).toEqual([]);
    expect((await step(me, id, "drop")).statusCode).toBe(403);
  });
});

describe("كيف ينتهي", () => {
  test("موافقته تجعله ديناً، وما بقي من النقص على الشركة، وتُغلق القضية", async () => {
    const { caseId, id } = await decided({ ...PLAN, amount: 4_000, instalment: 4_000 });
    expect((await step(manager, id, "agree")).json().fields).toHaveProperty("paper");
    // من قرر لا يسجل الموافقة بدله
    expect((await step(region, id, "agree", { paper: "12" })).statusCode).toBe(403);
    await mustStep(manager, id, "agree", { paper: "ورقة 12" });
    const after = await balances(w);
    expect(after).toMatchObject({ employee_debt: 4_000, difference_expense: 6_000 });
    expect(after).not.toHaveProperty("difference");
    expect(await caseFile(caseId)).toMatchObject({ outcome: "employee_bears" });
    expect(await read(id)).toMatchObject({ stage: "instalments", remaining: 4_000 });
  });

  test("الحكم من الإدارة ومعه رقمه، بعد أن رفض أن يوافق", async () => {
    const { id } = await decided();
    await passTime(id);
    expect((await step(region, id, "rule", { ...PLAN, paper: "7" })).statusCode).toBe(403);
    expect((await step(hq, id, "rule", PLAN)).json().fields).toHaveProperty("paper");
    await mustStep(hq, id, "rule", { ...PLAN, paper: "حكم 7" });
    expect(await balances(w)).toMatchObject({ employee_debt: 10_000 });
  });

  test("أُعفي: النقص على الشركة، ولا يُعاد تحميله", async () => {
    const caseId = await shortage();
    const id = await opened(caseId);
    // قضية ينتظرها إجراء لا تُحسم من الباب الآخر
    expect((await caseFile(caseId, region)).decisions).toEqual([]);
    await mustStep(region, id, "drop", { note: "خطأ بسيط" });
    expect(await balances(w)).toMatchObject({ difference_expense: 10_000 });
    expect(await caseFile(caseId, manager)).toMatchObject({
      outcome: "company_bears",
      chargeable: null,
    });
  });

  test("وصل النقد قبل القرار: ينتهي الإجراء بلا دين", async () => {
    const caseId = await shortage();
    const id = await opened(caseId);
    const found = { decision: "cash_found", note: "كان في السيارة" };
    expect((await post(cashier, `cases/${caseId}/decision`, found)).statusCode).toBe(200);
    expect(await read(id)).toMatchObject({ stage: "dropped", remaining: 0 });
    expect(await balances(w)).toMatchObject({ cash_box: 48_000 });
  });
});

describe("السداد", () => {
  test("نقداً في صندوق المحاسب، ولا تُسجل الدفعة مرتين", async () => {
    const { id } = await owed();
    const pay = { amount: 5_000, remaining: 10_000 };
    expect((await step(me, id, "pay", pay)).statusCode).toBe(403);
    const both = await Promise.all([step(cashier, id, "pay", pay), step(cashier, id, "pay", pay)]);
    expect(both.map(({ statusCode }) => statusCode).sort()).toEqual([200, 409]);
    const { dueAt, openedAt } = await read(id);
    // القسط الأول دُفع، فالموعد القادم بعد شهرين من موافقته
    expect(new Date(dueAt ?? 0).getTime() - new Date(openedAt).getTime()).toBeGreaterThan(
      55 * 86_400_000,
    );
    const more = await step(cashier, id, "pay", { amount: 5_250, remaining: 5_000 });
    expect(more.json().fields).toHaveProperty("amount");
    await mustStep(cashier, id, "pay", { amount: 5_000, remaining: 5_000 });
    expect(await read(id)).toMatchObject({ stage: "settled", paid: 10_000, dueAt: null });
    expect(await balances(w)).not.toHaveProperty("employee_debt");
  });

  test("من عمولته بقدر ما استحق، وضمن خُمس أجره في الشهر", async () => {
    const { id } = await owed({ ...PLAN, monthlyWage: 5_000, instalment: 1_000 });
    const none = await step(cashier, id, "deduct", { amount: 1_000, remaining: 10_000 });
    expect(none.json().fields.amount).toContain("عمولته المستحقة الآن 0");
    await earn(2_000);
    const over = await step(cashier, id, "deduct", { amount: 1_250, remaining: 10_000 });
    expect(over.json().fields.amount).toContain("1,000");
    await mustStep(cashier, id, "deduct", { amount: 750, remaining: 10_000 });
    const again = await step(cashier, id, "deduct", { amount: 500, remaining: 9_250 });
    expect(again.json().fields.amount).toContain("250");
    expect(await balances(w)).toMatchObject({ courier_commission: 1_250, employee_debt: 9_250 });
  });

  test("لا يُخصم من عمولة ونقد المندوب يُعدّ، لأنها محسوبة فيه", async () => {
    const { id } = await owed({ ...PLAN, instalment: 1_000 });
    await earn(1_000);
    await w.owner.query("delete from courier_days");
    const number = await w.stored();
    await w.goOut(courier, number);
    await w.mustAct(me, number, "deliver");
    await w.closeDay(courier);
    const { id: closing } = await w.must<{ id: number }>(
      w.cookies.witness,
      "POST",
      `/api/couriers/${courier.id}/cash-counts`,
      { notes: { "25000": 1, "10000": 2, "1000": 1 } },
    );
    const deduct = () => step(cashier, id, "deduct", { amount: 500, remaining: 10_000 });
    expect((await deduct()).json().code).toBe("counting_open");
    await post(me, `cash-closings/${closing}/answer`, { answer: "agreed" });
    expect(await balances(w)).not.toHaveProperty("courier_commission");
    // أخذها كلها عند الإقفال
    expect((await deduct()).json().fields.amount).toContain("0");
  });

  test("وصل النقد بعد أن سدد: يسقط الدين، ويعود إليه ما دفعه", async () => {
    const { caseId, id } = await owed({ ...PLAN, amount: 6_000, instalment: 6_000 });
    await mustStep(cashier, id, "pay", { amount: 6_000, remaining: 6_000 });
    const late = (amount: number, remaining: number) =>
      post(cashier, `cases/${caseId}/late-cash`, { amount, remaining, note: "وُجد في السيارة" });
    expect((await caseFile(caseId, cashier)).lateCash).toBe(10_000);
    expect((await late(10_250, 10_000)).json().fields).toHaveProperty("amount");
    expect((await late(8_000, 10_000)).statusCode).toBe(200);
    expect((await late(2_000, 10_000)).json().code).toBe("changed");
    // 6,000 كانت عليه، و2,000 من حصة الشركة
    expect(await read(id)).toMatchObject({ stage: "refund", remaining: -6_000 });
    expect(await balances(w)).toMatchObject({ difference_expense: 2_000, employee_debt: -6_000 });
    await mustStep(cashier, id, "refund");
    expect(await read(id)).toMatchObject({ stage: "settled", remaining: 0, paid: 0 });
    expect(await balances(w)).not.toHaveProperty("employee_debt");
  });

  test("نقص حُسم على الشركة ثم وصل نقده", async () => {
    const caseId = await shortage();
    await post(manager, `cases/${caseId}/decision`, { decision: "company_bears", note: "بسيط" });
    const body = { amount: 10_000, remaining: 10_000, note: "وُجد" };
    expect((await post(cashier, `cases/${caseId}/late-cash`, body)).statusCode).toBe(200);
    expect(await balances(w)).toMatchObject({ cash_box: 48_000 });
    expect(await balances(w)).not.toHaveProperty("difference_expense");
    expect((await post(cashier, `cases/${caseId}/late-cash`, body)).json().code).toBe(
      "nothing_missing",
    );
  });
});

describe("عن تعويض دفعناه", () => {
  const paidLoss = async () => {
    const number = await w.stored();
    await w.mustAct(manager, number, "declare_lost", { note: "محضر" });
    const { items } = await w.must<{ items: Case[] }>(hq, "GET", `/api/cases?number=${number}`);
    const caseId = items[0]?.id ?? 0;
    const claim = (await caseFile(caseId)).compensations[0]?.id;
    for (const name of ["approve", "accept"]) {
      const res = await post(hq, `compensations/${claim}/steps`, { step: name, note: "ثبت" });
      expect(res.statusCode).toBe(200);
    }
    return { number, caseId, claim };
  };

  test("ت2: يُسترد من الموظف، وإذا رجعت الشحنة إلى تاجرها يسقط عنه", async () => {
    const { number, caseId, claim } = await paidLoss();
    expect((await caseFile(caseId, manager)).chargeable).toEqual({ userId: null, value: 45_000 });
    const id = await opened(caseId);
    await mustStep(me, id, "reply");
    await mustStep(region, id, "decide", {
      amount: 45_000,
      monthlyWage: 300_000,
      instalment: 45_000,
    });
    await mustStep(me, id, "agree");
    await mustStep(cashier, id, "pay", { amount: 20_000, remaining: 45_000 });
    expect(await balances(w)).toMatchObject({
      compensation_expense: 45_000,
      compensation_recovery: 45_000,
      employee_debt: 25_000,
    });
    await w.scanAll(w.cookies.store, "stocktake", [number]);
    const back = await post(hq, `compensations/${claim}/steps`, { step: "take_back", note: "نعم" });
    expect(back.statusCode).toBe(200);
    expect(await read(id)).toMatchObject({ stage: "refund", remaining: -20_000 });
    expect(await balances(w)).not.toHaveProperty("compensation_recovery");
  });
});

test("الفحص الليلي يطابق ذمم الموظفين بإجراءاتها", async () => {
  await owed();
  const failures = async () =>
    (await w.db.asSystem((tx) => checkLedger(tx, "2026-01-01"))).find(
      ({ code }) => code === "employee_debts",
    )?.failures;
  expect(await failures()).toBe(0);
  await w.owner.query("update charges set paid = 250");
  expect(await failures()).toBe(1);
});

test("جرد المحاسب الناقص يُحمّل عليه، ولا يستلم قسطه بنفسه", async () => {
  await putInBox(w, cashierPerson.id, w.basra.id, 100_000);
  const check = await w.must<BoxCheck>(cashier, "POST", "/api/box-checks", {
    notes: notesOf(90_000),
  });
  const { caseId } = (
    await post(cashier, `box-checks/${check.id}/accept`, { note: "ناقص" })
  ).json();
  const id = await opened(caseId, { userId: cashierPerson.id });
  await mustStep(cashier, id, "reply");
  await mustStep(region, id, "decide", PLAN);
  await mustStep(cashier, id, "agree");
  const pay = { amount: 5_000, remaining: 10_000 };
  expect((await step(cashier, id, "pay", pay)).statusCode).toBe(403);
  await mustStep(w.cookies.witness, id, "pay", pay);
});

test("نقص على مدير الفرع: القرار للإدارة وحدها، لا لمديره المباشر", async () => {
  const caseId = await shortage();
  const boss = await w.addPerson("branch_manager", "branch", { branchId: w.basra.id });
  await w.owner.query("update cases set held_by_id = $1 where id = $2", [boss.id, caseId]);
  const res = await open(region, caseId, { userId: boss.id });
  expect(res.statusCode).toBe(201);
  const { id } = res.json();
  await mustStep(await w.signIn(boss), id, "reply");
  const region2 = await w.signIn(
    await w.addPerson("region_manager", "region", { regionId: w.south.id }),
  );
  expect((await read(id, region2)).steps).not.toContain("decide");
  expect((await step(region2, id, "decide", PLAN)).statusCode).toBe(403);
  await mustStep(hq, id, "decide", PLAN);
  expect(await read(id)).toMatchObject({ stage: "objection", amount: 10_000 });
});
