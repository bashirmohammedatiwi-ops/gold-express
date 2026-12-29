/** تقارير المال: كل رقم يساوي الدفتر، ويُفتح إلى ما يعدّه، ولا يكشف نقداً لمن سيعدّه */
import {
  addDays,
  type BoxCheck,
  type BoxListItem,
  type BoxStatement,
  type CashStop,
  type Expense,
  isoDayOf,
  notesOf,
  POSITION_ITEM_CODES,
  type Position,
  type PositionAccounts,
  type ProfitLines,
  type ProfitReport,
  type SettlementStatement,
  type Settlements,
  type TransferDetail,
} from "@dahab/shared";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import {
  balances,
  countCash,
  deliverAndCount,
  deliverBy,
  putInBox,
  resetMoney,
} from "../../../test/money.ts";
import type { Person } from "../../../test/world.ts";
import { checkLedger } from "../ledger-checks/nightly.ts";

let w: BranchWork;
let cashier: Person;
let treasurer: Person;
let stock: Person;
let supervisor: Person;
const as: Record<"cashier" | "treasurer" | "stock" | "supervisor" | "region", string> = {} as never;
const TODAY = isoDayOf(new Date());

beforeAll(async () => {
  w = await createBranchWork();
  const inBasra = { branchId: w.basra.id };
  cashier = await w.addPerson("accountant", "branch", inBasra);
  stock = await w.addPerson("operations", "branch", inBasra);
  supervisor = await w.addPerson("supervisor", "branch", inBasra);
  treasurer = await w.addPerson("accountant", "company");
  as.cashier = await w.signIn(cashier);
  as.stock = await w.signIn(stock);
  as.supervisor = await w.signIn(supervisor);
  as.treasurer = await w.signIn(treasurer);
  as.region = await w.signIn(
    await w.addPerson("region_manager", "region", { regionId: w.south.id }),
  );
});
beforeEach(async () => {
  await resetMoney(w);
  await w.must(w.cookies.admin, "PUT", "/api/work-rules", {
    branchId: w.basra.id,
    rules: { operatingFloat: 0 },
    daysOff: null,
  });
});
// بعد كل اختبار تبقى فحوص الليل خضراء، ومنها فحص المجاميع المشتقة
afterEach(async () => {
  const checks = await w.db.asSystem((tx) => checkLedger(tx, "2026-01-01"));
  expect(checks.filter(({ failures }) => failures > 0)).toEqual([]);
});
afterAll(() => w.close());

const read = <T>(cookie: string, path: string) => w.must<T>(cookie, "GET", `/api/${path}`);
const status = async (cookie: string, path: string) =>
  (await w.call(cookie, "GET", `/api/${path}`)).statusCode;

/** مصروف يعدّه المحاسب ويوافق عليه مديره ويدفعه من صندوقه */
async function spend(amount: number, category = "fuel"): Promise<Expense> {
  const { id } = await w.must<Expense>(as.cashier, "POST", "/api/expenses", {
    branchId: null,
    category,
    amount,
    description: "مصروف الفرع",
    receipt: null,
  });
  await w.must(w.cookies.manager, "POST", `/api/expenses/${id}/approve`);
  return w.must(as.cashier, "POST", `/api/expenses/${id}/pay`);
}

