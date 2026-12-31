/** مندوب تحت مندوب رئيسي: الشحنة عند من يحملها، ونقدها وعمولتها على الرئيسي */
import { randomUUID } from "node:crypto";
import {
  type CashClosing,
  type CourierAppDay,
  type CourierTeam,
  type DeskRow,
  type Dispatch,
  isoDayOf,
  notesOf,
  type OwnDays,
  type Shipment,
} from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { balances, countCash, resetMoney } from "../../../test/money.ts";
import type { Person } from "../../../test/world.ts";
import { checkLedger } from "../ledger-checks/nightly.ts";

let w: BranchWork;
let main: Person;
let helper: Person;
let third: Person;
let thirdCookie: string;
beforeAll(async () => {
  w = await createBranchWork();
  main = w.people.courier;
  helper = w.people.courier2;
  third = await w.addPerson("courier", "branch", { branchId: w.basra.id });
  thirdCookie = await w.signIn(third);
});
beforeEach(async () => {
  await resetMoney(w);
  await w.owner.query("delete from handover_items; delete from pickups; delete from handovers");
});
afterAll(() => w.close());

const nameOf = ({ phone }: Person) => `courier ${phone}`;
const link = (person: Person, over: Person | null, cookie = w.cookies.supervisor) =>
  w.call(cookie, "PUT", `/api/couriers/${person.id}/main`, { mainCourierId: over?.id ?? null });
const mustLink = async (person: Person, over: Person | null) =>
  expect((await link(person, over)).statusCode).toBe(200);
const give = (to: Person, numbers: string[], cookie = w.cookies.courier) =>
  w.call(cookie, "POST", "/api/courier-app/team/give", { courierId: to.id, numbers });
const team = (cookie = w.cookies.courier) =>
  w.must<CourierTeam>(cookie, "GET", "/api/courier-app/team");
const ownDay = (cookie: string) => w.must<CourierAppDay>(cookie, "GET", "/api/courier-app/day");
const deliver = (cookie: string, number: string) =>
  w.mustAct(cookie, number, "deliver", { collected: 50_000 });
const count = (person: Person, total: number) =>
  w.call(w.cookies.witness, "POST", `/api/couriers/${person.id}/cash-counts`, {
    notes: notesOf(total),
  });
const desk = async (person: Person) =>
  (await w.must<DeskRow[]>(w.cookies.witness, "GET", `/api/cash-desk?branchId=${w.basra.id}`)).find(
    ({ courierId }) => courierId === person.id,
  );
const cashOn = async (person: Person) => {
  const { rows } = await w.owner.query<{ balance: string }>(
    "select balance from accounts where kind = 'courier_cash' and user_id = $1",
    [person.id],
  );
  return Number(rows[0]?.balance ?? 0);
};
const holders = async (...numbers: string[]) =>
  Promise.all(numbers.map(async (number) => (await w.get(number)).holderName));
const stored = (count: number) => Promise.all(Array.from({ length: count }, () => w.stored()));
const assertLedgerIsRight = async () =>
  expect(
    (await w.db.asSystem((tx) => checkLedger(tx, isoDayOf(new Date())))).filter(
      ({ failures }) => failures > 0,
    ),
  ).toEqual([]);

/** خرجت الشحنات مع الرئيسي، ووافق عليها، وأعطى الثاني ما بعد الأولى */
async function shared(numbers: string[]) {
  await mustLink(helper, main);
  await w.goOut(main, ...numbers);
  await w.accept(main);
  const res = await give(helper, numbers.slice(1));
  expect(res.json()).toEqual({ moved: numbers.length - 1 });
  await w.accept(helper);
}

