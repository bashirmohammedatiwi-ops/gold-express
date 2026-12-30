import type {
  Case,
  CashClosing,
  DeskRow,
  NoteCounts,
  Overview,
  Shipment,
  ShipmentList,
} from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { balances, resetMoney } from "../../../test/money.ts";
import type { Person } from "../../../test/world.ts";

let w: BranchWork;
let courier: Person;
let cashier: string;
let regionManager: string;
let cashier2: string;

beforeAll(async () => {
  w = await createBranchWork();
  courier = w.people.courier;
  cashier = w.cookies.witness;
  regionManager = await w.signIn(
    await w.addPerson("region_manager", "region", { regionId: w.south.id }),
  );
  cashier2 = await w.signIn(await w.addPerson("accountant", "branch", { branchId: w.basra.id }));
});
beforeEach(() => resetMoney(w));
afterAll(() => w.close());

/** يخرج المندوب بشحنة ويسلّمها، والمشرف يؤكد شحناته */
async function delivered(over: object = {}): Promise<string> {
  const number = await w.stored(over);
  await w.goOut(courier, number);
  await w.proveDoor(number);
  await w.mustAct(w.cookies.courier, number, "deliver");
  return number;
}
const confirmDay = async () => expect((await w.closeDay(courier)).statusCode).toBe(200);
const count = (cookie: string, notes: NoteCounts) =>
  w.call(cookie, "POST", `/api/couriers/${courier.id}/cash-counts`, { notes });
const counted = async (notes: NoteCounts): Promise<CashClosing> =>
  (await count(cashier, notes)).json();
const post = (cookie: string, closing: CashClosing, action: string, body: object) =>
  w.call(cookie, "POST", `/api/cash-closings/${closing.id}/${action}`, body);
const desk = async () =>
  (await w.must<DeskRow[]>(cashier, "GET", `/api/cash-desk?branchId=${w.basra.id}`)).find(
    ({ courierId }) => courierId === courier.id,
  );
const THE_48: NoteCounts = { "25000": 1, "10000": 2, "1000": 3 };
const THE_38: NoteCounts = { "25000": 1, "10000": 1, "1000": 3 };

