/** ما يحمي ليلة النقل من نفسها: من يفعل ماذا، ومن يرى ماذا، وما يُسقط التأكيد أو يمنع الإلغاء */
import type { Opening, OpeningRowShown } from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { createNight, LINE, type Night, SHOPS } from "../../../test/opening-night.ts";
import { checkLedger } from "../ledger-checks/nightly.ts";

let n: Night;
/** دور جمعت فيه الإدارة كل صلاحيات النقل */
let allInOne: { id: string; cookie: string };

const rows = async (sql: string, values: unknown[] = []) =>
  (await n.b.owner.query(sql, values)).rows;
const statusOf = async (by: string, path: string, body?: object, method = "POST") =>
  (await n.b.call(by, method, `/api/openings/${path}`, body)).statusCode;
const cancel = (id: number) =>
  statusOf(n.cookies.approver, `${id}/cancel`, { reason: "اختبار الإلغاء" });

beforeAll(async () => {
  n = await createNight();
  await rows(`insert into roles (key, label, hint, permissions, grants, requires_mfa, is_staff)
    select 'moves_all', 'كل النقل', hint, permissions || '{openings.check,openings.prepare}', '{}', true, true
    from roles where key = 'hq_admin'`);
  await rows("insert into role_scopes (role, scope) values ('moves_all', 'company')");
  const person = await n.b.addPerson("moves_all", "company");
  allInOne = { id: person.id, cookie: await n.b.signIn(person) };
  const id = await n.start();
  await n.upload(id, "merchants", SHOPS);
  await n.b.must(n.cookies.manager, "POST", `/api/openings/${id}/merchants`);
});
beforeEach(() => n.startOver());
afterAll(() => n.b.close());

test("ن3 ون13: صندوق زائد يُلغى نقله وتعود الأمانة صفراً", async () => {
  const id = await n.open({ box: { counted: 130_000, booked: 100_000 } });
  expect(0 - (await n.ledgerOf("customer_deposit"))).toBe(30_000);
  expect(await cancel(id)).toBe(200);
  for (const kind of ["customer_deposit", "cash_box", "opening_balance", "merchant_due"]) {
    expect(Math.abs(await n.ledgerOf(kind)), kind).toBe(0);
  }
  const checks = await n.b.db.asSystem((tx) => checkLedger(tx, "2026-12-26"));
  expect(checks.filter(({ failures }) => failures > 0)).toEqual([]);
});

test("تأكيد التاجر للمبلغ نفسه: ملف جديد بالمجموع نفسه يعيد الاتصال بمن تغيّر رصيده", async () => {
  const due = (merchant: string, net: number) => ({ merchant, reason: "رصيد سابق", net });
  const third = due("103", 90_000);
  const id = await n.prepare({ dues: [due("101", 200_000), due("102", 300_000), third] });
  await n.agree(id, { merchants: 590_000, held: 590_000 });
  await n.upload(id, "dues", [due("101", 480_000), due("102", 20_000), third]);
  const { calls, checks } = await n.get(id);
  expect(calls.map(({ amount, result }) => [amount, result])).toEqual([
    [480_000, null],
    [90_000, "confirmed"],
    [20_000, null],
  ]);
  expect(checks.find(({ code }) => code === "calls")?.isOk).toBe(false);
});

test("من رأى الفرق لا يحذف الدفعة، ومن يوافق يعرف أن قبلها دفعة حُذفت", async () => {
  const id = await n.prepare({});
  await n.step("office", id, "figures", { merchants: 1, held: 1, hasOwnRecords: true }, "PUT");
  expect(await statusOf(n.cookies.office, `${id}`, undefined, "DELETE")).toBe(403);
  expect(await statusOf(n.cookies.accountant, `${id}`, undefined, "DELETE")).toBe(403);
  await n.b.must(n.cookies.approver, "DELETE", `/api/openings/${id}`);
  const again = await n.start();
  expect((await n.get(again)).removedBefore).toEqual({
    at: expect.any(String),
    byName: expect.stringContaining("hq_admin"),
  });
  expect((await n.get(again, "manager")).removedBefore).toBeNull();
});

test("ن12: من كتب دفتر صندوق أو ديناً أو اتصل بتاجر لا يرفع ولا يوافق", async () => {
  const id = await n.prepare({});
  const { calls } = await n.agree(id, { merchants: 200_000, held: 200_000 });
  await n.sign(id);
  const merchantId = calls[0]?.merchantId;
  const books = `${id}/counts/${n.people.absent.id}/booked`;
  const about = { userId: n.people.absent.id, amount: 1000, instalment: 1000 };
  const parts: [string, () => Promise<number>][] = [
    [
      "opening_calls",
      () =>
        statusOf(
          ...([allInOne.cookie, `${id}/calls/${merchantId}`] as const),
          { result: "confirmed", note: null },
          "PUT",
        ),
    ],
    [
      "opening_debts",
      () => statusOf(allInOne.cookie, `${id}/debts`, { ...about, reason: "سلفة", paper: "9" }),
    ],
    [
      "opening_counts",
      () => statusOf(allInOne.cookie, books, { booked: 0, isCourier: true }, "PUT"),
    ],
  ];
  for (const [table, act] of parts) {
    expect(await act(), table).toBe(200);
    expect(await statusOf(allInOne.cookie, `${id}/approve`), table).toBe(403);
    expect((await n.send(id, "dues", [LINE], allInOne.cookie)).statusCode, table).toBe(403);
    const column = { opening_calls: "called_by", opening_debts: "added_by" }[table] ?? "booked_by";
    await rows(`update ${table} set ${column} = $1 where ${column} = $2`, [
      n.people.office.id,
      allInOne.id,
    ]);
  }
  // لم يبق له فيها شيء
  await n.step("manager", id, "sign", { nothingOnTheWay: true });
  expect(await statusOf(allInOne.cookie, `${id}/approve`)).toBe(200);
});