describe("الربط", () => {
  test("مشرف الفرع وحده، ومرة واحدة، ويُكتب في السجل", async () => {
    expect((await link(helper, main, w.cookies.store)).statusCode).toBe(403);
    expect((await link(helper, main, w.cookies.courier)).statusCode).toBe(403);
    expect((await link(helper, main, w.cookies.mosulManager)).statusCode).toBe(404);
    await mustLink(helper, main);
    await mustLink(helper, main);
    expect((await w.rowOf(helper)).main).toEqual({ id: main.id, name: nameOf(main) });
    expect((await w.rowOf(main)).main).toBeNull();
    const { rows } = await w.owner.query(
      "select before, after from audit_log where action = 'courier.main_changed' and entity_id = $1",
      [helper.id],
    );
    expect(rows).toEqual([{ before: { mainCourier: null }, after: { mainCourier: nameOf(main) } }]);
  });

  test("مستوى واحد، وفي الفرع نفسه، ولا أحد تحت نفسه", async () => {
    const refused = async (person: Person, over: Person) => {
      const res = await link(person, over);
      expect(res.statusCode).toBe(422);
      return res.json().fields.mainCourierId as string;
    };
    expect(await refused(main, main)).toBe("اختر مندوباً غيره");
    expect(await refused(main, w.people.najafDriver)).toContain("يعمل في هذا الفرع");
    await mustLink(helper, main);
    expect(await refused(third, helper)).toContain("نفسه يعمل تحت");
    expect(await refused(main, third)).toContain("يعمل تحته");
  });

  test("كل منهما تحت الآخر في اللحظة نفسها: يُقبل واحد", async () => {
    const answers = await Promise.all([link(helper, main), link(main, helper)]);
    expect(answers.map(({ statusCode }) => statusCode).sort()).toEqual([200, 422]);
  });

  test("لا يُنقل إلى عمل آخر وهو تحت أحد، ولا من تحته أحد", async () => {
    await mustLink(helper, main);
    const move = (person: Person) =>
      w.call(w.cookies.admin, "PATCH", `/api/users/${person.id}`, {
        placement: { role: "courier", scope: "branch", regionId: null, branchId: w.mosul.id },
      });
    expect((await move(helper)).json().code).toBe("under_courier");
    expect((await move(main)).json().code).toBe("has_team");
  });
});

