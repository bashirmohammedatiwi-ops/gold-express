/** فلاتر المال في قائمة الشحنات: مكانه الآن، ومستنداته، وما لا يعرفه من يعدّه */
import { randomUUID } from "node:crypto";
import {
  dayOfText,
  type ListedShipment,
  type MoneyFilter,
  moneyText,
  notesOf,
  type Payout,
  type Shipment,
  type ShipmentList,
  type ShipmentTotals,
  type TransferDetail,
} from "@dahab/shared";
import readXlsx from "read-excel-file/node";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { countCash, deliverBy, resetMoney } from "../../../test/money.ts";
import type { Person } from "../../../test/world.ts";

let w: BranchWork;
let treasurer: string;
let cashier: string;
let stock: { person: Person; cookie: string };
let supervisor: { person: Person; cookie: string };
let najafAccountant: string;
let najafManager: string;

beforeAll(async () => {
  w = await createBranchWork();
  const signed = async (role: string, branchId: number) => {
    const person = await w.addPerson(role, "branch", { branchId });
    return { person, cookie: await w.signIn(person) };
  };
  treasurer = await w.signIn(await w.addPerson("accountant", "company"));
  stock = await signed("operations", w.basra.id);
  supervisor = await signed("supervisor", w.basra.id);
  najafAccountant = (await signed("accountant", w.najaf.id)).cookie;
  najafManager = (await signed("branch_manager", w.najaf.id)).cookie;
  cashier = w.cookies.witness;
});
beforeEach(() => resetMoney(w));
afterAll(() => w.close());

const list = async (query: string, cookie = w.cookies.admin): Promise<ListedShipment[]> =>
  (await w.must<ShipmentList>(cookie, "GET", `/api/shipments?${query}`)).items;
const numbers = async (query: string, cookie?: string) =>
  (await list(query, cookie)).map(({ number }) => number);
const totals = (query: string, cookie = w.cookies.admin) =>
  w.must<ShipmentTotals>(cookie, "GET", `/api/shipments/totals?${query}`);
const places: MoneyFilter[] = [
  ...(["customer", "courier", "carrier", "branch", "to_company"] as const),
  ...(["company", "to_merchant", "paid"] as const),
];
/** في أي فلتر مكان تظهر. واحد دائماً: النقد لا يكون في مكانين */
const placeOf = async (number: string): Promise<MoneyFilter[]> => {
  const found: MoneyFilter[] = [];
  for (const place of places) {
    if ((await numbers(`money=${place}`)).includes(number)) found.push(place);
  }
  return found;
};
const deliver = async (codAmount = 60_000): Promise<string> => {
  const number = await w.stored({ codAmount });
  if (codAmount === 0) {
    await w.goOut(w.people.courier, number);
    await w.accept(w.people.courier);
    await w.proveDoor(number);
    await w.mustAct(w.cookies.courier, number, "deliver", { collected: 0 });
  } else await deliverBy(w, w.people.courier, w.cookies.courier, number, codAmount);
  return number;
};
const count = () => countCash(w, w.people.courier, w.cookies.courier);

async function sendRemit(): Promise<TransferDetail> {
  const post = (cookie: string, path: string, body?: object) =>
    w.must<TransferDetail>(cookie, "POST", `/api/cash-transfers${path}`, body);
  await w.must(w.cookies.admin, "PUT", "/api/work-rules", {
    ...{ branchId: w.basra.id, rules: { operatingFloat: 0 }, daysOff: null },
  });
  const { id } = await post(w.cookies.manager, "", { kind: "remit", branchId: w.basra.id });
  const { rows } = await w.owner.query<{ balance: string }>(
    "select balance from accounts where kind = 'cash_box' and branch_id = $1 and balance > 0",
    [w.basra.id],
  );
  const inBox = rows.reduce((sum, { balance }) => sum + Number(balance), 0);
  await post(cashier, `/${id}/count`, { notes: notesOf(inBox) });
  await post(cashier, `/${id}/parcel`, {
    seal: "S-1",
    carrierId: w.people.courier2.id,
    witnessIds: [stock.person.id, supervisor.person.id],
  });
  await post(stock.cookie, `/${id}/witness`);
  await post(supervisor.cookie, `/${id}/witness`);
  return post(cashier, `/${id}/send`);
}