describe("الأرباح", () => {
  const profits = (cookie: string, query = "") =>
    read<ProfitReport>(cookie, `reports/profits?${query}`);
  const lines = (cookie: string, query: string) =>
    read<ProfitLines>(cookie, `reports/profits/lines?${query}`);

  /** تسليمتان لتاجرين، ومصروف، وشحنة أُلغي تسليمها */
  async function work() {
    await putInBox(w, cashier.id, w.basra.id, 200_000);
    await deliverAndCount(w, w.people.courier, 0);
    await spend(12_000);
    await spend(30_000, "rent");
    const other = await w.stored({ merchantId: w.shop2, codAmount: 80_000 });
    await deliverBy(w, w.people.courier2, w.cookies.courier2, other, 80_000);
    return other;
  }

  test("ربح الفرع أجوره ناقص كلفه كما في الدفتر، ومجموع تجاره وشحناتهم هو ربحه", async () => {
    await work();
    const books = await balances(w);
    const { items, total } = await profits(w.cookies.admin);
    expect(items).toHaveLength(1);
    const [basra] = items;
    expect(basra).toMatchObject({
      id: w.basra.id,
      name: "البصرة",
      fees: books.fee_revenue,
      couriers: books.commission_expense,
      expenses: 42_000,
      transport: 12_000,
      profit: (books.fee_revenue ?? 0) - (books.commission_expense ?? 0) - 42_000,
    });
    expect(total).toMatchObject({ profit: basra?.profit, transport: 12_000 });

    const inBasra = `branchId=${w.basra.id}`;
    const merchants = await profits(w.cookies.admin, `by=merchant&${inBasra}`);
    expect(merchants.count).toBe(3);
    expect(merchants.total).toEqual(total);
    const costs = merchants.items.find(({ id }) => id === null);
    expect(costs).toMatchObject({ name: "بلا تاجر", profit: -42_000, transport: 12_000 });

    for (const { id, profit } of merchants.items) {
      const of = id === null ? "noMerchant=true" : `merchantId=${id}`;
      const opened = await lines(w.cookies.admin, `${inBasra}&${of}`);
      expect(opened.total.profit).toBe(profit);
      expect(opened.items.map((line) => line.paper?.kind)).toEqual(
        id === null ? ["expense", "expense"] : ["shipment"],
      );
    }
  });

  test("المحافظة تجمع ربح ما سُلّم فيها ومصروفات فروعها، وتُفتح إلى فروعها", async () => {
    await work();
    const byBranch = await profits(w.cookies.admin);
    const byPlace = await profits(w.cookies.admin, "by=governorate");
    expect(byPlace.items).toEqual([
      expect.objectContaining({ id: null, governorate: "basra", name: "البصرة" }),
    ]);
    expect(byPlace.total).toEqual(byBranch.total);
    const inside = await profits(w.cookies.admin, "governorate=basra");
    expect(inside.total).toEqual(byBranch.total);
    expect((await profits(w.cookies.admin, "governorate=nineveh")).items).toEqual([]);
  });

  test("تسليم أُلغي يبقى شحنة واحدة ربحها صفر، وما مضى يومه لا يُعدّ في غيره", async () => {
    const number = await w.stored();
    await deliverBy(w, w.people.courier, w.cookies.courier, number, 50_000);
    await w.mustAct(w.cookies.manager, number, "correct_delivery", { note: "شحنة أخرى" });
    const { items, total } = await lines(w.cookies.admin, `branchId=${w.basra.id}`);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ fees: 0, profit: 0, paper: { kind: "shipment", id: number } });
    expect(total.profit).toBe(0);
    const before = `from=${addDays(TODAY, -9)}&to=${addDays(TODAY, -1)}`;
    expect((await profits(w.cookies.admin, before)).items).toEqual([]);
  });

  test("الإدارة العامة صف وحدها، بلا محافظة", async () => {
    await putInBox(w, treasurer.id, null, 90_000);
    const { id } = await w.must<Expense>(as.treasurer, "POST", "/api/expenses", {
      branchId: null,
      category: "rent",
      amount: 90_000,
      description: "إيجار الإدارة",
      receipt: null,
    });
    await w.must(w.cookies.admin, "POST", `/api/expenses/${id}/approve`);
    await w.must(as.treasurer, "POST", `/api/expenses/${id}/pay`);
    const row = { id: null, governorate: null, name: "الإدارة العامة", profit: -90_000 };
    for (const by of ["branch", "governorate"]) {
      expect((await profits(w.cookies.admin, `by=${by}`)).items).toEqual([
        expect.objectContaining(row),
      ]);
    }
    const opened = await lines(w.cookies.admin, "office=true");
    expect(opened.items[0]?.paper).toEqual({ kind: "expense", id: String(id) });
    // مدير الإقليم يرى فروعه، ومصروف الإدارة ليس منها
    expect((await profits(as.region)).items).toEqual([]);
  });

  test("كل واحد في نطاقه، والمحاسب والمندوب لا يفتحانها، والتجار بعد اختيار الفرع", async () => {
    await work();
    expect((await profits(w.cookies.manager)).items).toHaveLength(1);
    expect((await profits(as.region)).items).toHaveLength(1);
    for (const query of [`branchId=${w.basra.id}`, "governorate=basra", "office=true"]) {
      expect((await profits(w.cookies.mosulManager, query)).items).toEqual([]);
    }
    for (const query of [`branchId=${w.basra.id}`, "office=true"]) {
      expect((await lines(w.cookies.mosulManager, query)).items).toEqual([]);
    }
    for (const cookie of [as.cashier, w.cookies.courier]) {
      expect(await status(cookie, "reports/profits")).toBe(403);
      expect(await status(cookie, "exports/report-profits?format=xlsx")).toBe(403);
    }
    for (const path of ["profits?by=merchant", "profits/lines"]) {
      const res = await w.call(w.cookies.admin, "GET", `/api/reports/${path}`);
      expect(res.json().fields).toHaveProperty("branchId");
    }
  });
});

