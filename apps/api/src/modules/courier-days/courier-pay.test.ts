/** أجر المندوب: مستوياته ومكانه، واستلامه من التجار، وراتبه. وما استُحق لا يتغير بتغيير رقم بعده */
import { randomUUID } from "node:crypto";
import {
  type CashClosing,
  type CourierPay,
  isoDayOf,
  notesOf,
  type OwnDays,
  type Shipment,
  type WorkRulesView,
} from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { balances, resetMoney } from "../../../test/money.ts";
import type { Person } from "../../../test/world.ts";
import { checkLedger } from "../ledger-checks/nightly.ts";

let w: BranchWork;
let courier: Person;
let shop: number;
beforeAll(async () => {
  w = await createBranchWork();
  courier = w.people.courier;
  await w.must(w.cookies.admin, "PUT", "/api/areas/zones", {
    ...{ ids: [w.areas.zubair], isCenter: false },
  });
  await w.must(w.cookies.admin, "POST", "/api/prices", {
    ...{ priceListId: null, originBranchId: null, governorate: "basra", isCenter: false },
    ...{ fee: 7000, effectiveFrom: null },
  });
  shop = (
    await w.must<{ id: number }>(w.cookies.admin, "POST", "/api/merchants", {
      ...{ name: "متجر الميناء", phone: "07805555555", branchId: w.basra.id },
      ...{ address: null, goodsType: null, allowOpen: false },
    })
  ).id;
});
beforeEach(async () => {
  await resetMoney(w);
  await w.owner.query("delete from handover_items; delete from pickups; delete from handovers");
});
afterAll(() => w.close());

const url = () => `/api/couriers/${courier.id}/pay`;
const pay = (over: object, cookie = w.cookies.manager) =>
  w.call(cookie, "PUT", url(), {
    commission: null,
    takesAtClosing: true,
    cashLimit: null,
    ...over,
  });
const mustPay = async (over: object) => expect((await pay(over)).statusCode).toBe(200);
const rules = (branchId: number | null, over: object, cookie = w.cookies.admin) =>
  w.call(cookie, "PUT", "/api/work-rules", { branchId, rules: {}, daysOff: null, ...over });
const mustRule = async (branchId: number | null, over: object) =>
  expect((await rules(branchId, over)).statusCode).toBe(200);
const outskirts = (fee: number, governorate: string | null = null) => ({
  ...{ governorate, isCenter: false, fee },
});

async function deliver(areaId = w.areas.ashar): Promise<string> {
  const number = await w.stored({ areaId });
  await w.goOut(courier, number);
  await w.proveDoor(number);
  await w.mustAct(w.cookies.courier, number, "deliver");
  return number;
}
/** ما زاد على عمولته المستحقة بهذا العمل */
async function earns(work: () => Promise<unknown>): Promise<number> {
  const owed = async () => (await balances(w)).courier_commission ?? 0;
  const before = await owed();
  await work();
  return (await owed()) - before;
}
const inCenter = () => earns(() => deliver());
const inOutskirts = () => earns(() => deliver(w.areas.zubair));

/** يعدّ هذه الشحنات عند التاجر، ولم يؤكد التاجر بعد */
async function counting(count: number): Promise<number> {
  const { id } = await w.must<{ id: number }>(w.cookies.courier, "POST", "/api/handovers", {
    ...{ merchantId: shop, storeId: null },
  });
  for (let i = 0; i < count; i++) {
    const { number: code } = await w.must<Shipment>(w.cookies.store, "POST", "/api/shipments", {
      ...{ requestId: randomUUID(), merchantId: shop, storeId: null, reference: null },
      ...{ recipientName: "أم حسين", recipientPhone: "07701234567", recipientPhone2: null },
      ...{ governorate: "basra", areaId: w.areas.ashar, address: "قرب الجسر" },
      ...{ codAmount: 50_000, declaredValue: null, pieces: 1, description: null, notes: null },
      allowOpen: false,
    });
    await w.must(w.cookies.courier, "POST", `/api/handovers/${id}/items`, { code });
  }
  await w.must(w.cookies.courier, "POST", `/api/handovers/${id}/send`);
  return id;
}
const confirm = (id: number, cookie = w.cookies.courier) =>
  w.call(cookie, "POST", `/api/handovers/${id}/without-app`, { receiverName: "أبو ليث" });
const pickUp = async (count: number) =>
  expect((await confirm(await counting(count))).statusCode).toBe(200);