describe("قيد التسليم", () => {
  test("شحنة 50,000 وأجرتها 5,000: على المندوب 50,000، وللتاجر 45,000، والأجرة إيراد", async () => {
    await delivered();
    expect(await balances(w)).toEqual({
      courier_cash: 50_000,
      merchant_due: 45_000,
      fee_revenue: 5000,
      commission_expense: 2000,
      courier_commission: 2000,
    });
  });

  test("إلغاء التسليم قبل الإقفال يمحو أثره، وتسليمها من جديد لا يكرره", async () => {
    const number = await delivered();
    await w.mustAct(w.cookies.manager, number, "correct_delivery", { note: "شحنة أخرى" });
    expect(await balances(w)).toEqual({});
    await w.mustAct(w.cookies.courier, number, "deliver");
    expect(await balances(w)).toMatchObject({ courier_cash: 50_000, merchant_due: 45_000 });
  });

  test("بعد إقفال اليوم يُلغى ولا يُصحح، وينتظر عدّ النقد", async () => {
    const number = await delivered();
    const operations = async () =>
      (await w.must<Shipment>(w.cookies.manager, "GET", `/api/shipments/${number}`)).operations;
    expect(await operations()).toContain("correct_delivery");
    await confirmDay();
    expect(await operations()).toContain("cancel_delivery");
    expect(await operations()).not.toContain("correct_delivery");
    const cancel = async () =>
      (await w.act(w.cookies.manager, number, "cancel_delivery", { note: "ينكر" })).json();
    expect((await cancel()).code).toBe("cash_waiting");
    await count(cashier, THE_38);
    expect((await cancel()).code).toBe("cash_waiting");
  });

  test("إلغاؤه بعد الإقفال يحفظ نقده أمانة، وينقص مستحق التاجر", async () => {
    const number = await delivered();
    await confirmDay();
    await counted(THE_48);
    await w.mustAct(w.cookies.manager, number, "cancel_delivery", { note: "الزبون لم يستلم" });
    expect(await balances(w)).toEqual({
      cash_box: 48_000,
      customer_deposit: 50_000,
      commission_expense: 2000,
    });
    // الأمانة لا تبقى بلا صاحب: قضية تنتهي بإعادتها
    const { items } = await w.must<{ items: Case[] }>(
      w.cookies.manager,
      "GET",
      "/api/cases?open=true",
    );
    expect(items).toMatchObject([
      {
        kind: "cash_surplus",
        number,
        value: 50_000,
        // هو من ألغى التسليم، فلا يسدد به دين المندوب
        decisions: ["approve_return", "never_collected", "kept_goods"],
      },
    ]);
  });

  test("مندوب بعمولته الخاصة، وآخر براتب وحده", async () => {
    const pay = `/api/couriers/${courier.id}/pay`;
    const change = (cookie: string, commission: number | null) =>
      w.call(cookie, "PUT", pay, { commission, takesAtClosing: true, cashLimit: null });
    expect((await change(w.cookies.supervisor, 9000)).statusCode).toBe(403);
    expect((await change(w.cookies.mosulManager, 9000)).statusCode).toBe(404);
    const { regionId } = w.najaf;
    if (regionId === null) throw new Error("no region");
    const region = await w.signIn(await w.addPerson("region_manager", "region", { regionId }));
    for (const cookie of [w.cookies.admin, region, w.cookies.manager]) {
      expect((await change(cookie, 3000)).statusCode).toBe(200);
    }
    await delivered();
    expect(await balances(w)).toMatchObject({ courier_commission: 3000 });
    await change(w.cookies.manager, 0);
    await delivered();
    expect(await balances(w)).toMatchObject({ courier_commission: 3000 });
    expect(await w.must(w.cookies.manager, "GET", pay)).toMatchObject({
      commission: 0,
      takesAtClosing: true,
      branchCommission: 2000,
      cashLimit: null,
      branchCashLimit: 3_000_000,
    });
  });

  test("أجرة الراجع من أرقام الفرع تُخصم من التاجر عند تسليمه الراجع", async () => {
    await w.must(w.cookies.admin, "PUT", "/api/work-rules", {
      branchId: null,
      rules: { returnFee: 1000 },
      daysOff: null,
    });
    const number = await w.stored({}, w.najaf);
    await w.owner.query(`update shipments set direction = 'return' where number = $1`, [number]);
    await w.returnToMerchant(w.cookies.najafStore, number, w.najaf);
    expect(await balances(w)).toEqual({ merchant_due: -1000, fee_revenue: 1000 });
  });
});