/** نقد دخل صندوقاً قبل هذه الأيام */
const putBefore = (days: number, userId: string, amount: number) =>
  w.owner.query(
    `select post_entry('transfer_received', now() - $1 * interval '1 day', $2, null, null, null,
      'اختبار', null, $3::jsonb)`,
    [
      days,
      w.basra.id,
      JSON.stringify([
        { kind: "cash_box", branch_id: w.basra.id, user_id: userId, amount },
        { kind: "bank", amount: -amount },
      ]),
    ],
  );

describe("المركز المالي", () => {
  const position = (day = TODAY, cookie = w.cookies.admin) =>
    read<Position>(cookie, `reports/position?day=${day}`);
  const amountOf = ({ items }: Position, item: string) =>
    items.find((one) => one.item === item)?.amount;

  test("كل بند من أرصدة الدفتر، والطرفان متساويان، وأصحاب كل بند مجموعهم هو", async () => {
    await putInBox(w, treasurer.id, null, 700_000);
    await deliverAndCount(w, w.people.courier, 3_000);
    await deliverBy(w, w.people.courier2, w.cookies.courier2, await w.stored(), 50_000);
    await putInBox(w, cashier.id, w.basra.id, 100_000);
    await spend(20_000);
    const books = await balances(w);
    const now = await position();
    expect(now.difference).toBe(0);
    expect(amountOf(now, "office_box")).toBe(700_000);
    expect(amountOf(now, "branch_boxes")).toBe((books.cash_box ?? 0) - 700_000);
    expect(amountOf(now, "couriers")).toBe(books.courier_cash);
    expect(amountOf(now, "merchants_due")).toBe(books.merchant_due);
    expect(amountOf(now, "commissions")).toBe(books.courier_commission);
    expect(amountOf(now, "differences")).toBe(books.difference);
    expect(now.totals.ours).toBe(now.totals.owed + now.totals.company);
    for (const { item, amount, count } of now.items) {
      const holders = await read<PositionAccounts>(
        w.cookies.admin,
        `reports/position/accounts?day=${TODAY}&item=${item}`,
      );
      expect([item, holders.total, holders.count]).toEqual([item, amount, count]);
      expect(holders.items.reduce((sum, row) => sum + row.amount, 0)).toBe(amount);
    }
    const [profits] = (await read<ProfitReport>(w.cookies.admin, "reports/profits")).items;
    expect(amountOf(now, "profit")).toBe(profits?.profit);
  });

  test("يوم مضى كما كان في آخره، ولو كان قبل أشهر", async () => {
    await putBefore(100, cashier.id, 50_000);
    await putBefore(3, cashier.id, 25_000);
    await putInBox(w, cashier.id, w.basra.id, 10_000);
    const boxes = async (daysAgo: number) =>
      amountOf(await position(addDays(TODAY, -daysAgo)), "branch_boxes");
    expect(await boxes(0)).toBe(85_000);
    expect(await boxes(1)).toBe(75_000);
    expect(await boxes(3)).toBe(75_000);
    expect(await boxes(4)).toBe(50_000);
    expect(await boxes(40)).toBe(50_000);
    expect(await boxes(101)).toBe(0);
    // نصفا الشهر يُحسبان بطريقتين، وأول الشهر وآخره
    for (let day = 5; day <= 36; day++) expect([day, await boxes(day)]).toEqual([day, 50_000]);
  });

  test("تاجر علينا له وتاجر لنا عليه لا يُطرح أحدهما من الآخر", async () => {
    await w.owner.query(
      `select post_entry('fee_refund', now(), $1, null, null, null, 'اختبار', null, $2::jsonb)`,
      [
        w.basra.id,
        JSON.stringify([
          { kind: "merchant_due", merchant_id: w.shop, amount: -30_000 },
          { kind: "merchant_due", merchant_id: w.shop2, amount: 12_000 },
          { kind: "fee_revenue", branch_id: w.basra.id, amount: 18_000 },
        ]),
      ],
    );
    const now = await position();
    expect(amountOf(now, "merchants_due")).toBe(30_000);
    expect(amountOf(now, "merchants_owe")).toBe(12_000);
    expect(now.difference).toBe(0);
    // القيد بلا سجل مستحق، فيُعكس حتى يبقى فحص الليل أخضر
    await resetMoney(w);
  });

  test("للإدارة العامة وحدها، ولا يُفتح يوم لم يأتِ", async () => {
    for (const cookie of [as.region, w.cookies.manager, as.treasurer, w.cookies.courier]) {
      expect(await status(cookie, "reports/position")).toBe(403);
      expect(await status(cookie, "reports/position/accounts?item=couriers")).toBe(403);
      expect(await status(cookie, "exports/report-position?format=xlsx")).toBe(403);
    }
    const late = `reports/position?day=${addDays(TODAY, 1)}`;
    expect(await status(w.cookies.admin, late)).toBe(422);
    expect(await status(w.cookies.admin, "reports/position/accounts")).toBe(422);
    expect(POSITION_ITEM_CODES.length).toBe((await position()).items.length);
  });
});

