import { randomUUID } from "node:crypto";
import type { CourierAppDay, CourierResultAnswer, OwnShipment, Shipment } from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork, inDays } from "../../../test/branch-work.ts";
import { giveTo, startCarrier } from "../../../test/carrier.ts";
import { createMerchantApp } from "../../../test/merchant-app.ts";
import { balances, countCash, resetMoney } from "../../../test/money.ts";

/** طلب في عدة طرود. كل قاعدة في docs/decisions.md لها اختبار هنا */

let w: BranchWork;
let store: string;
let courier: string;
let next = 0;
const FEE = 5000;

beforeAll(async () => {
  w = await createBranchWork();
  ({ store, courier } = w.cookies);
});
// أجرة رجوع، وعمولة لكل تسليم
beforeEach(async () => {
  await resetMoney(w);
  await w.must(w.cookies.admin, "PUT", "/api/work-rules", {
    ...{ branchId: null, daysOff: null, rules: { returnFee: 1000, courierCommission: 700 } },
  });
});
afterAll(() => w.close());

const body = (amounts: number[], over: object = {}) => ({
  ...{ requestId: randomUUID(), merchantId: w.shop, storeId: null, reference: `R-${++next}` },
  ...{ recipientName: "رنا جبار", recipientPhone: "07705550121", recipientPhone2: null },
  ...{ governorate: "basra", areaId: w.areas.ashar, address: "قرب الجامع" },
  ...{ codAmount: amounts[0], declaredValue: null, pieces: 1, description: "طرد أول" },
  ...{ notes: null, allowOpen: false },
  moreParcels: amounts.slice(1).map((codAmount, i) => ({
    ...{ codAmount, declaredValue: null, pieces: i + 2, description: `طرد ${i + 2}` },
  })),
  ...over,
});
const send = (amounts: number[], over: object = {}) =>
  w.call(w.cookies.najafStore, "POST", "/api/shipments", body(amounts, over));
/** أرقام طرود طلب جديد بترتيبها */
const order = async (amounts: number[], over: object = {}): Promise<string[]> => {
  const first = await w.must<Shipment>(
    ...[w.cookies.najafStore, "POST" as const, "/api/shipments", body(amounts, over)],
  );
  return [first.number, ...first.siblings.map(({ number }) => number)];
};
/** وصلت مخزن البصرة منذ قليل */
const arrive = (...numbers: string[]) =>
  w.owner.query(
    `update shipments set status = 'at_warehouse', holder_type = 'branch', current_branch_id = $1
     where number = any($2)`,
    [w.basra.id, numbers],
  );
const arrived = async (amounts: number[]) => {
  const numbers = await order(amounts);
  await arrive(...numbers);
  return numbers;
};
const out = async (amounts: number[]) => {
  const numbers = await arrived(amounts);
  await w.goOut(w.people.courier, ...numbers);
  await w.accept(w.people.courier);
  return numbers;
};
const deliver = (number: string, collected: number) =>
  w.act(courier, number, "deliver", { collected });
const fees = async (...numbers: string[]) =>
  Promise.all(numbers.map(async (number) => (await w.get(number)).fee));
/** ما على التاجر وله عن هذه الطرود */
const dues = async (...numbers: string[]) => {
  const { rows } = await w.owner.query<{ kind: string; amount: number; commission: number }>(
    `select d.kind, d.amount::int, d.commission::int from merchant_dues d
     join shipments s on s.id = d.shipment_id
     where s.number = any($1) and d.void_at is null order by d.id`,
    [numbers],
  );
  return rows;
};
const giveBack = async (number: string) => {
  await w.owner.query(
    `update shipments set status = 'at_warehouse', holder_type = 'branch', holder_user_id = null,
       holder_name = null, direction = 'return', return_decided_at = null, current_branch_id = $1
     where number = $2`,
    [w.najaf.id, number],
  );
  await w.returnToMerchant(w.cookies.najafStore, number, w.najaf);
};

