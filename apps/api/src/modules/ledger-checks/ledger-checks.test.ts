import {
  type BoxCheck,
  type LedgerCheck,
  type LedgerCheckCode,
  type LedgerCheckResult,
  notesOf,
  type PayoutDetail,
} from "@dahab/shared";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import type { Tx } from "../../db/client.ts";
import { checkLedger, checkLedgerNightly } from "./nightly.ts";

let w: BranchWork;
const DAY = "2026-01-31";

/** يوم فيه من كل شيء: نقد عند المندوب، ونقص، وأمانة، ودفعة خرجت، وصندوق جُرد بفرق ثم تحرك */
beforeAll(async () => {
  w = await createBranchWork();
  const { manager, supervisor, courier: courierCookie } = w.cookies;
  const cashier = await w.addPerson("accountant", "branch", { branchId: w.basra.id });
  const cookie = await w.signIn(cashier);
  const { courier, courier2 } = w.people;
  const numbers = [await w.stored(), await w.stored(), await w.stored()];
  const late = await w.stored();
  // تبقى في المخزن
  await w.stored();
  await w.goOut(courier, ...numbers);
  for (const number of numbers) await w.mustAct(courierCookie, number, "deliver");
  await w.closeDay(courier);
  const closing = await w.must<{ id: number }>(
    cookie,
    "POST",
    `/api/couriers/${courier.id}/cash-counts`,
    { notes: notesOf(134_000) },
  );
  await w.must(supervisor, "POST", `/api/cash-closings/${closing.id}/witness`, { note: "مستعجل" });
  const check = await w.must<BoxCheck>(cookie, "POST", "/api/box-checks", {
    notes: notesOf(133_000),
  });
  await w.must(cookie, "POST", `/api/box-checks/${check.id}/accept`, { note: "عددته مرتين" });
  await w.mustAct(manager, numbers[0] ?? "", "cancel_delivery", { note: "أعادها الزبون" });
  await w.owner.query("update merchants set branch_id = $1 where id = $2", [w.basra.id, w.shop]);
  const payout = await w.must<PayoutDetail>(cookie, "POST", "/api/payouts", {
    merchantId: w.shop,
    amount: 45_000,
    method: "sent",
  });
  await w.must(manager, "POST", `/api/payouts/${payout.id}/approve`);
  await w.must(cookie, "POST", `/api/payouts/${payout.id}/send`, { carrierId: courier2.id });
  await w.goOut(courier2, late);
  await w.mustAct(w.cookies.courier2, late, "deliver");
});
afterAll(() => w.close());

const wrong = (results: LedgerCheckResult[]) =>
  results.filter(({ failures }) => failures > 0).map(({ code }) => code);

/** يفحص بعد أن يُفسد شيئاً، ثم يعيد كل شيء كما كان */
async function afterBreaking(change: (tx: Tx) => Promise<unknown>): Promise<LedgerCheckResult[]> {
  let results: LedgerCheckResult[] = [];
  const undo = new Error("undo");
  await w.db
    .asSystem(async (tx) => {
      await change(tx);
      results = await checkLedger(tx, DAY);
      throw undo;
    })
    .catch((error) => {
      if (error !== undo) throw error;
    });
  return results;
}
const run = (query: string) => (tx: Tx) => tx.execute(sql.raw(query));

test("يوم سليم لا خلل فيه، ويعاد من حيث انتهى", async () => {
  expect(wrong(await w.db.asSystem((tx) => checkLedger(tx, DAY)))).toEqual([]);
  expect(wrong(await w.db.asSystem((tx) => checkLedger(tx, "2026-02-01")))).toEqual([]);
});