/** أول ما في القاعدة: أيامها أقدم من كل ما بعدها، كما في الواقع */
describe("دخلت المخزن، وآخر حركة، والرحلة", () => {
  test("اليوم بتوقيت بغداد، ودخولها يُكتب مرة واحدة", async () => {
    const [number, other] = [await w.create(), await w.create()];
    const today = "storedFrom=today&storedTo=today";
    expect(await numbers(today)).not.toContain(number);
    await w.mustAct(w.cookies.najafStore, number, "warehouse_in");
    expect(await numbers(today)).toContain(number);
    expect(await numbers(today)).not.toContain(other);
    const [row] = await list(`q=${number}`);
    expect(Date.now() - Date.parse(row?.storedAt ?? "")).toBeLessThan(60_000);

    const id = "(select id from shipments where number = $1)";
    await w.owner.query(
      `update store_entries set at = '2026-02-10 23:59+03' where shipment_id = ${id}`,
      [number],
    );
    await w.owner.query(
      "update shipments set created_at = '2026-02-09 10:00+03' where number = any ($1)",
      [[number, other]],
    );
    await w.owner.query(
      `insert into shipment_events (shipment_id, type, status) values (${id}, 'warehouse_in', 'at_warehouse')`,
      [number],
    );
    expect(await numbers("storedFrom=2026-02-10&storedTo=2026-02-10")).toEqual([number]);
    expect(await numbers("storedFrom=2026-02-11&storedTo=2026-02-12")).toEqual([]);
    expect(await numbers("storedFrom=2026-01-01&storedTo=2026-02-10")).toEqual([number]);
    const day = "storedFrom=2026-02-10&storedTo=2026-02-10";
    expect(await numbers(day, w.cookies.mosulManager)).toEqual([]);
  });

  test("آخر حركة بأي حالة، لا التسليم وحده", async () => {
    const number = await w.create();
    await w.owner.query(
      `update shipments set created_at = '2026-03-01 10:00+03',
         status_changed_at = '2026-03-05 11:00+03' where number = $1`,
      [number],
    );
    expect(await numbers("movedFrom=2026-03-05&movedTo=2026-03-05")).toEqual([number]);
    expect(await numbers("movedTo=2026-03-04&createdFrom=2026-03-01")).toEqual([]);
    expect(await numbers("deliveredFrom=2026-03-05&deliveredTo=2026-03-05")).toEqual([]);
  });

  test("رقم الرحلة يجد ما حُمّل فيها ولو نزل منها، ومن لا يراها لا يجد شيئاً", async () => {
    const number = await w.stored({}, w.najaf);
    const { rows } = await w.owner.query<{ id: number }>(
      `insert into trips (from_branch_id, to_branch_id, driver_id, driver_name, expected_at, opened_by)
       values ($1, $2, $3, 'س', now(), $3) returning id`,
      [w.najaf.id, w.basra.id, w.people.najafDriver.id],
    );
    const tripId = rows[0]?.id;
    await w.owner.query(
      `insert into trip_shipments (trip_id, shipment_id, loaded_at)
       select $1, id, now() from shipments where number = $2`,
      [tripId, number],
    );
    expect(await list(`tripId=${tripId}`)).toMatchObject([{ number, tripId }]);
    expect(await numbers(`tripId=${tripId}`, w.cookies.mosulManager)).toEqual([]);
  });
});