describe("عن كل تسليم", () => {
  test("رقمه هو يغلب فرعه ولو كان فرعه أدق، والفرع يغلب الشركة", async () => {
    await mustRule(null, { rules: { courierCommission: 1500 }, courierRates: [outskirts(3000)] });
    expect([await inCenter(), await inOutskirts()]).toEqual([1500, 3000]);
    // فرع حدد الأطراف وحدها يأخذ المركز من الشركة
    await mustRule(w.basra.id, { courierRates: [outskirts(3500, "basra")] });
    expect([await inCenter(), await inOutskirts()]).toEqual([1500, 3500]);
    // وفرع حدد رقماً عاماً لا يأخذ أطراف الشركة
    await mustRule(w.basra.id, { rules: { courierCommission: 1750 }, courierRates: [] });
    expect([await inCenter(), await inOutskirts()]).toEqual([1750, 1750]);
    await mustPay({ commission: 2500 });
    expect([await inCenter(), await inOutskirts()]).toEqual([2500, 2500]);
    await mustPay({ commission: null, rates: [outskirts(4000)] });
    expect([await inCenter(), await inOutskirts()]).toEqual([1750, 4000]);
  });

  test("في المستوى نفسه: المحافظة وموقعها، ثم المحافظة كلها، ثم الموقع في كل مكان", async () => {
    const whole = { governorate: "basra", isCenter: null, fee: 2200 };
    await mustPay({ rates: [outskirts(3000), whole, outskirts(3300, "basra")] });
    expect([await inCenter(), await inOutskirts()]).toEqual([2200, 3300]);
    await mustPay({ rates: [outskirts(3000), whole] });
    expect(await inOutskirts()).toBe(2200);
    await mustPay({ rates: [outskirts(3000), { ...whole, governorate: "erbil" }] });
    expect([await inCenter(), await inOutskirts()]).toEqual([2000, 3000]);
  });

  test("تغيير الرقم أو موقع المنطقة لا يغيّر ما سُلّم قبله، وإلغاؤه يعيد ما كُتب له بالضبط", async () => {
    await mustPay({ rates: [outskirts(3000)] });
    const number = await deliver(w.areas.zubair);
    await mustPay({ rates: [outskirts(9000)] });
    await mustRule(null, { rules: { courierCommission: 9000 } });
    expect((await balances(w)).courier_commission).toBe(3000);
    await w.mustAct(w.cookies.manager, number, "correct_delivery", { note: "شحنة أخرى" });
    expect(await balances(w)).toEqual({});
  });

  test("لا يُقبل سطران لمكان واحد، ولا سطر بلا مكان، ولا كسر ولا سالب", async () => {
    const wrong = [
      [outskirts(3000), outskirts(4000)],
      [{ governorate: null, isCenter: null, fee: 3000 }],
      [outskirts(2500.5)],
      [outskirts(-1)],
    ];
    for (const rates of wrong) {
      expect((await pay({ rates })).statusCode).toBe(422);
      expect((await rules(w.basra.id, { courierRates: rates })).statusCode).toBe(422);
    }
    expect((await pay({ salary: 0 })).statusCode).toBe(422);
  });

  test("أجر الشخص لمدير فرعه وحده، وأرقام الفرع للإدارة", async () => {
    const { supervisor, mosulManager, courier: himself, manager } = w.cookies;
    expect((await pay({ salary: 500_000 }, supervisor)).statusCode).toBe(403);
    expect((await pay({ salary: 500_000 }, himself)).statusCode).toBe(403);
    expect((await pay({ salary: 500_000 }, mosulManager)).statusCode).toBe(404);
    expect((await w.call(supervisor, "GET", url())).statusCode).toBe(403);
    expect((await rules(w.basra.id, { courierRates: [] }, manager)).statusCode).toBe(403);
  });
});

describe("راتب وعمولة", () => {
  test("تُحفظ كلها ويُكتب التغيير في السجل، وما لم يُرسل يبقى كما هو", async () => {
    await mustRule(null, { rules: { pickupPay: 250 }, courierRates: [outskirts(3000)] });
    await mustPay({ salary: 600_000, pickupPay: 500, rates: [outskirts(3500)] });
    await mustPay({ commission: 1000 });
    expect(await w.must<CourierPay>(w.cookies.manager, "GET", url())).toMatchObject({
      ...{ commission: 1000, salary: 600_000, pickupPay: 500, rates: [outskirts(3500)] },
      ...{ branchCommission: 2000, branchPickupPay: 250, branchRates: [outskirts(3000)] },
    });
    const { rows } = await w.owner.query(
      "select before, after from audit_log where action = 'courier.pay' order by id desc limit 1",
    );
    expect(rows[0]).toMatchObject({
      before: { commission: null, salary: 600_000, courierRates: "أطراف المحافظة: 3,500" },
      after: { commission: 1000, salary: 600_000 },
    });
    const view = await w.must<WorkRulesView>(
      w.cookies.manager,
      "GET",
      `/api/work-rules?branchId=${w.basra.id}`,
    );
    expect(view).toMatchObject({ companyRates: [outskirts(3000)], own: { courierRates: [] } });
  });

  test("الراتب لا يخرج من نقد إقفاله: من له الاثنان يأخذ عمولته وحدها، ومن له راتب لا يأخذ شيئاً", async () => {
    const count = async (cash: number) => {
      expect((await w.closeDay(courier)).statusCode).toBe(200);
      return w.must<CashClosing>(
        w.cookies.witness,
        "POST",
        `/api/couriers/${courier.id}/cash-counts`,
        { notes: notesOf(cash) },
      );
    };
    await mustPay({ salary: 600_000, commission: 1000 });
    await deliver();
    expect(await count(49_000)).toMatchObject({
      ...{ owed: 50_000, commission: 1000, expected: 49_000, difference: 0, hasSalary: true },
    });
    await w.owner.query("delete from courier_days");
    await mustPay({ salary: 600_000, commission: 0 });
    await deliver();
    expect(await count(50_000)).toMatchObject({ commission: 0, expected: 50_000, hasSalary: true });
    expect(await balances(w)).not.toHaveProperty("courier_commission");
  });
});