describe("مطابقة أصحاب الحسابات من الطرفين", () => {
  test("يكشف أول نقد على مندوب وأول مستحق لتاجر إن غاب قيدهما كله", async () => {
    const courier = w.people.najafDriver;
    const results = await afterBreaking(async (tx) => {
      await tx.execute(sql`
        insert into merchant_dues (kind, merchant_id, branch_id, shipment_id, courier_id, amount, cash, fee)
        select 'return_paid', merchant_id, current_branch_id, id, ${courier.id}, 0, 3500, 3500
        from shipments where status = 'at_warehouse' limit 1`);
      await tx.execute(sql`
        insert into merchant_dues (kind, merchant_id, branch_id, amount, reason, cash_at)
        values ('opening', ${w.shop2}, ${w.najaf.id}, 18000, 'نقل الرصيد', now())`);
    });
    expect(wrong(results)).toEqual(["courier_cash", "merchant_dues"]);
    expect(results.find((r) => r.code === "courier_cash")?.first).toEqual([
      { label: `courier ${courier.phone}`, expected: 3500, actual: 0 },
    ]);
    expect(results.find((r) => r.code === "merchant_dues")?.first).toEqual([
      { label: "دار الأناقة", expected: -18000, actual: 0 },
    ]);
  });

  test("نقد شركة التوصيل لا يحسب على مندوب، ويبقى رصيد المندوب بلا شحنة خللاً", async () => {
    const results = await afterBreaking((tx) =>
      tx.execute(sql`
      update merchant_dues set courier_id = null, carrier_id = ${w.shop2}
      where cash_at is null and courier_id = ${w.people.courier2.id}`),
    );
    expect(wrong(results)).toEqual(["courier_cash"]);
    expect(results.find((r) => r.code === "courier_cash")?.first).toEqual([
      { label: `courier ${w.people.courier2.phone}`, expected: 0, actual: 50000 },
    ]);
  });

  test("رصيد السلفة بلا حساب يظهر بعد طرح المسدد والمشطوب", async () => {
    const results = await afterBreaking((tx) =>
      tx.execute(sql`
        insert into advances (merchant_id, merchant_name, branch_id, status, amount,
          repaid, written_off, requested_by, requested_by_name, request_note, paid_at, paper, full_from)
        values (${w.shop2}, 'دار الأناقة', ${w.najaf.id}, 'open', 90000,
          20000, 10000, ${w.people.najafDriver.id}, 'موظف', 'سلفة', now(), '1', now())`),
    );
    expect(results.find((r) => r.code === "advances")?.first).toContainEqual({
      label: "دار الأناقة",
      expected: 60_000,
      actual: 0,
    });
  });

  test("يقبل نقل الأمانة إلى الإدارة بقيد متوازن بين الحسابين", async () => {
    const results = await afterBreaking(async (tx) => {
      await tx.execute(
        sql`update cases set branch_id = null where kind = 'cash_surplus' and closed_at is null`,
      );
      await tx.execute(sql`
        select post_entry('courier_closing', now(), null, null, null, null, 'x', null,
          jsonb_build_array(
            jsonb_build_object('kind', 'customer_deposit', 'branch_id', ${w.basra.id}::int, 'amount', 50000),
            jsonb_build_object('kind', 'customer_deposit', 'amount', -50000)))`);
    });
    expect(wrong(results)).toEqual([]);
  });

  test("نقل أمانة الفرع إلى الإدارة بلا قيد يكشف فرقين ولو تساوى الإجمالي", async () => {
    const results = await afterBreaking(
      run("update cases set branch_id = null where kind = 'cash_surplus' and closed_at is null"),
    );
    expect(wrong(results)).toEqual(["deposits"]);
    expect(results.find((r) => r.code === "deposits")?.first).toEqual(
      expect.arrayContaining([
        { label: "الإدارة العامة", expected: -50000, actual: 0 },
        { label: "البصرة", expected: 0, actual: -50000 },
      ]),
    );
  });
});

test("تسليمان بلا إلغاء بينهما يظهران معاً في الفحص الليلي", async () => {
  const results = await afterBreaking(
    run(`
    insert into merchant_dues (kind, merchant_id, branch_id, shipment_id, amount, cash, cash_at)
    select 'delivery', merchant_id, branch_id, shipment_id, 0, 0, now()
    from merchant_dues where kind = 'delivery' and void_at is null limit 1`),
  );
  expect(results.find((r) => r.code === "one_delivery")).toMatchObject({
    failures: 1,
    first: [{ expected: 1, actual: 2 }],
  });
});

test("دفعة وصلت للتاجر لكن لا تسليم ولا إلغاء يفسرها", async () => {
  const results = await afterBreaking(
    run(`
    insert into merchant_dues (kind, merchant_id, branch_id, shipment_id, amount, cash, cash_at, paid_at)
    select 'delivery', merchant_id, current_branch_id, id, 45000, 50000, now(), now()
    from shipments where status = 'at_warehouse' limit 1`),
  );
  expect(results.find((r) => r.code === "one_delivery")).toMatchObject({
    failures: 1,
    first: [{ expected: 0, actual: 1 }],
  });
});