describe("أين مالها الآن", () => {
  /** حساب التاجر في الفرع الذي سلّم، فدفعته من الصندوق نفسه */
  const paidHere = async (): Promise<number> => {
    const move = (branchId: number) =>
      w.owner.query("update merchants set branch_id = $1 where id = $2", [branchId, w.shop]);
    await move(w.basra.id);
    const { id } = await w.must<Payout>(cashier, "POST", "/api/payouts", {
      ...{ merchantId: w.shop, method: "at_branch", amount: null },
    });
    await move(w.najaf.id);
    return id;
  };

  test("من الزبون إلى صندوق الإدارة، في مكان واحد كل مرة", async () => {
    const number = await w.stored({ codAmount: 60_000 });
    expect(await placeOf(number)).toEqual(["customer"]);
    await deliverBy(w, w.people.courier, w.cookies.courier, number, 60_000);
    expect(await placeOf(number)).toEqual(["courier"]);
    const closingId = await count();
    expect(await placeOf(number)).toEqual(["branch"]);
    const remit = await sendRemit();
    expect(await placeOf(number)).toEqual(["to_company"]);
    const answer = async (cookie: string) =>
      (await w.must<Shipment>(cookie, "GET", `/api/shipments/${number}`)).money;
    const onRoad = { kind: "remit", id: remit.id, isDone: false, opens: true };
    expect(await answer(cashier)).toMatchObject({
      ...{ place: "to_company", since: expect.any(String) },
      papers: [{ kind: "closing", id: closingId, isDone: true, opens: true }, onRoad],
    });
    expect((await answer(w.cookies.najafStore)).papers).toMatchObject([
      { kind: "closing", opens: false },
      { ...onRoad, opens: false },
    ]);
    await w.must(treasurer, "POST", `/api/cash-transfers/${remit.id}/receive`, {
      notes: notesOf(remit.sent ?? 0),
    });
    expect(await placeOf(number)).toEqual(["company"]);
    const [row] = await list(`closingId=${closingId}`);
    expect(row).toMatchObject({
      number,
      money: { place: "company", isMerchantPaid: false, closingId, payoutId: null },
    });
  });

  test("ما عُدّ بعد خروج التوريد يبقى في الفرع", async () => {
    const before = await deliver();
    await count();
    await sendRemit();
    await w.owner.query("delete from courier_days");
    const after = await deliver();
    await count();
    expect(await numbers("money=to_company")).toEqual([before]);
    expect(await numbers("money=branch")).toEqual([after]);
  });

  test("دفعة راجعها الفرع لا يحمل التوريد نقدها: إذا أُلغيت بعده فهو في الصندوق", async () => {
    const number = await deliver();
    await count();
    const id = await paidHere();
    await sendRemit();
    expect(await placeOf(number)).toEqual(["branch"]);
    await w.must(cashier, "POST", `/api/payouts/${id}/cancel`, { note: "لم يأتِ" });
    expect(await placeOf(number)).toEqual(["branch"]);
    await w.owner.query("delete from courier_days");
    await deliver();
    await count();
    await sendRemit();
    expect(await placeOf(number)).toEqual(["to_company"]);
  });

  test("ودفعة بعد خروج التوريد وإلغاؤها لا تعيد نقدها إلى الفرع", async () => {
    const number = await deliver();
    await count();
    await sendRemit();
    const id = await paidHere();
    await w.must(cashier, "POST", `/api/payouts/${id}/cancel`, { note: "لم يأتِ" });
    expect(await placeOf(number)).toEqual(["to_company"]);
  });

  test("بلا نقد لا مكان لمالها، والراجعة والملغاة كذلك", async () => {
    const free = await deliver(0);
    const back = await w.stored();
    await w.owner.query("update shipments set direction = 'return' where number = $1", [back]);
    expect(await placeOf(free)).toEqual([]);
    expect(await placeOf(back)).toEqual([]);
    const [row] = await list(`q=${free}`);
    expect(row?.money.place).toBeNull();
    expect(row && moneyText(row.money)).toBeNull();
  });

  test("تسليم صُحح يعيدها إلى الزبون", async () => {
    const number = await deliver();
    await w.mustAct(w.cookies.manager, number, "correct_delivery", { note: "ضغط بالخطأ" });
    expect(await numbers("money=courier")).toEqual([]);
    expect(await placeOf(number)).toEqual(["customer"]);
  });
});