describe("إنشاء الطلب", () => {
  test("كل طرد برقمه ومبلغه، وأجرة واحدة على أكبرها مبلغاً", async () => {
    const [one, two, three] = await order([10_000, 60_000, 0]);
    const first = await w.get(one ?? "");
    expect(first).toMatchObject({
      ...{ codAmount: 10_000, fee: 0, description: "طرد أول" },
      parcel: { order: one, no: 1, of: 3 },
      siblings: [
        { number: two, no: 2, status: "new" },
        { number: three, no: 3, status: "new" },
      ],
    });
    expect(await w.get(two ?? "")).toMatchObject({
      ...{ codAmount: 60_000, fee: FEE, pieces: 2, reference: first.reference },
      ...{ recipientName: "رنا جبار", parcel: { order: one, no: 2, of: 3 } },
    });
    expect(await fees(three ?? "")).toEqual([0]);
  });

  test("شحنة وحدها كما كانت، ورقم الوصل لا يتكرر لا في شحنة ولا في طلب", async () => {
    const reference = `S-${++next}`;
    const alone = await w.must<Shipment>(
      ...[w.cookies.najafStore, "POST" as const, "/api/shipments", body([20_000], { reference })],
    );
    expect(alone).toMatchObject({ parcel: null, siblings: [], fee: FEE });
    expect((await send([5000, 6000], { reference })).statusCode).toBe(409);
    const [first] = await order([5000, 6000]);
    const used = (await w.get(first ?? "")).reference;
    expect((await send([5000, 6000], { reference: used })).statusCode).toBe(409);
    expect((await send([5000], { reference: used })).statusCode).toBe(409);
    // لا يبقى منه طرد وحده
    const { rows } = await w.owner.query(
      "select count(*)::int as count from shipments where reference = $1",
      [reference],
    );
    expect(rows).toEqual([{ count: 1 }]);
  });

  test("الطلب المُعاد إرساله هو نفسه، وأكثر من عشرة طرود لا يُقبل", async () => {
    const same = body([10_000, 20_000]);
    const sendSame = () => w.call(w.cookies.najafStore, "POST", "/api/shipments", same);
    const [a, b] = await Promise.all([sendSame(), sendSame()]);
    expect(a.json().number).toBe(b.json().number);
    expect(a.json().siblings).toHaveLength(1);
    expect((await send(Array(11).fill(5000))).statusCode).toBe(422);
  });
});