/** يعدّ الفرع ويختم ويشهد اثنان ويخرج النقد إلى الإدارة */
async function remit(amount: number): Promise<TransferDetail> {
  const { id } = await w.must<TransferDetail>(w.cookies.manager, "POST", "/api/cash-transfers", {
    kind: "remit",
    branchId: w.basra.id,
  });
  const step = (cookie: string, name: string, body?: object) =>
    w.must<TransferDetail>(cookie, "POST", `/api/cash-transfers/${id}/${name}`, body);
  await step(as.cashier, "count", { notes: notesOf(amount) });
  await step(as.cashier, "parcel", {
    seal: "S-1",
    carrierId: w.people.courier.id,
    witnessIds: [stock.id, supervisor.id],
  });
  await step(as.stock, "witness");
  await step(as.supervisor, "witness");
  return step(as.cashier, "send");
}
const receive = (id: number, amount: number) =>
  w.must<TransferDetail>(as.treasurer, "POST", `/api/cash-transfers/${id}/receive`, {
    notes: notesOf(amount),
  });

describe("حساب الفروع مع الإدارة", () => {
  const settlements = (cookie: string, query = "") =>
    read<Settlements>(cookie, `reports/settlements?${query}`);
  const statement = (cookie: string, query = "") =>
    read<SettlementStatement>(
      cookie,
      `reports/settlements/statement?branchId=${w.basra.id}&${query}`,
    );

  test("التوريد دائن على الفرع ثم مدين على الإدارة حين تعدّه، والرصيد بعده، والباقي في الطريق", async () => {
    await putInBox(w, cashier.id, w.basra.id, 900_000);
    const { id } = await remit(900_000);
    const sent = await statement(w.cookies.admin);
    expect(sent).toMatchObject({ branchName: "البصرة", opening: 0, closing: 900_000 });
    expect(sent.items).toEqual([
      expect.objectContaining({
        transferId: id,
        kind: "remit",
        branch: { debit: 0, credit: 900_000 },
        office: { debit: 0, credit: 0 },
        onTheWay: 900_000,
        missing: 0,
        balance: 900_000,
        receivedAt: null,
      }),
    ]);
    const { items, total } = await settlements(w.cookies.admin);
    expect(items).toEqual([
      expect.objectContaining({ id: w.basra.id, remitted: 900_000, onTheWay: 900_000, funded: 0 }),
    ]);
    expect(total).toMatchObject({ remitted: 900_000, onTheWay: 900_000 });

    await receive(id, 900_000);
    const [line] = (await statement(w.cookies.admin)).items;
    expect(line).toMatchObject({
      office: { debit: 900_000, credit: 0 },
      onTheWay: 0,
      balance: 900_000,
      receiverName: expect.stringContaining("accountant"),
    });
  });

  test("ما قبل المدة في أول رصيدها، ونقص الاستلام في سطره", async () => {
    await putInBox(w, cashier.id, w.basra.id, 1_000_000);
    const first = await remit(1_000_000);
    await receive(first.id, 1_000_000);
    await w.owner.query(`alter table ledger_entries disable trigger ledger_entries_no_change;
      alter table ledger_lines disable trigger ledger_lines_no_change;`);
    const old = "now() - interval '3 days'";
    await w.owner.query(`
      update ledger_lines set at = ${old} where entry_id in (select id from ledger_entries
        where kind like 'transfer%' and document_id = ${first.id});
      update ledger_entries set at = ${old} where kind like 'transfer%' and document_id = ${first.id};
      update cash_transfers set sent_at = ${old}, received_at = ${old} where id = ${first.id};
      delete from ledger_days; delete from ledger_months;
      insert into ledger_days (day, account_id, amount)
        select (at at time zone 'Asia/Baghdad')::date, account_id, sum(amount) from ledger_lines group by 1, 2;
      insert into ledger_months (month, account_id, amount)
        select date_trunc('month', day)::date, account_id, sum(amount) from ledger_days group by 1, 2;
      alter table ledger_entries enable trigger ledger_entries_no_change;
      alter table ledger_lines enable trigger ledger_lines_no_change;`);
    await putInBox(w, cashier.id, w.basra.id, 400_000);
    const second = await remit(400_000);
    await receive(second.id, 390_000);
    await receive(second.id, 390_000);
    await w.must(w.cookies.admin, "POST", `/api/cash-transfers/${second.id}/accept`, {
      note: "عُدّ مرتين أمامي",
    });
    const today = await statement(w.cookies.admin, `from=${TODAY}&to=${TODAY}`);
    expect(today).toMatchObject({ opening: 1_000_000, closing: 1_400_000 });
    expect(today.items[0]).toMatchObject({ missing: 10_000, office: { debit: 390_000 } });
    expect(today.total).toEqual({ remitted: 400_000, funded: 0, onTheWay: 0, missing: 10_000 });
    const all = await statement(w.cookies.admin);
    expect(all.items.map(({ balance }) => balance)).toEqual([1_000_000, 1_400_000]);
  });

  test("الفرع يرى حسابه وحده، ومن سيعدّ النقد لا يفتحه", async () => {
    await putInBox(w, cashier.id, w.basra.id, 500_000);
    await remit(500_000);
    // صندوق الإدارة لا يراه الفرع، لكن ما دخله من نقد الفرع في حسابهما
    expect((await statement(w.cookies.manager)).closing).toBe(500_000);
    const outside = `reports/settlements/statement?branchId=${w.basra.id}`;
    expect(await status(w.cookies.mosulManager, outside)).toBe(404);
    expect((await settlements(w.cookies.mosulManager)).items).toEqual([]);
    // لا فرع مما طلبه في نطاقه: تقرير فارغ لا خطأ
    expect((await settlements(w.cookies.mosulManager, `branchId=${w.basra.id}`)).items).toEqual([]);
    expect(await status(as.treasurer, outside)).toBe(403);
    expect(await status(as.cashier, "reports/settlements")).toBe(403);
    expect(await status(w.cookies.admin, "reports/settlements/statement")).toBe(422);
  });
});