describe("عمولة تسليم أُلغي", () => {
  const cancel = (number: string) =>
    w.mustAct(w.cookies.manager, number, "cancel_delivery", { note: "الزبون لم يستلم" });

  test("عمولة أخذها لا تُسترد من عمولة شحنة أخرى بعدها", async () => {
    const paid = await delivered();
    await confirmDay();
    await counted(THE_48);
    await w.owner.query("delete from courier_days");
    await delivered();
    await cancel(paid);
    expect(await balances(w)).toMatchObject({ courier_commission: 2000, commission_expense: 4000 });
  });

  test("تصحيح شحنة قبلها لا يغيّر ما بقي من عمولتها", async () => {
    const first = await delivered();
    const second = await delivered();
    await w.mustAct(w.cookies.manager, first, "correct_delivery", { note: "لم يستلمها" });
    await w.mustAct(w.cookies.courier, first, "fail_attempt", { reason: "no_answer" });
    await w.mustAct(w.cookies.store, first, "back_to_warehouse");
    await confirmDay();
    await counted(THE_48);
    await w.owner.query("delete from courier_days");
    await delivered();
    await cancel(second);
    expect(await balances(w)).toMatchObject({ courier_commission: 2000, commission_expense: 4000 });
  });

  test("ما أُلغي بعدها لا يُحسب من عمولات ما بعدها", async () => {
    const first = await delivered({ codAmount: 1000 });
    await confirmDay();
    await counted({});
    await w.owner.query("delete from courier_days");
    const second = await delivered({ codAmount: 0 });
    await confirmDay();
    await cancel(second);
    await cancel(first);
    expect(await balances(w)).not.toHaveProperty("courier_commission");
  });

  test("شحنة بلا نقد أُخذت عمولتها من نقد غيرها، فإلغاؤها لا يستردها", async () => {
    const free = await delivered({ codAmount: 0 });
    await delivered();
    await confirmDay();
    await counted({ "25000": 1, "10000": 2, "1000": 1 });
    await cancel(free);
    expect(await balances(w)).toMatchObject({ commission_expense: 4000 });
  });

  test("ما ثُبّت من عمولته في عدّ مفتوح لا يتغير قبل أن ينتهي", async () => {
    const number = await delivered();
    await confirmDay();
    await counted(THE_48);
    await w.owner.query("delete from courier_days");
    await delivered();
    await confirmDay();
    await count(cashier, THE_38);
    const res = await w.act(w.cookies.manager, number, "cancel_delivery", { note: "ينكر" });
    expect(res.json().code).toBe("cash_waiting");
  });

  test("ما أخذ بعضه من نقده يتوقف باقيه وحده", async () => {
    const number = await delivered({ codAmount: 1000 });
    await confirmDay();
    await counted({});
    expect(await balances(w)).toMatchObject({ courier_commission: 1000 });
    await cancel(number);
    const after = await balances(w);
    expect(after).not.toHaveProperty("courier_commission");
    expect(after).toMatchObject({ commission_expense: 1000 });
  });
});

describe("من بعهدته نقد يبقى في فرعه ودوره", () => {
  const move = (person: Person, placement: object) =>
    w.call(w.cookies.admin, "PATCH", `/api/users/${person.id}`, { placement });

  test("لا يُنقل المندوب ولا يتغير دوره قبل أن يُعدّ نقده", async () => {
    await delivered();
    await confirmDay();
    const elsewhere = {
      role: "courier",
      scope: "branch",
      branchId: w.mosul.id,
      regionId: null,
      stationId: null,
    };
    expect((await move(courier, elsewhere)).json().code).toBe("holds_cash");
    const office = { ...elsewhere, role: "operations", branchId: w.basra.id };
    expect((await move(courier, office)).json().code).toBe("holds_cash");
  });

  test("ولا المحاسب قبل أن يخلو صندوقه، ولا من بدأ عدّاً ولم ينهه", async () => {
    const person = await w.addPerson("accountant", "branch", { branchId: w.basra.id });
    const cookie = await w.signIn(person);
    const office = {
      role: "operations",
      scope: "branch",
      branchId: w.basra.id,
      regionId: null,
      stationId: null,
    };
    await delivered();
    await confirmDay();
    await count(cookie, THE_38);
    expect((await move(person, office)).json().code).toBe("counting_open");
    await count(cookie, THE_48);
    expect((await move(person, office)).json().code).toBe("holds_cash");
  });

  test("ودور يحمل أصحابه نقداً لا يُنزع منه حمل الشحنات", async () => {
    const role = {
      label: "مندوب مساء",
      hint: "يوصل بعد العصر",
      scopes: ["branch"],
      permissions: ["shipments.read", "shipments.carry"],
      grants: [],
      requiresMfa: false,
    };
    const { key } = await w.must<{ key: string }>(w.cookies.admin, "POST", "/api/roles", role);
    await delivered();
    await w.owner.query("update users set role = $1 where id = $2", [key, courier.id]);
    const change = () =>
      w.call(w.cookies.admin, "PUT", `/api/roles/${key}`, {
        ...role,
        permissions: ["shipments.read"],
      });
    expect((await change()).statusCode).toBe(422);
    await w.owner.query("update users set role = 'courier' where id = $1", [courier.id]);
    expect((await change()).statusCode).toBe(200);
  });
});