test("ديون الموظفين للإدارة ومدير الفرع، ولا يراها من يعدّ معهم", async () => {
  const id = await n.start();
  await n.step("office", id, "debts", {
    ...{ userId: n.people.absent.id, amount: 90_000, instalment: 30_000 },
    ...{ reason: "سلفة زواج", paper: "12" },
  });
  const seenBy = async (by: Parameters<Night["get"]>[1]) => (await n.get(id, by)).debts.length;
  expect([await seenBy("office"), await seenBy("manager")]).toEqual([1, 1]);
  expect([await seenBy("store"), await seenBy("accountant")]).toEqual([0, 0]);
});

test("هاتف الزبون كامل لمن رفع الملف، وغيره يطلبه بسبب", async () => {
  const id = await n.prepare({ shipments: [{ oldNumber: "M-1", merchant: "101" }] });
  const phoneFor = async (by: string) => {
    const path = `/api/openings/${id}/rows?kind=shipments`;
    return (await n.b.must<OpeningRowShown[]>(by, "GET", path))[0]?.cells.find((cell) =>
      cell.startsWith("0770"),
    );
  };
  expect(await phoneFor(n.cookies.accountant)).toBe("07701234567");
  expect(await phoneFor(n.cookies.approver)).not.toBe("07701234567");
  const file = (extra: string, by = n.cookies.approver) =>
    n.b.call(by, "GET", `/api/exports/opening-rows?format=xlsx&kind=shipments&id=${id}${extra}`);
  expect((await file("&phonesFor=")).statusCode).toBe(422);
  expect((await file("&phonesFor=مطابقة", n.cookies.office)).statusCode).toBe(403);
  expect((await file("&phonesFor=مطابقة الهواتف")).statusCode).toBe(200);
  const [logged] = await rows("select has_phones from export_files order by id desc limit 1");
  expect(logged).toEqual({ has_phones: true });
});

test("طلب من تاجر فرع آخر على شحنة في الدفعة يمنع الإلغاء", async () => {
  const id = await n.open({ shipments: [{ oldNumber: "G-1", merchant: "101" }] });
  await rows(
    `insert into audit_log (action, entity_id, entity_label, branch_id)
     select 'shipment.updated', number, 'طلب', $1 from shipments
     where old_number = 'G-1' and status <> 'cancelled'`,
    [n.b.mosul.id],
  );
  expect(await cancel(id)).toBe(409);
});

test("حسابات آلاف التجار على ضغطات: كل ضغطة تكمل من حيث وقفت التي قبلها", async () => {
  const id = await n.start();
  const many = Array.from({ length: 305 }, (_, i) => ({
    ...{ oldNumber: `9${i + 1000}`, name: `تاجر ${i}` },
    phone: `0783${String(1_000_000 + i)}`,
  }));
  await n.upload(id, "merchants", many);
  const made = () =>
    n.b.must<{ created: number; left: number }>(
      n.cookies.manager,
      "POST",
      `/api/openings/${id}/merchants`,
    );
  expect(await made()).toMatchObject({ created: 300, left: 5 });
  expect((await n.get(id)) satisfies Opening).toMatchObject({ newMerchants: 5 });
  expect(await made()).toMatchObject({ created: 5, left: 0 });
});

test("شحنة قد يكون ثمنها دُفع ثم فُقدت: قضية فقدانها تقول ذلك", async () => {
  const cash = { cash: 60_000, fee: 5_000, net: -55_000 };
  await n.open({
    ...{ shipments: [{ oldNumber: "L-1", merchant: "102" }], dues: [] },
    disputes: [{ merchant: "102", oldNumber: "L-1", ...cash }],
  });
  const [{ number, maybe_paid }] = await rows(`select number, maybe_paid from shipments s
    join moved_shipments m on m.shipment_id = s.id where s.old_number = 'L-1'
    and s.status <> 'cancelled'`);
  await n.b.mustAct(n.cookies.manager, number, "report_missing", { note: "ليست في الرف" });
  const [{ note }] = await rows("select note from cases where kind = 'missing'");
  expect(note).toBe(`ليست في الرف. ${maybe_paid}`);
});