const boxOf = async (cookie: string, name: string) =>
  (await read<BoxListItem[]>(cookie, "boxes")).find(({ ownerName }) => ownerName.includes(name));
const box = (cookie: string, id: number | undefined, query = "") =>
  read<BoxStatement>(cookie, `boxes/${id}/statement?${query}`);

describe("كشف الصندوق", () => {
  test("ما كان فيه وما دخل وما خرج يساوي ما بقي، وكل حركة تفتح ورقتها", async () => {
    await putBefore(9, cashier.id, 100_000);
    const spent = await spend(35_000);
    await putInBox(w, cashier.id, w.basra.id, 60_000);
    const { id } = (await boxOf(w.cookies.manager, cashier.phone)) ?? {};
    const found = await box(w.cookies.manager, id);
    expect(found).toMatchObject({
      opening: 100_000,
      in: 60_000,
      out: 35_000,
      closing: 125_000,
      count: 2,
      isOwn: false,
      untilCheck: null,
    });
    expect(found.items.map(({ amount, balance }) => [amount, balance])).toEqual([
      [-35_000, 65_000],
      [60_000, 125_000],
    ]);
    expect(found.items[0]?.paper).toEqual({ kind: "expense", id: String(spent.id) });
    await spend(1_000);
    const one = await read<{ items: Expense[] }>(w.cookies.manager, `expenses?id=${spent.id}`);
    expect(one.items.map(({ amount }) => amount)).toEqual([35_000]);
    expect((await box(w.cookies.manager, id, "page=2")).items).toEqual([]);
    const old = `from=${addDays(TODAY, -20)}&to=${addDays(TODAY, -8)}`;
    expect(await box(w.cookies.manager, id, old)).toMatchObject({ opening: 0, closing: 100_000 });
  });

  test("تفصيل الفترة ثابت في الصفحتين ويستبعد ما قبلها", async () => {
    await putBefore(9, cashier.id, 50_000);
    for (let index = 0; index < 50; index++) await putInBox(w, cashier.id, w.basra.id, 1_000);
    await spend(3_000);
    const { id } = (await boxOf(w.cookies.manager, cashier.phone)) ?? {};
    const first = await box(w.cookies.manager, id);
    const second = await box(w.cookies.manager, id, "page=2");
    expect(first.items).toHaveLength(50);
    expect(second.items).toHaveLength(1);
    expect(first.byKind).toEqual([
      { kind: "transfer_received", count: 50, in: 50_000, out: 0, net: 50_000 },
      { kind: "expense", count: 1, in: 0, out: 3_000, net: -3_000 },
    ]);
    expect(second).toMatchObject({
      byKind: first.byKind,
      count: 51,
      in: 50_000,
      out: 3_000,
      closing: 97_000,
    });
  });

  test("نقد المندوب باسمه وورقته، وورقة الجرد غير ورقة الاستلام", async () => {
    const closing = await deliverAndCount(w, w.people.courier, 4_000);
    const { id } = (await boxOf(w.cookies.manager, "accountant")) ?? {};
    const { items } = await box(w.cookies.manager, id);
    expect(items[0]).toMatchObject({
      kind: "courier_closing",
      otherName: expect.stringContaining(w.people.courier.phone),
      paper: { kind: "closing", id: String(closing) },
    });
  });

  test("صاحبه يراه حتى آخر جرد له، والجرد الملغى لا يكشف شيئاً", async () => {
    await putInBox(w, cashier.id, w.basra.id, 80_000);
    const { id } = (await boxOf(as.cashier, cashier.phone)) ?? {};
    expect(await box(as.cashier, id)).toMatchObject({
      isOwn: true,
      untilCheck: null,
      byKind: [],
      opening: 0,
      closing: 0,
      items: [],
    });
    const body = { notes: notesOf(78_000) };
    const check = await w.must<{ id: number }>(as.cashier, "POST", "/api/box-checks", body);
    await w.must(as.cashier, "POST", `/api/box-checks/${check.id}/accept`, { note: "ناقص" });
    await putInBox(w, cashier.id, w.basra.id, 11_000);
    const seen = await box(as.cashier, id);
    expect(seen).toMatchObject({ opening: 0, in: 80_000, out: 2_000, closing: 78_000, count: 2 });
    expect(seen.byKind).toHaveLength(2);
    expect(seen.byKind).toContainEqual({
      kind: "transfer_received",
      count: 1,
      in: 80_000,
      out: 0,
      net: 80_000,
    });
    expect(seen.untilCheck).not.toBeNull();
    expect(seen.items[1]?.paper).toEqual({ kind: "check", id: String(check.id) });
    const checks = await read<{ items: object[] }>(as.cashier, `box-checks?id=${check.id}`);
    expect(checks.items).toEqual([expect.objectContaining({ id: check.id, counted: 78_000 })]);
    expect(JSON.stringify(seen)).not.toMatch(/11000|89000/);
    await w.must(as.cashier, "POST", `/api/box-checks/${check.id}/undo`, { note: null });
    expect(await box(as.cashier, id)).toMatchObject({ untilCheck: null, items: [], byKind: [] });
  });

  test("كل واحد يرى ما في نطاقه وحده", async () => {
    await putInBox(w, cashier.id, w.basra.id, 80_000);
    await putInBox(w, treasurer.id, null, 80_000);
    const basra = await boxOf(w.cookies.admin, cashier.phone);
    const office = await boxOf(w.cookies.admin, treasurer.phone);
    expect(office?.branchId).toBeNull();
    const at = (id?: number) => `boxes/${id}/statement`;
    expect(await status(w.cookies.mosulManager, at(basra?.id))).toBe(404);
    expect(await status(w.cookies.manager, at(office?.id))).toBe(404);
    expect(await status(w.cookies.witness, at(basra?.id))).toBe(404);
    expect(await status(w.cookies.courier, at(basra?.id))).toBe(403);
    expect(await status(w.cookies.admin, at(office?.id))).toBe(200);
    expect((await read<BoxListItem[]>(as.cashier, "boxes")).map(({ id }) => id)).toEqual([
      basra?.id,
    ]);
    const offices = await read<BoxListItem[]>(w.cookies.admin, "boxes?office=true");
    expect(offices.map(({ id }) => id)).toEqual([office?.id]);
    expect(await read(w.cookies.manager, "boxes?office=true")).toEqual([]);
  });
});