describe("عدّ نقد المندوب", () => {
  test("لا يُعدّ قبل أن يؤكد المشرف شحناته، ولا يظهر أي مبلغ قبل العدّ", async () => {
    await delivered();
    expect((await count(cashier, THE_48)).json().code).toBe("day_open");
    expect(await desk()).toMatchObject({ state: "out" });
    await confirmDay();
    expect(await desk()).toMatchObject({ state: "waiting", counted: null, difference: null });
  });

  test("عدّ يطابق المطلوب يُقفل في اللحظة نفسها، والعمولة خُصمت من نقده", async () => {
    await delivered();
    await confirmDay();
    expect(await counted(THE_48)).toMatchObject({
      owed: 50_000,
      commission: 2000,
      expected: 48_000,
      difference: 0,
      shipments: 1,
      closedAt: expect.any(String),
    });
    expect(await balances(w)).toEqual({
      cash_box: 48_000,
      merchant_due: 45_000,
      fee_revenue: 5000,
      commission_expense: 2000,
    });
    expect(await desk()).toMatchObject({ state: "closed", counted: 48_000, difference: 0 });
    expect((await count(cashier, THE_48)).json().code).toBe("no_cash");
  });

  test("من يأخذ عمولته آخر الشهر يسلّم كل ما قبضه", async () => {
    await w.owner.query(
      `insert into courier_setups (courier_id, takes_commission_at_closing) values ($1, false)`,
      [courier.id],
    );
    await delivered();
    await confirmDay();
    expect(await counted({ "50000": 1 })).toMatchObject({ expected: 50_000, difference: 0 });
    expect(await balances(w)).toMatchObject({ courier_commission: 2000 });
  });

  test("نقص 10,000 وأكد المندوب العدّ: يُقفل، وتُفتح قضية، وحق التاجر جاهز", async () => {
    await delivered();
    await confirmDay();
    const closing = await counted(THE_38);
    expect(closing).toMatchObject({ difference: -10_000, closedAt: null, canRecount: true });
    expect(await desk()).toMatchObject({ state: "counted", counted: null });
    const ended = await post(w.cookies.courier, closing, "answer", { answer: "agreed" });
    expect(ended.json()).toMatchObject({ counted: 38_000, caseId: expect.any(Number) });
    expect(await balances(w)).toMatchObject({
      cash_box: 38_000,
      difference: 10_000,
      merchant_due: 45_000,
    });
    const { rows } = await w.owner.query("select cash_at from merchant_dues");
    expect(rows).toEqual([{ cash_at: expect.any(Date) }]);
  });

  test("عدّ أول ناقص ثم إعادته صحيحة: يُعتمد الثاني، ويبقى العدّان", async () => {
    await delivered();
    await confirmDay();
    const closing = await counted(THE_38);
    await post(w.cookies.courier, closing, "answer", { answer: "recount" });
    expect(await counted(THE_48)).toMatchObject({ counted: 48_000, difference: 0, caseId: null });
    const view = await w.must<CashClosing>(cashier, "GET", `/api/cash-closings/${closing.id}`);
    expect(view.counts.map(({ total }) => total)).toEqual([38_000, 48_000]);
  });

  test("لا يُعاد العدّ مرتين. المشرف يعدّ ويُعتمد عدّه", async () => {
    await delivered();
    await confirmDay();
    const closing = await counted(THE_38);
    await counted(THE_38);
    expect((await count(cashier, THE_48)).json().code).toBe("no_more_counts");
    const ended = await post(w.cookies.supervisor, closing, "counts", { notes: THE_38 });
    expect(ended.json()).toMatchObject({ counted: 38_000, witnessName: expect.any(String) });
  });

  test("لم يجب المندوب: يُقفل بحضور المشرف، وقبل المهلة بسبب مكتوب", async () => {
    await delivered();
    await confirmDay();
    const closing = await counted(THE_38);
    expect((await post(cashier, closing, "witness", { note: "أنا" })).statusCode).toBe(403);
    const early = await post(w.cookies.supervisor, closing, "witness", { note: null });
    expect(early.statusCode).toBe(422);
    const ended = await post(w.cookies.supervisor, closing, "witness", { note: "هاتفه معطل" });
    expect(ended.json()).toMatchObject({ counted: 38_000, note: "هاتفه معطل" });
  });

  test("زيادة 2,000 تُحفظ أمانة لصاحبها، ولا تصير إيراداً", async () => {
    await delivered();
    await confirmDay();
    const closing = await counted({ "50000": 1 });
    await post(w.cookies.courier, closing, "answer", { answer: "agreed" });
    expect(await balances(w)).toMatchObject({
      cash_box: 50_000,
      customer_deposit: 2000,
      fee_revenue: 5000,
    });
  });

  test("محاسبان يعدّان معاً: إقفال واحد", async () => {
    await delivered();
    await confirmDay();
    const both = await Promise.all([count(cashier, THE_48), count(cashier2, THE_48)]);
    expect(both.map(({ statusCode }) => statusCode).sort()).toEqual([200, 409]);
    expect(await balances(w)).toMatchObject({ cash_box: 48_000 });
  });

  test("من لا يحق له: المندوب لنفسه، والمشرف وحده، وفرع آخر", async () => {
    await delivered();
    await confirmDay();
    expect((await count(w.cookies.courier, THE_48)).statusCode).toBe(403);
    expect((await count(w.cookies.supervisor, THE_48)).statusCode).toBe(403);
    const closing = await counted(THE_38);
    const url = `/api/cash-closings/${closing.id}`;
    expect((await w.call(w.cookies.courier2, "GET", url)).statusCode).toBe(404);
    expect((await w.call(w.cookies.mosulManager, "GET", url)).statusCode).toBe(404);
    expect((await w.call(w.cookies.courier, "GET", url)).statusCode).toBe(200);
  });
});