describe("المخزن والمندوب", () => {
  const session = () => w.openSession(store, "go_out", { courierId: w.people.courier.id });
  const later = (id: number) =>
    w.owner.query("update scans set at = at - interval '5 seconds' where session_id = $1", [id]);

  test("ما وصل ينتظر الباقي: يُسأل عنه مرة ويقول أين هو، ويخرج إذا مُسح ثانية", async () => {
    const [one = "", two = "", three = ""] = await order([10_000, 20_000, 30_000]);
    await arrive(one);
    await w.owner.query("update shipments set status = 'picked_up' where number = $1", [two]);
    const id = await session();
    const scan = async () => (await w.scan(store, id, one)).scan;
    const refused = await scan();
    expect(refused).toMatchObject({ ok: false, reason: "order_apart" });
    expect(refused.message).toContain("طرد 1 من 3");
    expect(refused.message).toContain("الطرد 2 مع من استلمه من التاجر، والطرد 3 عند التاجر");
    expect((await w.get(one)).status).toBe("at_warehouse");
    // قرأها القارئ مرتين في لحظتها
    expect((await scan()).reason).toBe("order_apart");
    await later(id);
    expect(await scan()).toMatchObject({
      ok: true,
      message: "رنا جبار. طرد 1 من 3، وبقي 2 و3",
    });
    // ما رجع أو أُلغي لا ينتظره أحد
    await arrive(two);
    await w.mustAct(w.cookies.admin, three, "cancel", { note: "بطلب التاجر" });
    await w.owner.query("update shipments set direction = 'return' where number = $1", [one]);
    expect((await w.scan(store, await session(), two)).scan.ok).toBe(true);
  });

  test("موجودة كلها: تخرج بلا سؤال، وما بقي منها يظهر ناقصاً في المسح نفسه", async () => {
    const [one = "", two = ""] = await arrived([10_000, 20_000]);
    const id = await session();
    const { scan, counters } = await w.scan(store, id, one);
    expect(scan).toMatchObject({ ok: true, message: "رنا جبار. طرد 1 من 2، وبقي 2" });
    expect(counters.missing).toBe(1);
    const last = await w.scan(store, id, two);
    expect(last.scan.message).toBe("رنا جبار. طرد 2 من 2");
    expect(last.counters.missing).toBe(0);
    const day = await w.must<CourierAppDay>(courier, "GET", "/api/courier-app/day");
    const stops = day.stops.filter(({ parcel }) => parcel?.order === one);
    expect(stops.map(({ parcel }) => parcel?.no).toSorted()).toEqual([1, 2]);
  });

  test("أخوه مؤجل إلى يوم آخر أو مع مندوب آخر: يُسأل عنه أيضاً", async () => {
    const [one = "", two = ""] = await arrived([10_000, 20_000]);
    await w.owner.query("update shipments set postponed_to = $2 where number = $1", [
      ...[two, inDays(2)],
    ]);
    const { scan } = await w.scan(store, await session(), one);
    expect(scan.reason).toBe("order_apart");
    expect(scan.message).toContain("الطرد 2 موعده");
    await w.owner.query("update shipments set postponed_to = null where number = $1", [two]);
    await w.goOut(w.people.courier2, two);
    const name = (await w.get(two)).holderName;
    const again = (await w.scan(store, await session(), one)).scan;
    expect(again.message).toContain(`الطرد 2 مع ${name}`);
  });

  test("وصل الطلب على طرديه، فمسحه يسأل أيهما أمامه", async () => {
    const [one = "", two = ""] = await arrived([10_000, 20_000]);
    const { reference } = await w.get(one);
    const { scan } = await w.scan(store, await session(), reference ?? "");
    expect(scan).toMatchObject({ ok: false, reason: "choose_parcel" });
    expect((await w.get(two)).status).toBe("at_warehouse");
  });
});