describe("نقد لم يُعدّ", () => {
  /** أرقام لا تشبه غيرها، فوجودها في أي جواب كشف */
  const COD = 73_250;
  const secretsOf = async () => {
    const books = await balances(w);
    const due = books.courier_cash ?? 0;
    const commission = books.courier_commission ?? 0;
    return [COD, due, due - commission, 2 * COD, books.merchant_due ?? 0];
  };
  const inFrontOf = [
    "reports/profits",
    "reports/profits?by=governorate",
    "reports/settlements",
    "boxes",
    "exports/report-profits?format=xlsx",
    "exports/report-settlements?format=xlsx",
  ];

  test("مدير الفرع يشهد على العدّ: لا تقرير ولا ملف يقول له كم عند المندوب، ولا بالطرح", async () => {
    await putInBox(w, cashier.id, w.basra.id, 640_000);
    const number = await w.stored({ codAmount: COD });
    await deliverBy(w, w.people.courier, w.cookies.courier, number, COD);
    const secrets = await secretsOf();
    const here = `branchId=${w.basra.id}`;
    const boxId = (await boxOf(w.cookies.manager, cashier.phone))?.id;
    const paths = [
      ...inFrontOf,
      `reports/profits?by=merchant&${here}`,
      `reports/profits/lines?${here}`,
      `reports/settlements/statement?${here}`,
      `boxes/${boxId}/statement`,
    ];
    for (const path of paths) {
      const res = await w.call(w.cookies.manager, "GET", `/api/${path}`);
      expect([path, res.statusCode]).toEqual([path, 200]);
      if (path.startsWith("exports/")) continue;
      for (const secret of secrets) {
        expect([path, res.body.includes(String(secret))]).toEqual([path, false]);
      }
    }
    // والربح الذي يراه لا يتغير بمبلغ الشحنة، فلا يُحسب منه
    const before = await read<ProfitReport>(w.cookies.manager, "reports/profits");
    await w.owner.query("update shipments set cod_amount = cod_amount + 1000 where number = $1", [
      number,
    ]);
    expect(await read<ProfitReport>(w.cookies.manager, "reports/profits")).toEqual(before);
    expect(await status(w.cookies.manager, "reports/position")).toBe(403);
    await w.owner.query("update shipments set cod_amount = cod_amount - 1000 where number = $1", [
      number,
    ]);
    await countCash(w, w.people.courier, w.cookies.courier);
  });

  test("من يعدّ في الإدارة العامة لا يفتح مركزاً فيه نقد لم يُعدّ، ويفتح ما قبله وما بعده", async () => {
    // مدير يشهد على العدّ ونطاقه الشركة كلها
    const { key } = await w.must<{ key: string }>(w.cookies.admin, "POST", "/api/roles", {
      label: "مراقب مالي",
      hint: "يراجع المال ويشهد على العدّ",
      scopes: ["company"],
      permissions: ["money.read", "couriers.witness"],
      grants: [],
      requiresMfa: false,
    });
    const counter = await w.signIn(await w.addPerson(key, "company"));
    await deliverBy(w, w.people.courier, w.cookies.courier, await w.stored(), 50_000);
    for (const path of [
      `reports/position?day=${TODAY}`,
      "reports/position/accounts?item=merchants_due",
      "exports/report-position?format=xlsx",
      "exports/report-position-accounts?format=xlsx&item=couriers",
    ]) {
      const res = await w.call(counter, "GET", `/api/${path}`);
      expect([path, res.json().code]).toEqual([path, "cash_not_counted"]);
    }
    // بلا يوم تُفتح على آخر يوم يحق له، ويُقال له أي يوم هو
    const yesterday = addDays(TODAY, -1);
    expect(await status(counter, `reports/position?day=${yesterday}`)).toBe(200);
    expect(await read<Position>(counter, "reports/position")).toMatchObject({
      ...{ day: yesterday, lastDay: yesterday },
    });
    expect(await status(w.cookies.admin, "reports/position")).toBe(200);
    await countCash(w, w.people.courier, w.cookies.courier);
    expect(await status(counter, "reports/position")).toBe(200);
  });

  test("المحاسب العام يرى نقد المندوبين قبل عدّه، ولا يعرف من أي شاشة كم في توريد ينتظره", async () => {
    const general = await w.signIn(await w.addPerson("general_accountant", "company"));
    const amount = 731_250;
    await putInBox(w, cashier.id, w.basra.id, amount);
    await deliverBy(w, w.people.courier, w.cookies.courier, await w.stored(), 50_000);
    // نقد المندوب يُعدّ في فرعه، فلا يخفي عنه المركز المالي
    expect(await read<Position>(general, "reports/position")).toMatchObject({
      ...{ day: TODAY, lastDay: null },
    });
    const { id } = await remit(amount);
    const yesterday = addDays(TODAY, -1);
    expect(await read<Position>(general, "reports/position")).toMatchObject({
      ...{ day: yesterday, lastDay: yesterday },
    });
    expect(await status(general, `reports/position?day=${TODAY}`)).toBe(409);
    const box = await boxOf(w.cookies.admin, cashier.phone);
    for (const path of [
      "cash-line",
      "remit-branches",
      `remit-plan?branchId=${w.basra.id}`,
      "cash-transfers?open=true",
      `cash-transfers/${id}`,
      "boxes",
      "reports/settlements",
      `reports/settlements/statement?branchId=${w.basra.id}`,
      "reports/profits",
      "overview",
      "overview/branches",
      "branch-days",
      "box-checks",
    ]) {
      const res = await w.call(general, "GET", `/api/${path}`);
      expect([path, res.statusCode]).toEqual([path, 200]);
      expect([path, res.body.includes(String(amount))]).toEqual([path, false]);
    }
    expect(await status(general, `boxes/${box?.id}/statement`)).toBe(409);
    expect(await status(general, `box-moves?branchId=${w.basra.id}`)).toBe(403);
    await w.must(general, "POST", `/api/cash-transfers/${id}/receive`, { notes: notesOf(amount) });
    // صار في صندوقه هو ما لم يجرده، فلا يعرف كم فيه من أي شاشة حتى يعدّه
    expect(await read<Position>(general, "reports/position")).toMatchObject({
      ...{ day: yesterday, lastDay: yesterday },
    });
    const companyStop = async () => {
      const stops = await read<CashStop[]>(general, "cash-line");
      const stop = stops.find(({ code }) => code === "company");
      return [stop?.amount, stop?.holders.map((holder) => holder.amount)];
    };
    expect(await companyStop()).toEqual([null, [null]]);
    const short = await w.must<BoxCheck>(general, "POST", "/api/box-checks", {
      notes: notesOf(amount - 250),
    });
    await w.must(general, "POST", `/api/box-checks/${short.id}/accept`, { note: "عددته مرتين" });
    expect((await read<Position>(general, "reports/position")).day).toBe(TODAY);
    expect(await companyStop()).toEqual([amount - 250, [amount - 250]]);
    await countCash(w, w.people.courier, w.cookies.courier);
  });
});