describe("قرار الفرق", () => {
  const short = async (): Promise<number> => {
    await delivered();
    await confirmDay();
    const closing = await counted(THE_38);
    const ended = await post(w.cookies.courier, closing, "answer", { answer: "agreed" });
    return ended.json().caseId;
  };
  const decide = (cookie: string, id: number, decision: string, note: string | null = "السبب") =>
    w.call(cookie, "POST", `/api/cases/${id}/decision`, { decision, note });

  test("مدير الفرع يعفي ضمن حده، والسبب إلزامي، والقرار مرة واحدة", async () => {
    const id = await short();
    expect((await decide(w.cookies.manager, id, "company_bears", null)).statusCode).toBe(422);
    expect((await decide(w.cookies.manager, id, "company_bears")).statusCode).toBe(200);
    expect(await balances(w)).toMatchObject({ difference_expense: 10_000 });
    expect(await balances(w)).not.toHaveProperty("difference");
    expect((await decide(w.cookies.manager, id, "company_bears")).json().code).toBe("case_closed");
  });

  test("فوق حد المدير يقرر من فوقه", async () => {
    await w.must(w.cookies.admin, "PUT", "/api/work-rules", {
      branchId: w.basra.id,
      rules: { waiveLimit: 5000 },
      daysOff: null,
    });
    const id = await short();
    expect((await decide(w.cookies.manager, id, "company_bears")).statusCode).toBe(403);
    expect((await decide(w.cookies.mosulManager, id, "company_bears")).statusCode).toBe(404);
    expect((await decide(regionManager, id, "company_bears")).statusCode).toBe(200);
    expect(await balances(w)).toMatchObject({ difference_expense: 10_000 });
  });

  test("وُجد النقد: يدخل صندوق من استلمه", async () => {
    const id = await short();
    expect((await decide(cashier2, id, "cash_found")).statusCode).toBe(200);
    expect(await balances(w)).toMatchObject({ cash_box: 48_000 });
  });

  test("الزيادة يوافق المدير على إعادتها، ويصرفها محاسب من صندوق فيه ما يكفي", async () => {
    await delivered();
    await confirmDay();
    const closing = await counted({ "50000": 1 });
    const ended = await post(w.cookies.courier, closing, "answer", { answer: "agreed" });
    const id = ended.json().caseId;
    expect((await decide(cashier, id, "cash_returned")).statusCode).toBe(403);
    expect((await decide(w.cookies.manager, id, "approve_return")).statusCode).toBe(200);
    expect((await decide(cashier2, id, "cash_returned")).json().code).toBe("box_too_small");
    expect((await decide(cashier, id, "cash_returned")).statusCode).toBe(200);
    expect(await balances(w)).toMatchObject({ cash_box: 48_000 });
    expect(await balances(w)).not.toHaveProperty("customer_deposit");
  });
});