describe("حق التاجر ومستنداته", () => {
  test("جاهز، ثم محجوز في دفعة، ثم خرج، ثم دُفع. والدفعة تجد شحناتها", async () => {
    const number = await deliver();
    expect(await numbers("money=owed")).toEqual([number]);
    expect(await numbers("money=available")).toEqual([]);
    const closingId = await count();
    expect(await numbers("money=available")).toEqual([number]);

    const { id } = await w.must<Payout>(najafAccountant, "POST", "/api/payouts", {
      ...{ merchantId: w.shop, method: "sent", amount: null },
    });
    expect(await numbers("money=available")).toEqual([]);
    expect(await numbers("money=reserved")).toEqual([number]);
    expect(await numbers(`payoutId=${id}`)).toEqual([number]);
    expect(await numbers(`payoutId=${id}&closingId=${closingId}`)).toEqual([number]);
    expect(await numbers(`payoutId=${id + 1}`)).toEqual([]);

    await w.owner.query("update payouts set status = 'out', out_at = now() where id = $1", [id]);
    expect(await placeOf(number)).toEqual(["to_merchant"]);
    await w.owner.query("update payouts set status = 'paid', paid_at = now() where id = $1", [id]);
    await w.owner.query("update merchant_dues set paid_at = now() where payout_id = $1", [id]);
    expect(await placeOf(number)).toEqual(["paid"]);
    expect(await numbers("money=owed")).toEqual([]);
    expect(await list(`payoutId=${id}`)).toMatchObject([{ money: { payoutId: id, closingId } }]);
  });

  test("دُفع قبل أن يصل نقده: النقد عند المندوب، والتاجر أخذ حقه", async () => {
    const number = await deliver();
    await w.owner.query("update merchant_dues set paid_at = now()");
    expect(await placeOf(number)).toEqual(["courier", "paid"]);
    const [row] = await list(`q=${number}`);
    expect(row && moneyText(row.money)).toBe("عند المندوب، ودُفع للتاجر");
  });

  test("ما أوقفته قضية قيد التحقق", async () => {
    const number = await deliver();
    await count();
    await w.owner.query("update merchant_dues set held_by_case_id = 1");
    expect(await numbers("money=held")).toEqual([number]);
    expect(await numbers("money=available")).toEqual([]);
  });

  test("فرع آخر لا يجد شحنات غيره بأي رقم", async () => {
    await deliver();
    const closingId = await count();
    for (const query of [`closingId=${closingId}`, "money=branch", "money=owed"]) {
      expect(await numbers(query, w.cookies.mosulManager), query).toEqual([]);
      expect((await numbers(query, najafManager)).length, query).toBe(1);
    }
  });

  test("مع يوم تسليم أو تاجر أو بلا شيء: لكل منها طريقه في القاعدة، والجواب واحد", async () => {
    const boxed = await deliver();
    await count();
    const remit = await sendRemit();
    await w.must(treasurer, "POST", `/api/cash-transfers/${remit.id}/receive`, {
      notes: notesOf(remit.sent ?? 0),
    });
    await w.owner.query("delete from courier_days");
    const carried = await deliver();
    const today = dayOfText("today");
    const others = ["", `&deliveredFrom=${today}&deliveredTo=${today}`, `&merchantId=${w.shop}`];
    for (const cookie of [w.cookies.admin, najafManager]) {
      for (const other of others) {
        expect(await numbers(`money=company${other}`, cookie), other).toEqual([boxed]);
        expect(await numbers(`money=available${other}`, cookie), other).toEqual([boxed]);
        expect(await numbers(`money=owed${other}`, cookie), other).toEqual([carried, boxed]);
        expect((await totals(`money=owed${other}`, cookie)).count, other).toBe(2);
      }
    }
    const past = "&deliveredFrom=2026-01-01&deliveredTo=2026-01-02";
    expect(await numbers(`money=owed${past}`)).toEqual([]);
  });
});