describe("الشحنة بعهدة من يحملها، والنقد على الرئيسي", () => {
  test("ما سلّمه الثاني على الرئيسي بعمولة الرئيسي، ويُعدّ معاً", async () => {
    await w.must(w.cookies.manager, "PUT", `/api/couriers/${main.id}/pay`, {
      ...{ commission: 3000, takesAtClosing: true, cashLimit: null },
    });
    await w.must(w.cookies.manager, "PUT", `/api/couriers/${helper.id}/pay`, {
      ...{ commission: 1000, takesAtClosing: true, cashLimit: null },
    });
    const numbers = await stored(2);
    const [mine = "", his = ""] = numbers;
    await shared(numbers);
    expect(await holders(mine, his)).toEqual([nameOf(main), nameOf(helper)]);
    await deliver(w.cookies.courier, mine);
    await deliver(w.cookies.courier2, his);

    expect([await cashOn(main), await cashOn(helper)]).toEqual([100_000, 0]);
    expect((await balances(w)).courier_commission).toBe(6000);
    // كل منهما يرى ما سلّمه وما في جيبه، والعمولة عند من ستُدفع له
    const [mains, helpers] = [await ownDay(w.cookies.courier), await ownDay(w.cookies.courier2)];
    expect([mains.delivered, mains.cash, mains.commission]).toEqual([1, 100_000, 6000]);
    expect([helpers.delivered, helpers.cash, helpers.commission]).toEqual([1, 50_000, 0]);
    expect((await team()).members).toEqual([
      expect.objectContaining({ courierId: helper.id, held: 0, delivered: 1, cash: 50_000 }),
    ]);
    expect((await team(w.cookies.courier2)).main?.courierName).toBe(nameOf(main));

    // الثاني لا نقد عليه، والرئيسي ينتظره
    expect((await count(helper, 50_000)).json().code).toBe("day_open");
    expect((await w.closeDay(main)).statusCode).toBe(200);
    expect(await desk(main)).toMatchObject({ state: "out", waitsFor: { courierId: helper.id } });
    expect((await count(main, 94_000)).json().code).toBe("team_out");
    expect((await w.closeDay(helper)).statusCode).toBe(200);
    expect(await desk(helper)).toBeUndefined();
    const alone = await count(helper, 50_000);
    expect(alone.json()).toMatchObject({ code: "no_cash" });
    expect(alone.json().message).toContain(nameOf(main));
    expect(await desk(main)).toMatchObject({ state: "waiting", waitsFor: null });
    const closing = (await count(main, 94_000)).json<CashClosing>();
    expect(closing.closedAt).not.toBeNull();
    expect((await balances(w)).courier_cash).toBeUndefined();
    expect((await ownDay(w.cookies.courier2)).cash).toBe(0);
    await assertLedgerIsRight();

    const days = async (cookie: string) =>
      (await w.must<OwnDays>(cookie, "GET", "/api/courier-app/days")).items[0];
    expect(await days(w.cookies.courier)).toMatchObject({ delivered: 2, commission: 6000 });
    expect(await days(w.cookies.courier2)).toMatchObject({
      ...{ delivered: 1, commission: 0, closings: [] },
    });
  });

  test("تصحيح تسليم الثاني يُعكس من حساب الرئيسي", async () => {
    const [, his = ""] = await stored(2).then(async (numbers) => {
      await shared(numbers);
      return numbers;
    });
    await deliver(w.cookies.courier2, his);
    expect(await cashOn(main)).toBe(50_000);
    await w.mustAct(w.cookies.manager, his, "correct_delivery", { note: "سلّمها لغير صاحبها" });
    expect(await cashOn(main)).toBe(0);
    expect((await ownDay(w.cookies.courier2)).cash).toBe(0);
    await assertLedgerIsRight();
  });

  test("أجرة دفعها من رفضها على الرئيسي، ويصححها من قبضها", async () => {
    const numbers = await stored(2);
    const [, his = ""] = numbers;
    await shared(numbers);
    await w.mustAct(w.cookies.courier2, his, "fail_attempt", { reason: "refused", feePaid: true });
    expect(await cashOn(main)).toBe(5000);
    await deliver(w.cookies.courier2, his);
    expect(await cashOn(main)).toBe(50_000);
    await assertLedgerIsRight();
  });

  test("فُصل عنه: ما قبضه قبلها يبقى على الرئيسي، وما بعدها عليه هو", async () => {
    const numbers = await stored(3);
    const [, before = "", after = ""] = numbers;
    await shared(numbers);
    await deliver(w.cookies.courier2, before);
    await mustLink(helper, null);
    await deliver(w.cookies.courier2, after);
    expect([await cashOn(main), await cashOn(helper)]).toEqual([50_000, 50_000]);
    // في جيبه المئة كلها، وعليه هو نصفها
    const day = await ownDay(w.cookies.courier2);
    expect([day.cash, day.cashForMain, day.commission]).toEqual([100_000, 50_000, 2000]);
    await assertLedgerIsRight();
  });

  test("ما استلمه الثاني من التاجر أجره للرئيسي، ولا ينتقل إذا تغير", async () => {
    await mustLink(helper, main);
    await w.must(w.cookies.admin, "PUT", "/api/work-rules", {
      ...{ branchId: w.basra.id, rules: { pickupPay: 500 }, daysOff: null },
    });
    const { id: merchantId } = await w.must<{ id: number }>(
      ...([w.cookies.admin, "POST", "/api/merchants"] as const),
      {
        ...{ name: "متجر الميناء", phone: "07805555555", branchId: w.basra.id },
        ...{ address: null, goodsType: null, allowOpen: false },
      },
    );
    const { number: code } = await w.must<Shipment>(w.cookies.store, "POST", "/api/shipments", {
      ...{ requestId: randomUUID(), merchantId, storeId: null, reference: null },
      ...{ recipientName: "أم حسين", recipientPhone: "07701234567", recipientPhone2: null },
      ...{ governorate: "basra", areaId: w.areas.ashar, address: "قرب الجسر" },
      ...{ codAmount: 50_000, declaredValue: null, pieces: 1, description: null, notes: null },
      allowOpen: false,
    });
    const his = w.cookies.courier2;
    const { id } = await w.must<{ id: number }>(his, "POST", "/api/handovers", {
      ...{ merchantId, storeId: null },
    });
    await w.must(his, "POST", `/api/handovers/${id}/items`, { code });
    await w.must(his, "POST", `/api/handovers/${id}/send`);
    await w.must(his, "POST", `/api/handovers/${id}/without-app`, { receiverName: "أبو ليث" });
    await mustLink(helper, null);
    const days = async (cookie: string) =>
      (await w.must<OwnDays>(cookie, "GET", "/api/courier-app/days")).items;
    expect(await days(w.cookies.courier)).toEqual([expect.objectContaining({ pickupPay: 500 })]);
    expect(await days(w.cookies.courier2)).toEqual([]);
    await expect(
      w.owner.query("update handovers set pay_courier_id = $1 where id = $2", [...[helper.id, id]]),
    ).rejects.toThrow("already earned");
  });

  test("انقطع الثاني وسُجل انقطاعه، فلا يوقف عدّ الرئيسي", async () => {
    const numbers = await stored(2);
    const [mine = ""] = numbers;
    await shared(numbers);
    await deliver(w.cookies.courier, mine);
    expect((await w.closeDay(main)).statusCode).toBe(200);
    expect((await count(main, 48_000)).json().code).toBe("team_out");
    await w.must(w.cookies.manager, "POST", `/api/couriers/${helper.id}/absence`, {
      note: "هاتفه مغلق منذ الظهر",
    });
    expect((await count(main, 48_000)).statusCode).toBe(200);
    await assertLedgerIsRight();
  });
});