describe("الدفتر نفسه", () => {
  test("القاعدة ترفض قيداً لا يتوازن، ومن يكتب فيه بغير النظام", async () => {
    const line = (kind: string, amount: number) => ({ kind, branch_id: w.basra.id, amount });
    const write = (lines: object[]) =>
      w.owner.query(
        `select post_entry('expense', now(), null, null, null, null, null, null, $1::jsonb)`,
        [JSON.stringify(lines)],
      );
    await expect(write([line("operating_expense", 5), line("fee_revenue", -4)])).rejects.toThrow(
      /does not balance/,
    );
    await expect(w.owner.query("update ledger_lines set amount = 1 where false")).rejects.toThrow(
      /append-only/,
    );
  });

  test("الصندوق لا ينزل تحت الصفر", async () => {
    await expect(
      w.owner.query(
        `select post_entry('expense', now(), null, null, null, null, null, null, $1::jsonb)`,
        [
          JSON.stringify([
            { kind: "cash_box", branch_id: w.basra.id, amount: -5 },
            { kind: "operating_expense", branch_id: w.basra.id, amount: 5 },
          ]),
        ],
      ),
    ).rejects.toThrow(/box_not_negative/);
  });
});

describe("المبلغ مخفي عمّن يعدّ حتى يعدّ", () => {
  test("في ملف الشحنة وخطها الزمني والقائمة ويوم المندوب وأرقام الفرع", async () => {
    const number = await delivered();
    const shipment = (cookie: string) =>
      w.must<Shipment>(cookie, "GET", `/api/shipments/${number}`);
    const deliveryOf = ({ events }: Shipment) => events.find(({ type }) => type === "deliver");
    const collected = async (cookie: string) =>
      (await w.must<Overview>(cookie, "GET", `/api/overview?branchId=${w.basra.id}`)).flow
        .collected;

    for (const cookie of [cashier, w.cookies.supervisor, w.cookies.manager]) {
      const seen = await shipment(cookie);
      expect(seen.codAmount).toBeNull();
      expect(deliveryOf(seen)?.details).not.toHaveProperty("collected");
      expect(await collected(cookie)).toBeNull();
    }
    const list = await w.must<ShipmentList>(cashier, "GET", `/api/shipments?q=${number}`);
    expect(list.items).toMatchObject([{ number, codAmount: null }]);
    expect((await w.day(courier)).acceptedAmount).toBeNull();
    // الإدارة لا تعدّ نقد الفروع، فترى كل شيء
    expect((await shipment(w.cookies.admin)).codAmount).toBe(50_000);

    await confirmDay();
    await counted(THE_48);
    const after = await shipment(cashier);
    expect(after.codAmount).toBe(50_000);
    expect(deliveryOf(after)?.details).toMatchObject({ collected: 50_000 });
    expect(await collected(cashier)).toEqual(expect.any(Number));
  });
});