describe("من يعدّ النقد", () => {
  test("يجد ما عند المندوب بلا مبلغه، في الصف والمجموع ومدى المبلغ", async () => {
    const number = await deliver(73_000);
    const [row] = await list("money=courier", cashier);
    expect(row).toMatchObject({ number, codAmount: null, money: { place: "courier" } });
    const hidden = { count: 1, isMore: false, amount: 0, hidden: 1 };
    expect(await totals("money=courier", cashier)).toEqual(hidden);
    expect(await totals("money=owed", cashier)).toEqual(hidden);
    expect(await numbers("money=courier&minAmount=73000", cashier)).toEqual([]);
    expect((await totals("money=courier")).amount).toBe(73_000);
  });

  test("الإقفال وهو يُعدّ لا يكشف مبلغه برقمه", async () => {
    await deliver(73_000);
    expect((await w.closeDay(w.people.courier)).statusCode).toBe(200);
    const { rows } = await w.owner.query<{ id: number }>(
      `insert into cash_closings (courier_id, courier_name, branch_id, cashier_id, cashier_name,
         owed, shipments, commission)
       select $1, 'م', $2, $3, 'ع', 73000, 1, 0 returning id`,
      [w.people.courier.id, w.basra.id, w.people.courier2.id],
    );
    await w.owner.query("update merchant_dues set closing_id = $1", [rows[0]?.id]);
    expect(await list(`closingId=${rows[0]?.id}`, cashier)).toMatchObject([{ codAmount: null }]);
    expect(await totals(`closingId=${rows[0]?.id}`, cashier)).toMatchObject({
      hidden: 1,
      amount: 0,
    });
  });

  test("ولا من تحديد الشحنات بمدى المبلغ، ولا من ملفها بكل أعمدته وحركتها، ولو رُفضت ودُفعت أجرتها", async () => {
    const number = await deliver(73_250);
    const refused = await w.stored({ codAmount: 40_000 });
    await w.goOut(w.people.courier, refused);
    await w.accept(w.people.courier);
    const at = new Date().toISOString();
    const result = { requestId: randomUUID(), number: refused, result: "fail_attempt", at };
    const [saved] = await w.must<[{ outcome: string }]>(
      w.cookies.courier,
      "POST",
      "/api/courier-app/results",
      { sentAt: at, results: [{ ...result, knownAt: at, reason: "refused", feePaid: 5000 }] },
    );
    expect(saved.outcome).toBe("saved");

    const chosen = async (cookie: string, filters: string) => {
      const me = await w.must<{ user: { id: string } }>(cookie, "GET", "/api/auth/me");
      const body = { expectedUserId: me.user.id, numbers: [number] };
      return w.must(cookie, "POST", `/api/shipments/selection?${filters}`, body);
    };
    for (const range of ["minAmount=73250", "maxAmount=73250", "minAmount=1"]) {
      expect(await chosen(cashier, range), range).toEqual({ numbers: [] });
      expect(await chosen(w.cookies.admin, range), range).toEqual({ numbers: [number] });
    }
    const file = async (cookie: string) => {
      const path = `/api/exports/shipments?branchId=${w.basra.id}&moves=true&format=xlsx`;
      const res = await w.call(cookie, "GET", path);
      expect(res.statusCode, res.body.slice(0, 200)).toBe(200);
      return JSON.stringify(await readXlsx(res.rawPayload));
    };
    const [hidden, shown] = [await file(cashier), await file(w.cookies.admin)];
    expect(shown).toContain("73250");
    expect(shown).toContain(number);
    expect(hidden).toContain(number);
    expect(hidden).not.toMatch(/73,?250/);
    expect(hidden).not.toContain("دفع الزبون");
  });

  test("محاسب الإدارة لا يجمع ما في الطريق إليه من شحناته", async () => {
    await deliver(73_000);
    await count();
    await sendRemit();
    expect(await list("money=to_company", treasurer)).toMatchObject([{ codAmount: null }]);
    expect(await totals("money=to_company", treasurer)).toMatchObject({ amount: 0, hidden: 1 });
    expect(await numbers("money=to_company&minAmount=1", treasurer)).toEqual([]);
    expect((await totals("money=to_company")).amount).toBe(73_000);
  });

  test("ولا يعرفه بفلتر آخر، ولا من صفحتها، ولا من الملف. وبعد عدّه يراه", async () => {
    const number = await deliver(81_250);
    await count();
    const remit = await sendRemit();
    for (const query of ["money=owed", `branchId=${w.basra.id}`, `q=${number}`]) {
      const amounts = (await list(query, treasurer)).map(({ codAmount }) => codAmount);
      expect(amounts, query).not.toContain(81_250);
      expect((await totals(query, treasurer)).hidden, query).toBe(1);
    }
    expect(await numbers(`branchId=${w.basra.id}&minAmount=81250`, treasurer)).toEqual([]);
    const page = () => w.must<Shipment>(treasurer, "GET", `/api/shipments/${number}`);
    expect(JSON.stringify(await page())).not.toMatch(/81,?250/);
    const file = await w.call(
      treasurer,
      "GET",
      `/api/exports/shipments?branchId=${w.basra.id}&columns=amount,money&format=xlsx`,
    );
    expect(file.statusCode, file.body.slice(0, 200)).toBe(200);
    expect(JSON.stringify(await readXlsx(file.rawPayload))).not.toContain("81250");
    const moved = await w.call(
      treasurer,
      "GET",
      `/api/exports/shipments?branchId=${w.basra.id}&moves=true&format=xlsx`,
    );
    expect(moved.statusCode, moved.body.slice(0, 200)).toBe(200);
    expect(JSON.stringify(await readXlsx(moved.rawPayload))).not.toMatch(/81,?250/);
    // مدير الشركة لا يعدّه، فيراه
    expect((await list(`q=${number}`))[0]?.codAmount).toBe(81_250);
    await w.must(treasurer, "POST", `/api/cash-transfers/${remit.id}/receive`, {
      notes: notesOf(remit.sent ?? 0),
    });
    expect((await page()).codAmount).toBe(81_250);
  });
});