describe("عن كل استلام من تاجر", () => {
  test("يُكتب حين يؤكد التاجر العدد، منفصلاً عن التسليم، ولا يتغير بعده", async () => {
    await mustRule(null, { rules: { pickupPay: 250 } });
    const id = await counting(3);
    expect(await balances(w)).toEqual({});
    expect((await confirm(id)).statusCode).toBe(200);
    expect(await balances(w)).toEqual({ courier_commission: 750, commission_expense: 750 });
    // أعاد الضغط
    expect((await confirm(id)).statusCode).toBe(409);
    await mustRule(null, { rules: { pickupPay: 1000 } });
    expect((await balances(w)).courier_commission).toBe(750);
    await mustPay({ pickupPay: 0 });
    await pickUp(1);
    expect((await balances(w)).courier_commission).toBe(750);
    await expect(
      w.owner.query("update handovers set courier_pay = 0 where id = $1", [id]),
    ).rejects.toThrow(/already earned/);
  });

  test("أكده اثنان معاً: أجر واحد", async () => {
    await mustPay({ pickupPay: 500 });
    const id = await counting(2);
    const answers = await Promise.all([confirm(id), confirm(id, w.cookies.supervisor)]);
    expect(answers.map(({ statusCode }) => statusCode).sort()).toEqual([200, 409]);
    expect((await balances(w)).courier_commission).toBe(1000);
  });

  test("عدّ أُلغي لا أجر له", async () => {
    await mustPay({ pickupPay: 500 });
    const id = await counting(1);
    await w.must(w.cookies.courier, "POST", `/api/handovers/${id}/call-off`, { note: "مغلق" });
    expect(await balances(w)).toEqual({});
  });

  test("يراه في حسابه ليوم لم يسلّم فيه شيئاً، ويأخذه من نقده مع عمولته", async () => {
    await mustPay({ pickupPay: 500 });
    await pickUp(2);
    const today = { day: isoDayOf(new Date()), delivered: 0, commission: 0, pickupPay: 1000 };
    const days = await w.must<OwnDays>(w.cookies.courier, "GET", "/api/courier-app/days");
    expect(days.items).toEqual([{ ...today, closings: [] }]);
    // دخلت المخزن
    await w.owner.query(
      `update shipments set status = 'at_warehouse', holder_type = 'branch', holder_user_id = null
       where status = 'picked_up'`,
    );
    await deliver();
    expect((await w.closeDay(courier)).statusCode).toBe(200);
    const closing = await w.must<CashClosing>(
      w.cookies.witness,
      "POST",
      `/api/couriers/${courier.id}/cash-counts`,
      { notes: notesOf(47_000) },
    );
    expect(closing).toMatchObject({ commission: 3000, difference: 0, hasSalary: false });
  });

  test("تسليم أُلغي بعد أن أخذ عمولته لا يُخصم من أجر استلام بعده", async () => {
    await mustPay({ pickupPay: 500 });
    const number = await deliver();
    expect((await w.closeDay(courier)).statusCode).toBe(200);
    await w.must(w.cookies.witness, "POST", `/api/couriers/${courier.id}/cash-counts`, {
      notes: notesOf(48_000),
    });
    await pickUp(4);
    await w.mustAct(w.cookies.manager, number, "cancel_delivery", { note: "الزبون لم يستلم" });
    expect((await balances(w)).courier_commission).toBe(2000);
    const found = await w.db.asSystem((tx) => checkLedger(tx, isoDayOf(new Date())));
    expect(found.filter(({ failures }) => failures > 0)).toEqual([]);
  });
});