describe("كل بند يكشف خلله وحده أو مع ما يتبعه", () => {
  test.each<[LedgerCheckCode[], string]>([
    [
      ["zero_sum", "account_moves", "day_sums", "profit_sums"],
      "update accounts set balance = balance + 1 where kind = 'bank' or id = (select min(id) from accounts where kind = 'fee_revenue')",
    ],
    [["courier_cash"], "update merchant_dues set cash = cash + 1 where cash_at is null"],
    [
      ["merchant_dues"],
      "update merchant_dues set amount = amount - 1 where paid_at is null and payout_id is null and void_at is null and cash_at is null",
    ],
    [
      ["one_delivery"],
      "update shipments set status = 'delivered', status_changed_at = now() where status = 'at_warehouse'",
    ],
    [
      ["commissions"],
      `select post_entry('courier_closing', now(), min(branch_id), null, null, null, 'x', null,
         jsonb_build_array(jsonb_build_object('kind', 'courier_commission', 'user_id', min(id::text), 'amount', 900000),
           jsonb_build_object('kind', 'bank', 'amount', -900000)))
       from users where branch_id is not null`,
    ],
    [["payout_lines"], "update merchant_dues set payout_id = null where payout_id is not null"],
    [
      ["early_pay"],
      "update merchant_dues set cash_at = null, cash = 0 where payout_id is not null",
    ],
    [
      ["differences"],
      "update cases set closed_at = now(), stage = 'closed', outcome = 'company_bears' where kind = 'cash_shortage'",
    ],
    [["deposits"], "update cases set value = value - 1 where kind = 'cash_surplus'"],
    [
      ["compensations"],
      `insert into compensations (case_id, shipment_id, merchant_id, merchant_name, branch_id,
         status, reason, basis, amount, paid_amount, paid_at, note, needed_scope, needed_people)
       select c.id, s.id, s.merchant_id, 'x', b.id, 'paid', 'lost', 'collected', 5, 5, now(), 'x',
         'branch', 1
       from (select id from cases limit 1) c, (select id, merchant_id from shipments limit 1) s,
         (select id from branches limit 1) b`,
    ],
    [["payout_lines", "in_transit"], "update payouts set amount = amount + 1 where status = 'out'"],
    [["boxes"], "update box_checks set counted = counted + 1"],
  ])("%s", async (codes, query) => {
    const results = await afterBreaking(run(query));
    expect(wrong(results)).toEqual(codes);
    const [first] = results.filter(({ failures }) => failures > 0);
    expect(first?.first[0]?.label).toBeTruthy();
  });
});

describe("ما تجمعه القاعدة من الدفتر يُقارن به", () => {
  // التطبيق نفسه لا يكتب فيها، فيُفسدها مالك القاعدة ثم يعيدها
  test.each<[LedgerCheckCode[], string, string]>([
    [["day_sums"], "ledger_months", "amount"],
    [["day_sums", "profit_sums"], "ledger_days", "amount"],
    [["profit_sums"], "profit_days", "amount"],
    [["profit_sums"], "profit_lines", "couriers"],
  ])("%s من %s", async (codes, table, column) => {
    await w.owner.query(`update ${table} set ${column} = ${column} + 1`);
    const results = await afterBreaking(async () => undefined);
    await w.owner.query(`update ${table} set ${column} = ${column} - 1`);
    expect(wrong(results)).toEqual(codes);
    expect(wrong(await afterBreaking(async () => undefined))).toEqual([]);
  });

  test("لا يكتبها التطبيق", async () => {
    for (const table of ["ledger_days", "ledger_months", "profit_days", "profit_lines"]) {
      await expect(afterBreaking(run(`delete from ${table}`))).rejects.toThrow();
    }
  });
});

test("مرة كل ليلة بعد الثالثة، وتقرؤه الإدارة العامة وحدها", async () => {
  await w.owner.query("delete from ledger_checks");
  const read = (cookie: string) => w.must<LedgerCheck[]>(cookie, "GET", "/api/ledger-checks");
  await checkLedgerNightly(w.db, new Date("2026-03-01T02:59:00+03:00"));
  expect(await read(w.cookies.admin)).toEqual([]);
  await Promise.all(
    [1, 2].map(() => checkLedgerNightly(w.db, new Date("2026-03-01T03:00:00+03:00"))),
  );
  await checkLedgerNightly(w.db, new Date("2026-03-01T09:00:00+03:00"));
  expect(await read(w.cookies.admin)).toMatchObject([{ day: "2026-03-01", failures: 0 }]);
  expect(await read(w.cookies.manager)).toEqual([]);
});