describe("الأجرة والعمولة", () => {
  test("أول ما يُسلَّم يأخذ الأجرة، والبقية بلا أجرة، والعمولة واحدة للزيارة", async () => {
    const [one = "", two = ""] = await out([10_000, 60_000]);
    expect(await fees(one, two)).toEqual([0, FEE]);
    expect((await deliver(one, 10_000)).statusCode).toBe(200);
    expect(await fees(one, two)).toEqual([FEE, 0]);
    expect((await deliver(two, 60_000)).statusCode).toBe(200);
    expect(await dues(one, two)).toEqual([
      { kind: "delivery", amount: 5000, commission: 700 },
      { kind: "delivery", amount: 60_000, commission: 0 },
    ]);
    expect(await balances(w)).toMatchObject({ courier_cash: 70_000, merchant_due: 65_000 });
    // خط سير الثاني يقول أين ذهبت أجرته
    const moved = (await w.get(two)).events.find(({ note }) => note?.includes("وأخذها الطرد 1"));
    expect(moved).toMatchObject({
      type: "edit",
      details: { before: { fee: FEE }, after: { fee: 0 } },
    });
  });

  test("سُلّما في اللحظة نفسها: أجرة واحدة", async () => {
    const [one = "", two = ""] = await out([10_000, 60_000]);
    const both = await Promise.all([deliver(one, 10_000), deliver(two, 60_000)]);
    expect(both.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
    const taken = await fees(one, two);
    expect(taken.reduce((sum: number, fee) => sum + (fee ?? 0), 0)).toBe(FEE);
    expect((await dues(one, two)).reduce((sum, { amount }) => sum + amount, 0)).toBe(65_000);
  });

  test("أُلغي الذي عليه الأجرة أو فُقد: تنتقل إلى ما بقي", async () => {
    const [one = "", two = "", three = ""] = await order([10_000, 60_000, 20_000]);
    await w.mustAct(w.cookies.admin, two, "cancel", { note: "بطلب التاجر" });
    expect(await fees(one, two, three)).toEqual([0, 0, FEE]);
    await arrive(one, three);
    await w.mustAct(w.cookies.manager, three, "declare_lost", { note: "محضر" });
    expect(await fees(one, three)).toEqual([FEE, 0]);
    expect((await w.get(one)).events.at(-1)?.note).toContain("وانتقلت إليه من الطرد 3");
  });

  test("رجع بعد أن استلم الزبون غيره: لا أجرة رجوع", async () => {
    const [one = "", two = ""] = await out([10_000, 60_000]);
    await deliver(one, 10_000);
    await giveBack(two);
    expect(await dues(one, two)).toEqual([{ kind: "delivery", amount: 5000, commission: 700 }]);
  });

  test("رجع الطلب كله: أجرة رجوع واحدة مع آخر ما رجع", async () => {
    const [one = "", two = ""] = await out([10_000, 60_000]);
    await giveBack(two);
    expect(await dues(one, two)).toEqual([]);
    expect(await fees(one, two)).toEqual([FEE, 0]);
    await giveBack(one);
    expect(await dues(one, two)).toEqual([
      expect.objectContaining({ kind: "return_fee", amount: -1000 }),
    ]);
  });

  test("صاحب الطلب يعرف أجرة الرجوع قبل أن يرجع، والرقم نفسه بعد أن حُسبت", async () => {
    const merchant = await createMerchantApp(w).join("07801111111");
    const [one = "", two = ""] = await out([10_000, 20_000]);
    const back = async (number: string) =>
      (await merchant.must<OwnShipment>("GET", `shipments/${number}`)).back;
    expect(await back(one), "ما زال في الطريق إلى الزبون").toBeNull();
    await w.act(courier, one, "fail_attempt", { reason: "refused" });
    await giveBack(one);
    expect(await back(one), "أخوه لم ينته بعد").toMatchObject({ owed: null, isCharged: true });
    await w.owner.query(
      `update shipments set status = 'at_warehouse', direction = 'return', holder_type = 'branch',
         holder_user_id = null, holder_name = null, current_branch_id = $1 where number = $2`,
      [w.najaf.id, two],
    );
    expect(await back(two)).toMatchObject({ owed: 1000, paidByCustomer: 0, isCharged: false });
    await w.returnToMerchant(w.cookies.najafStore, two, w.najaf);
    expect(await back(two)).toMatchObject({ owed: 1000, isCharged: true });
  });

  test("أُلغي تسليم الذي عليه الأجرة ثم رجع، وغيره عند الزبون: تُحسب أجرة التوصيل", async () => {
    const [one = "", two = ""] = await out([60_000, 10_000]);
    await deliver(one, 60_000);
    await deliver(two, 10_000);
    await w.mustAct(w.cookies.manager, one, "correct_delivery", { note: "سلّمه لجاره بالخطأ" });
    expect(await dues(one, two)).toEqual([{ kind: "delivery", amount: 10_000, commission: 700 }]);
    expect(await balances(w)).toEqual({
      courier_cash: 10_000,
      merchant_due: 10_000,
      courier_commission: 700,
      commission_expense: 700,
    });
    const moved = await w.owner.query(
      "select before, after from audit_log where action = 'shipment.commission_moved' and entity_id = $1",
      [one],
    );
    expect(moved.rows).toEqual([{ before: { number: one }, after: { number: two } }]);
    await giveBack(one);
    expect((await dues(one, two)).reduce((sum, { amount }) => sum + amount, 0)).toBe(5000);
  });

  test("يعود الطرد في الزيارة نفسها، ثم يُصحّح الآخر: عمولة واحدة حتى يرجعا معاً", async () => {
    const [one = "", two = ""] = await out([60_000, 10_000]);
    await deliver(one, 60_000);
    await deliver(two, 10_000);
    const correct = (number: string) =>
      w.mustAct(w.cookies.manager, number, "correct_delivery", { note: "لم يستلم الطرد" });
    await correct(one);
    expect((await deliver(one, 60_000)).statusCode).toBe(200);
    expect((await dues(one, two)).map((d) => d.commission)).toEqual([700, 0]);
    expect(await balances(w)).toMatchObject({ courier_commission: 700, commission_expense: 700 });
    await correct(two);
    expect((await dues(one)).map((d) => d.commission)).toEqual([700]);
    await correct(one);
    expect(await balances(w)).toEqual({});
  });

  test("أُلغي الأول بعد العدّ: تبقى عمولة الزيارة مع الثاني ولا يُسترد ما أخذه", async () => {
    const [one = "", two = ""] = await out([60_000, 10_200]);
    await deliver(one, 60_000);
    await deliver(two, 10_200);
    await countCash(w, w.people.courier, courier);
    await w.mustAct(w.cookies.manager, one, "cancel_delivery", { note: "لم يستلم الطرد" });
    expect(await dues(one, two)).toEqual([{ kind: "delivery", amount: 10_200, commission: 700 }]);
    expect(await balances(w)).toEqual({
      cash_box: 69_500,
      customer_deposit: 60_000,
      merchant_due: 10_200,
      commission_expense: 700,
    });
  });

  test.each(["وحده", "بعد طلب آخر", "قبل طلب آخر"])(
    "صُحّح الطرد الثاني %s بعد نقل عمولة مدفوعة من الأول: لا تُسترد مرتين",
    async (when) => {
      const [one = "", two = ""] = await order([60_200, 10_000]);
      await arrive(one);
      const person = w.people.courier;
      const session = await w.openSession(store, "go_out", { courierId: person.id });
      expect((await w.scan(store, session, one)).scan.reason).toBe("order_apart");
      await w.owner.query("update scans set at = at - interval '5 seconds' where session_id = $1", [
        session,
      ]);
      expect((await w.scan(store, session, one)).scan.ok).toBe(true);
      await w.accept(person);
      await w.mustAct(courier, one, "deliver", { collected: 60_200 });
      await countCash(w, person, courier);
      await w.must(w.cookies.supervisor, "POST", `/api/couriers/${person.id}/day/reopen`, {
        note: "وصل الطرد الثاني",
      });
      await arrive(two);
      const extra = when === "وحده" ? [] : [await w.stored()];
      const numbers = when === "بعد طلب آخر" ? [...extra, two] : [two, ...extra];
      await w.goOut(person, ...numbers);
      await w.accept(person);
      for (const number of numbers) {
        await w.mustAct(courier, number, "deliver", {
          collected: number === two ? 10_000 : 50_000,
        });
      }
      await w.mustAct(w.cookies.manager, one, "cancel_delivery", { note: "لم يستلم الأول" });
      await w.mustAct(w.cookies.manager, two, "correct_delivery", { note: "لم يستلم الثاني" });
      const sums = await balances(w);
      expect(sums.courier_commission ?? 0).toBe(extra.length * 700);
      expect(sums.commission_expense).toBe(700 + extra.length * 700);
      expect(sums.cash_box).toBe(59_500);
      expect(sums.customer_deposit).toBe(60_200);
    },
  );

  test("سلّمهما مندوبان: تصحيح أحدهما لا ينقل عمولته للآخر", async () => {
    const [one = "", two = ""] = await arrived([60_000, 10_000]);
    await w.goOut(w.people.courier, one);
    await w.accept(w.people.courier);
    await deliver(one, 60_000);
    await w.goOut(w.people.courier2, two);
    await w.accept(w.people.courier2);
    await w.mustAct(w.cookies.courier2, two, "deliver", { collected: 10_000 });
    expect(await balances(w)).toMatchObject({ courier_commission: 1400 });
    await w.mustAct(w.cookies.manager, one, "correct_delivery", { note: "لم يستلم الطرد" });
    expect(await dues(one, two)).toEqual([{ kind: "delivery", amount: 10_000, commission: 700 }]);
    expect(await balances(w)).toMatchObject({ courier_commission: 700, commission_expense: 700 });
  });

  test("يوم آخر للمندوب نفسه زيارة أخرى ولو صار أجره صفراً", async () => {
    const [one = "", two = ""] = await out([60_000, 10_000]);
    await deliver(one, 60_000);
    await w.owner.query("update merchant_dues set at = at - interval '1 day'");
    await w.must(w.cookies.admin, "PUT", "/api/work-rules", {
      branchId: null,
      daysOff: null,
      rules: { courierCommission: 0 },
    });
    expect((await deliver(two, 10_000)).statusCode).toBe(200);
    await w.mustAct(w.cookies.manager, one, "correct_delivery", { note: "لم يستلم الطرد" });
    expect(await balances(w)).toEqual({ courier_cash: 10_000, merchant_due: 10_000 });
  });

  test("تصحيح طردين معاً يترك العمولة مرة واحدة على الطرد المدفوع مسبقاً", async () => {
    const [one = "", two = "", three = ""] = await out([60_000, 10_000, 0]);
    await deliver(one, 60_000);
    await deliver(two, 10_000);
    await w.proveDoor(three);
    await w.mustAct(courier, three, "deliver", { collected: 0 });
    await Promise.all(
      [one, two].map((number) =>
        w.mustAct(w.cookies.manager, number, "correct_delivery", { note: "لم يستلم الطرد" }),
      ),
    );
    expect(await dues(one, two, three)).toEqual([{ kind: "delivery", amount: 0, commission: 700 }]);
    expect(await balances(w)).toEqual({ courier_commission: 700, commission_expense: 700 });
    await w.mustAct(w.cookies.manager, three, "correct_delivery", { note: "لم يستلم شيئاً" });
    expect(await balances(w)).toEqual({});
  });

  test("عمولة لم تُدفع عند العد تبقى حتى إلغاء آخر طرد", async () => {
    await w.must(w.cookies.manager, "PUT", `/api/couriers/${w.people.courier.id}/pay`, {
      commission: null,
      takesAtClosing: false,
      cashLimit: null,
    });
    const [one = "", two = ""] = await out([60_000, 10_000]);
    await deliver(one, 60_000);
    await deliver(two, 10_000);
    await countCash(w, w.people.courier, courier);
    const cancel = (number: string) =>
      w.mustAct(w.cookies.manager, number, "cancel_delivery", { note: "لم يستلم الطرد" });
    await cancel(one);
    expect(await balances(w)).toMatchObject({ courier_commission: 700, commission_expense: 700 });
    await cancel(two);
    expect(await balances(w)).toEqual({ cash_box: 70_000, customer_deposit: 70_000 });
  });

  test("رفض طرداً ودفع أجرته وأخذ الآخر: الأجرة دُفعت، فلا تُطلب من التاجر", async () => {
    const [one = "", two = ""] = await out([60_000, 10_000]);
    await w.owner.query("update shipments set went_out_at = went_out_at - interval '1 hour'");
    const now = new Date().toISOString();
    const result = { requestId: randomUUID(), number: one, result: "fail_attempt", at: now };
    const answers = await w.must<CourierResultAnswer[]>(
      ...[courier, "POST" as const, "/api/courier-app/results"],
      {
        sentAt: now,
        results: [{ ...result, knownAt: now, reason: "refused", feePaid: FEE }],
      },
    );
    expect(answers).toMatchObject([{ outcome: "saved" }]);
    expect((await deliver(two, 10_000)).statusCode).toBe(200);
    expect(await fees(one, two)).toEqual([FEE, 0]);
    await giveBack(one);
    expect((await dues(one, two)).reduce((sum, { amount }) => sum + amount, 0)).toBe(10_000);
    expect(await balances(w)).toMatchObject({ courier_cash: 15_000, merchant_due: 10_000 });
  });
});

describe("زبون واحد", () => {
  test("تغيير هاتفه وعنوانه في طرد يغيره في البقية، والمبلغ لطرده وحده", async () => {
    const [one = "", two = "", three = ""] = await order([10_000, 60_000, 5000]);
    await w.mustAct(w.cookies.admin, three, "cancel", { note: "بطلب التاجر" });
    await w.must(w.cookies.najafStore, "PATCH", `/api/shipments/${one}`, {
      ...{ recipientPhone: "07709998877", address: "مقابل المدرسة", codAmount: 12_000 },
    });
    const { rows } = await w.owner.query(
      `select number, recipient_phone as phone, address, cod_amount::int as cod from shipments
       where number = any($1) order by parcel_no`,
      [[one, two, three]],
    );
    expect(rows).toEqual([
      { number: one, phone: "07709998877", address: "مقابل المدرسة", cod: 12_000 },
      { number: two, phone: "07709998877", address: "مقابل المدرسة", cod: 60_000 },
      // انتهى قبل التغيير
      { number: three, phone: "07705550121", address: "قرب الجامع", cod: 5000 },
    ]);
    expect((await w.get(two)).events.at(-1)).toMatchObject({
      ...{ type: "edit", note: "تغيّر مع الطرد 1 من طلبه" },
    });
  });

  test("المنطقة تُغيّر من الطرد الذي عليه الأجرة، وتتغير معه البقية", async () => {
    const [one = "", two = ""] = await order([10_000, 60_000]);
    const move = (number: string) =>
      w.call(w.cookies.najafStore, "PATCH", `/api/shipments/${number}`, {
        areaId: w.areas.zubair,
        areaChange: { reason: "أخطأ في منطقته", ourMistake: false, merchantAgreed: false },
      });
    const refused = await move(one);
    expect(refused.statusCode).toBe(422);
    expect(refused.json().fields.areaId).toContain(two);
    expect((await move(two)).statusCode).toBe(200);
    expect(await w.get(one)).toMatchObject({ areaName: "الزبير", fee: 0 });
    expect(await fees(two)).toEqual([FEE]);
  });

  test("بلا منطقة: من يحددها في طرد يحددها للطلب كله بأجرة واحدة", async () => {
    const [one = "", two = ""] = await order([10_000, 60_000], { areaId: null });
    expect(await fees(one, two)).toEqual([null, null]);
    await w.must(w.cookies.najafStore, "PATCH", `/api/shipments/${one}`, {
      areaId: w.areas.ashar,
    });
    expect(await fees(one, two)).toEqual([FEE, 0]);
    expect((await w.get(two)).areaName).toBe("العشار");
  });

  /** طردا طلب واحد في اللحظة نفسها، مرات. جواب واحد بـ«أعد المحاولة» يعني أن كلاً منهما انتظر الآخر */
  const race = async (
    pair: () => Promise<[string, string]>,
    change: (number: string, address: string) => Promise<{ statusCode: number; body: string }>,
  ) => {
    const refused: string[] = [];
    for (let round = 0; round < 12; round++) {
      const [one, two] = await pair();
      const both = await Promise.all([change(one, "قرب السوق"), change(two, "قرب الجسر")]);
      refused.push(...both.filter(({ statusCode }) => statusCode >= 300).map(({ body }) => body));
      expect(refused).toEqual([]);
      // آخرهما يغلب في الطردين، فلا يبقى زبون واحد بعنوانين
      const [a, b] = [await w.get(one), await w.get(two)];
      expect(a.address).toBe(b.address);
      expect(a.events.filter(({ type }) => type === "edit" || type === "change")).toHaveLength(2);
    }
  };

  test("موظفان يعدّلان طردين من طلب واحد معاً: يُحفظ الاثنان ولا يُطلب من أحد أن يعيد", () =>
    race(
      async () => (await order([10_000, 60_000])) as [string, string],
      (number, address) =>
        w.call(w.cookies.najafStore, "PATCH", `/api/shipments/${number}`, { address }),
    ));

  /** تسليم طرد، وتغيير عنوان الذي عليه الأجرة، في اللحظة نفسها */
  const raceDelivery = async (
    pair: () => Promise<string[]>,
    give: (number: string) => Promise<{ statusCode: number; body: string }>,
  ) => {
    for (let round = 0; round < 12; round++) {
      const [one = "", two = ""] = await pair();
      const both = await Promise.all([
        give(one),
        w.call(w.cookies.admin, "POST", `/api/shipments/${two}/changes`, {
          ...{ requestId: randomUUID(), asker: "customer", kind: "address", value: "قرب الجسر" },
          reason: null,
        }),
      ]);
      expect(both.filter((one) => one.statusCode >= 300).map((one) => one.body)).toEqual([]);
      expect(await w.get(one)).toMatchObject({ status: "delivered", fee: FEE });
      expect(await w.get(two)).toMatchObject({ address: "قرب الجسر", fee: 0 });
    }
  };

  test("يُسلَّم طرد ويغيّر الموظف عنوان الذي عليه الأجرة في اللحظة نفسها: ينجح الاثنان", () =>
    raceDelivery(
      () => out([10_000, 60_000]),
      (number) => deliver(number, 10_000),
    ));

  test("ومن تطبيق المندوب", () =>
    raceDelivery(
      () => out([10_000, 60_000]),
      (number) => {
        const now = new Date().toISOString();
        const result = { requestId: randomUUID(), number, result: "deliver", collected: 10_000 };
        return w.call(courier, "POST", "/api/courier-app/results", {
          ...{ sentAt: now, results: [{ ...result, at: now, knownAt: now }] },
        });
      },
    ));

  test("ومن خبر شركة التوصيل", async () => {
    const id = await startCarrier(w, "manual");
    await raceDelivery(
      async () => {
        const numbers = await arrived([10_000, 60_000]);
        await giveTo(w, id, ...numbers);
        return numbers;
      },
      (number) =>
        w.call(w.cookies.manager, "POST", `/api/carriers/${id}/results`, {
          ...{ requestId: randomUUID(), number, meaning: "delivered", reason: null },
          ...{ postponedTo: null, amount: null, note: null },
        }),
    );
  });

  test("ومثلهما تغييران بعد الاستلام، وتغيير مع إضافة طرد", async () => {
    await race(
      async () => (await arrived([10_000, 60_000])) as [string, string],
      (number, address) =>
        w.call(w.cookies.admin, "POST", `/api/shipments/${number}/changes`, {
          ...{ requestId: randomUUID(), asker: "customer", kind: "address", value: address },
          reason: null,
        }),
    );
    for (let round = 0; round < 12; round++) {
      const [, two = ""] = await order([10_000, 60_000]);
      const both = await Promise.all([
        w.call(w.cookies.najafStore, "PATCH", `/api/shipments/${two}`, { address: "قرب السوق" }),
        w.call(w.cookies.najafStore, "POST", `/api/shipments/${two}/parcels`, {
          ...{ requestId: randomUUID(), codAmount: 5000, declaredValue: null, pieces: 1 },
          ...{ description: null },
        }),
      ]);
      expect(both.map(({ statusCode }) => statusCode)).toEqual([200, 201]);
      const addresses = [await w.get(two), ...(await w.get(two)).siblings];
      const { rows } = await w.owner.query(
        "select distinct address from shipments where number = any($1)",
        [addresses.map(({ number }) => number)],
      );
      expect(rows).toEqual([{ address: "قرب السوق" }]);
    }
  });
});