describe("يعطي مما معه", () => {
  test("كلها أو لا شيء، ومن يعمل تحته فقط، وإعادة الطلب لا تغير شيئاً", async () => {
    const [a = "", b = "", others = ""] = await stored(3);
    await mustLink(helper, main);
    await w.goOut(main, a, b);
    await w.goOut(third, others);
    // شحنة زميل بينها
    const mixed = await give(helper, [a, others]);
    expect(mixed.json().code).toBe("not_holder");
    expect(mixed.json().message).toContain(others);
    expect(await holders(a, b)).toEqual([nameOf(main), nameOf(main)]);
    // لا يعمل تحته، ولا يعطي الثاني الرئيسي
    expect((await give(third, [a])).statusCode).toBe(403);
    expect((await give(main, [a], thirdCookie)).json().code).toBe("not_holder");
    // طلبان في اللحظة نفسها: تنتقل مرة واحدة
    const both = await Promise.all([give(helper, [b, a]), give(helper, [a, b])]);
    expect(both.map((res) => res.json().moved).sort()).toEqual([0, 2]);
    expect(await holders(a, b)).toEqual([nameOf(helper), nameOf(helper)]);
    const { rows } = await w.owner.query(
      "select 1 from shipment_events e join shipments s on s.id = e.shipment_id where s.number = $1 and e.type = 'hand_over'",
      [a],
    );
    expect(rows).toHaveLength(1);
    // ويستعيد واحدة
    expect((await give(main, [a])).json()).toEqual({ moved: 1 });
    expect(await holders(a, b)).toEqual([nameOf(main), nameOf(helper)]);
    expect((await give(helper, ["9999999999"])).statusCode).toBe(404);
  });

  test("لا يعطي من انتهى يومه", async () => {
    const [a = "", b = ""] = await stored(2);
    await shared([a, b]);
    await deliver(w.cookies.courier2, b);
    expect((await w.closeDay(helper)).statusCode).toBe(200);
    expect((await give(helper, [a])).json().code).toBe("day_closed");
  });
});

describe("التوزيع", () => {
  test("حد النقد واحد لهم كلهم، ويظهر من يعمل تحت من", async () => {
    await mustLink(helper, main);
    await w.must(w.cookies.manager, "PUT", `/api/couriers/${main.id}/pay`, {
      ...{ commission: null, takesAtClosing: true, cashLimit: 60_000 },
    });
    await w.stored();
    const candidate = async (person: Person) => {
      const { areas } = await w.must<Dispatch>(
        ...([
          w.cookies.manager,
          "GET",
          `/api/dispatch?branchId=${w.basra.id}&day=${isoDayOf(new Date())}`,
        ] as const),
      );
      return areas[0]?.candidates.find(({ courierId }) => courierId === person.id);
    };
    expect(await candidate(helper)).toMatchObject({ cashFull: false, mainName: nameOf(main) });
    expect(await candidate(main)).toMatchObject({ cashFull: false, mainName: null });
    // شحنة واحدة مع الثاني تملأ حد الرئيسي
    await w.goOut(helper, await w.stored());
    expect(await candidate(helper)).toMatchObject({ cashFull: true });
    expect(await candidate(main)).toMatchObject({ cashFull: true });
    expect(await candidate(third)).toMatchObject({ cashFull: false });
  });

  test("من يعمل وحده كما كان", async () => {
    await w.goOut(main, ...(await stored(1)).map(String));
    await w.accept(main);
    const [held] = (await ownDay(w.cookies.courier)).stops;
    await deliver(w.cookies.courier, held?.number ?? "");
    await countCash(w, main, w.cookies.courier);
    expect((await balances(w)).courier_cash).toBeUndefined();
    await assertLedgerIsRight();
  });
});