describe("مطابقة جلسة العد ومحضر الاستلام", () => {
  test("تبديل الحساب يوقف قراءة الشاشة والعد، ولا يُخزّن الرد المالي", async () => {
    await delivered();
    await confirmDay();
    const read = (expected: string) =>
      w.app.inject({
        url: `/api/cash-desk?branchId=${w.basra.id}`,
        method: "GET",
        headers: { "x-expected-user-id": expected },
        cookies: { dahab_session: cashier },
      });
    const ok = await read(
      (await w.must<{ user: { id: string } }>(cashier, "GET", "/api/auth/me")).user.id,
    );
    expect(ok.statusCode).toBe(200);
    expect(ok.headers["cache-control"]).toContain("no-store");
    expect((await read(courier.id)).statusCode).toBe(409);
    const blocked = await w.app.inject({
      url: `/api/couriers/${courier.id}/cash-counts`,
      method: "POST",
      headers: { "x-expected-user-id": courier.id },
      cookies: { dahab_session: cashier },
      payload: { notes: THE_48, review: null },
    });
    expect(blocked.statusCode).toBe(409);
    expect(await desk()).toMatchObject({ state: "waiting", closingId: null });
  });
  test("تبويبان للعد الأول لا يستهلكان إعادة العد ولا يفتحان إقفالاً جديداً بعد انتهائه", async () => {
    await delivered();
    await confirmDay();
    const send = (review: unknown, notes = THE_38) =>
      w.call(cashier, "POST", `/api/couriers/${courier.id}/cash-counts`, { notes, review });
    const pair = await Promise.all([send(null), send(null)]);
    expect(pair.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    const first = pair.find((r) => r.statusCode === 200)?.json() as CashClosing;
    expect(first.counts).toHaveLength(1);
    const review = { id: first.id, counts: 1, answer: null };
    expect((await send({ ...review, id: first.id + 1 })).json().code).toBe("count_changed");
    expect((await post(w.cookies.courier, first, "answer", { answer: "recount" })).statusCode).toBe(
      200,
    );
    expect((await send(review)).json().code).toBe("count_changed");
    expect(
      (await post(w.cookies.supervisor, first, "counts", { notes: THE_38, review })).json().code,
    ).toBe("count_changed");
    const current = { ...review, answer: "recount" };
    const second = await send(current);
    expect(second.json().counts).toHaveLength(2);
    expect(
      (
        await post(w.cookies.supervisor, first, "witness", {
          note: "أمام المندوب",
          review: current,
        })
      ).json().code,
    ).toBe("count_changed");
    const accepted = await post(w.cookies.supervisor, first, "witness", {
      note: "أمام المندوب",
      review: { ...current, counts: 2 },
    });
    expect(accepted.statusCode).toBe(200);
    expect((await send(current)).json().code).toBe("count_changed");
    expect(await desk()).toMatchObject({ state: "closed", closingId: first.id });
  });
});

test("قراءة المحضر مرتبطة بعمل النقد في الفرع دون اشتراط دليل الفروع", async () => {
  const { key } = await w.must<{ key: string }>(w.cookies.admin, "POST", "/api/roles", {
    label: "قارئ حسابات الفرع",
    hint: "يراجع الحسابات دون إدارة الفروع",
    scopes: ["branch"],
    permissions: ["dashboard.use", "money.read"],
    grants: [],
    requiresMfa: false,
  });
  await delivered();
  await confirmDay();
  const closing = await counted(THE_38);
  const path = `/api/cash-closings/${closing.id}`;
  for (const branch of [w.basra, w.mosul]) {
    const session = await w.signIn(await w.addPerson(key, "branch", { branchId: branch.id }));
    expect((await w.call(session, "GET", path)).statusCode).toBe(branch === w.basra ? 200 : 404);
    expect((await post(session, closing, "counts", { notes: THE_48 })).statusCode).toBe(403);
  }
});