test("الملف فيه أعمدة المال كما في الشاشة، وفلتر المال مكتوب في رأسه", async () => {
  await deliver();
  const closingId = await count();
  const query = "money=branch&columns=amount,money,closing,payout,trip,stored&format=xlsx";
  const res = await w.call(w.cookies.admin, "GET", `/api/exports/shipments?${query}`);
  expect(res.statusCode).toBe(200);
  const sheets = await readXlsx(res.rawPayload);
  const written = sheets[0]?.data.map((row) => row.join("|")) ?? [];
  expect(JSON.stringify(sheets.slice(1))).toContain("أين مالها");
  expect(written).toContainEqual(
    expect.stringContaining("أين مالها|استلام نقد المندوب|دفعة التاجر"),
  );
  expect(written).toContainEqual(expect.stringContaining(`60000|في صندوق الفرع|${closingId}|`));
});

test("حركة كل شحنة في القائمة تنزل ورقة ثانية إذا طُلبت، بلا شحنة خارجها", async () => {
  const mine = await deliver();
  const other = await w.create();
  const read = async (cookie: string, query: string) => {
    const res = await w.call(cookie, "GET", `/api/exports/shipments?format=xlsx&${query}`);
    expect(res.statusCode, res.body.slice(0, 200)).toBe(200);
    return readXlsx(res.rawPayload);
  };
  const sheets = await read(w.cookies.admin, `q=${mine}&moves=true`);
  const moves = sheets.find(({ sheet }) => sheet === "حركة الشحنات")?.data ?? [];
  const steps = moves.filter((row) => row[0] === mine).map((row) => row[2]);
  expect(steps[0]).toBe("أُنشئت الشحنة");
  expect(steps.length).toBeGreaterThan(1);
  expect(moves.flat()).not.toContain(other);

  const plain = await read(w.cookies.admin, `q=${mine}`);
  expect(plain.map(({ sheet }) => sheet)).not.toContain("حركة الشحنات");
});
