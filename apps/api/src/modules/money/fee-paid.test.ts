import { randomUUID } from "node:crypto";
import {
  type CashClosing,
  type CourierAppDay,
  type CourierResultAnswer,
  type Due,
  type OwnShipment,
  type ProfitLines,
  type ProfitReport,
  shipmentEventLabel,
} from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork, inDays } from "../../../test/branch-work.ts";
import { createMerchantApp } from "../../../test/merchant-app.ts";
import { balances, countCash, resetMoney } from "../../../test/money.ts";
import type { Person } from "../../../test/world.ts";
import { checkLedger } from "../ledger-checks/nightly.ts";

/** رفضها الزبون ودفع أجرة التوصيل: أين يذهب كل دينار، ومتى يُصحح */

let w: BranchWork;
let courier: Person;
let region: string;
let merchant: Awaited<ReturnType<ReturnType<typeof createMerchantApp>["join"]>>;

beforeAll(async () => {
  w = await createBranchWork();
  courier = w.people.courier;
  region = await w.signIn(await w.addPerson("region_manager", "region", { regionId: w.south.id }));
  merchant = await createMerchantApp(w).join("07801111111");
});
beforeEach(() => resetMoney(w));
afterAll(() => w.close());

const goneOut = async (over: object = {}) => {
  const number = await w.stored(over);
  await w.goOut(courier, number);
  await w.accept(courier);
  await w.owner.query("update shipments set went_out_at = went_out_at - interval '1 hour'");
  return number;
};
/** كما يكتبها الهاتف عند الباب */
const send = async (number: string, over: object = {}) => {
  const now = new Date().toISOString();
  const result = { requestId: randomUUID(), number, result: "fail_attempt", at: now, knownAt: now };
  const [answer] = await w.must<CourierResultAnswer[]>(
    w.cookies.courier,
    "POST",
    "/api/courier-app/results",
    { sentAt: now, results: [{ ...result, reason: "refused", ...over }] },
  );
  return answer as CourierResultAnswer;
};
const paid = async (over: object = {}) => {
  const number = await goneOut();
  expect(await send(number, { feePaid: 5000, ...over })).toMatchObject({ outcome: "saved" });
  return number;
};
/** أعادها إلى المخزن، فيُقفل يومه ويُعد نقده */
const countAfterReturn = async (number: string) => {
  await w.scanAll(w.cookies.store, "back", [number], { courierId: courier.id });
  return countCash(w, courier, w.cookies.courier);
};
const appDay = () => w.must<CourierAppDay>(w.cookies.courier, "GET", "/api/courier-app/day");
const PAID = { courier_cash: 5000, fee_revenue: 5000 };
/** الفحص الليلي نفسه. مسح المال بين الاختبارات يصفّر الأرصدة وحدها، فلا يُقارن رصيد بحركته */
const expectClean = async () => {
  const results = await w.db.asSystem((tx) => checkLedger(tx, "2026-01-01"));
  const failed = results.filter(({ failures }) => failures > 0).map(({ code }) => code);
  expect(failed.filter((code) => code !== "account_moves")).toEqual([]);
};

describe("من هاتف المندوب", () => {
  test("على المندوب ما قبضه، وهو أجرة لنا، ولا شيء للتاجر ولا عليه، والراجع مؤكد", async () => {
    const number = await goneOut();
    const [stop] = (await appDay()).stops.filter((one) => one.number === number);
    expect(stop?.feeIfRefused).toBe(5000);
    expect(await send(number, { feePaid: 5000 })).toMatchObject({ outcome: "saved" });

    expect(await balances(w)).toEqual(PAID);
    expect(await w.get(number)).toMatchObject({ failureReason: "refused", feePaid: 5000 });
    const { rows } = await w.owner.query(
      "select return_decided_at is not null as decided from shipments where number = $1",
      [number],
    );
    expect(rows).toEqual([{ decided: true }]);
    // في كشف التاجر سطر بصفر يقول لماذا لا أجرة راجع عليه
    const dues = await w.must<{ items: Due[] }>(region, "GET", `/api/merchants/${w.shop}/dues`);
    expect(dues.items).toMatchObject([{ kind: "return_paid", amount: 0, number }]);
    const own = await merchant.must<OwnShipment>("GET", `shipments/${number}`);
    expect(own.steps.at(-1)?.title).toBe("لم تُسلَّم: رفض الطلب، ودفع الزبون أجرة التوصيل");
    expect(own.back).toEqual({ why: "رفض الطلب", paidByCustomer: 5000, owed: 0, isCharged: false });
    await expectClean();
  });

  test("من يعدّ نقده لا يراها في الأرباح قبل أن يعدّه، وغيره يراها", async () => {
    const number = await paid();
    const fees = async (cookie: string) => {
      const day = `from=${inDays(0)}&to=${inDays(0)}`;
      const read = <T>(path: string) => w.must<T>(cookie, "GET", `/api/reports/profits${path}`);
      const [places, merchants, lines] = [
        [await read<ProfitReport>(`?${day}`), await read<ProfitReport>(`?${day}&by=governorate`)],
        await read<ProfitReport>(`?${day}&by=merchant&branchId=${w.basra.id}`),
        await read<ProfitLines>(`/lines?${day}&branchId=${w.basra.id}&merchantId=${w.shop}`),
      ];
      return {
        sums: [...places, merchants, lines].map(({ total }) => total.fees),
        lines: lines.items.map(({ kind }) => kind),
      };
    };
    const before = await fees(w.cookies.manager);
    const seen = await fees(region);
    expect(seen.sums).toEqual(before.sums.map((sum) => sum + 5000));
    expect(seen.lines.length - before.lines.length).toBe(1);
    await countAfterReturn(number);
    expect(await fees(w.cookies.manager)).toEqual(seen);
  });

  test("تدخل في عدّ نقده بلا عمولة", async () => {
    const number = await paid();
    expect(await appDay()).toMatchObject({ cash: 5000, commission: 0 });
    await countAfterReturn(number);
    expect(await balances(w)).toEqual({ cash_box: 5000, fee_revenue: 5000 });
    await expectClean();
  });

  test("من يعدّ النقد لا يعرف أنها دُفعت قبل العدّ، ويراها بعده", async () => {
    const number = await paid();
    const seen = async () => {
      const { feePaid, events } = await w.must<OwnShipmentSeen>(
        w.cookies.witness,
        "GET",
        `/api/shipments/${number}`,
      );
      return [feePaid, events.some((event) => shipmentEventLabel(event).includes("دفع الزبون"))];
    };
    expect(await seen()).toEqual([null, false]);
    await countAfterReturn(number);
    expect(await seen()).toEqual([5000, true]);
  });

  test("دفع بعضها: يُسجل ما دفعه. وما زاد عنها أو بغير سببها لا يُقبل", async () => {
    const number = await goneOut();
    const refused = async (over: object) => {
      expect(await send(number, over)).not.toMatchObject({ outcome: "saved" });
      expect(await balances(w)).toEqual({});
    };
    await refused({ feePaid: 6000 });
    await refused({ feePaid: 3100 });
    await refused({ feePaid: 5000, reason: "no_answer" });
    expect(await send(number, { feePaid: 3000 })).toMatchObject({ outcome: "saved" });
    expect(await balances(w)).toEqual({ courier_cash: 3000, fee_revenue: 3000 });
  });

  test("النتيجة نفسها مرتين: قبض واحد", async () => {
    const number = await goneOut();
    const requestId = randomUUID();
    await send(number, { requestId, feePaid: 5000 });
    await send(number, { requestId, feePaid: 5000 });
    expect(await balances(w)).toEqual(PAID);
  });
});

describe("التصحيح قبل العدّ", () => {
  test("سلّمها بعد ذلك: يُعكس ما قُبض، ويبقى قيد التسليم وحده", async () => {
    const number = await paid();
    await w.proveDoor(number);
    expect(
      await send(number, { result: "deliver", reason: undefined, collected: 50_000 }),
    ).toMatchObject({ outcome: "saved" });
    expect(await balances(w)).toEqual({
      courier_cash: 50_000,
      merchant_due: 45_000,
      fee_revenue: 5000,
      ...(await commission()),
    });
    expect((await w.get(number)).feePaid).toBeNull();
    await expectClean();
  });

  test("لم يدفع، أو طلب موعداً: يُعكس، ولا يبقى الراجع مؤكداً", async () => {
    const decided = async (number: string) =>
      (await w.owner.query("select return_decided_at from shipments where number = $1", [number]))
        .rows[0].return_decided_at;
    const first = await paid();
    await send(first, { reason: "no_answer" });
    expect(await balances(w)).toEqual({});
    expect(await decided(first)).toBeNull();

    await send(first, { feePaid: 5000 });
    expect(await balances(w)).toEqual(PAID);
    await send(first, { result: "postpone", reason: undefined, postponedTo: inDays(1) });
    expect(await balances(w)).toEqual({});
    expect(await decided(first)).toBeNull();
    await expectClean();
  });

  test("بدأ عدّ نقده: لا تُصحح حتى ينتهي", async () => {
    const number = await paid();
    await w.mustAct(w.cookies.witness, number, "report_missing", { note: "ليست مع ما أعاده" });
    expect((await w.closeDay(courier)).statusCode).toBe(200);
    // عدّ ناقص ينتظر جواب المندوب، فما زال مفتوحاً
    const { closedAt } = await w.must<CashClosing>(
      w.cookies.witness,
      "POST",
      `/api/couriers/${courier.id}/cash-counts`,
      { notes: { "1000": 4 } },
    );
    expect(closedAt).toBeNull();
    const before = await balances(w);
    expect(await send(number, { reason: "no_answer" })).toMatchObject({ outcome: "again" });
    expect(await balances(w)).toEqual(before);
  });
});

describe("من المكتب، ثم رجوعها", () => {
  test("الموظف يسجلها كاملة عن المندوب، ومن ليس له ذلك يُرفض", async () => {
    const number = await goneOut();
    const body = { operation: "fail_attempt", reason: "refused", courierId: courier.id };
    const act = (cookie: string, over: object = {}) =>
      w.call(cookie, "POST", `/api/shipments/${number}/operations`, {
        requestId: randomUUID(),
        ...body,
        feePaid: true,
        ...over,
      });
    expect((await act(w.cookies.mosulManager)).statusCode).toBeGreaterThanOrEqual(400);
    expect((await act(w.cookies.witness, { reason: "no_answer" })).json().fields.feePaid).toContain(
      "رفضها",
    );
    expect(await balances(w)).toEqual({});
    const res = await act(w.cookies.witness);
    expect(res.statusCode, res.body).toBe(200);
    expect(await balances(w)).toEqual(PAID);
  });

  test.each([
    ["كاملة، فلا أجرة راجع على التاجر", 5000, {}],
    ["بعضها، فعليه باقي أجرة الراجع", 500, { merchant_due: -500 }],
  ])("دفع الزبون %s", async (_, feePaid, due) => {
    await w.must(w.cookies.admin, "PUT", "/api/work-rules", {
      branchId: null,
      rules: { returnFee: 1000 },
      daysOff: null,
    });
    const number = await paid({ feePaid });
    await countAfterReturn(number);
    await w.owner.query(
      `update shipments set direction = 'return', status = 'at_warehouse', holder_user_id = null,
         holder_type = 'branch', holder_name = null, courier_id = null,
         current_branch_id = origin_branch_id
       where number = $1`,
      [number],
    );
    await w.returnToMerchant(w.cookies.najafStore, number, w.najaf);
    const { fee_revenue, merchant_due = 0 } = await balances(w);
    expect({ merchant_due, fee_revenue }).toEqual({
      merchant_due: 0,
      ...due,
      fee_revenue: Math.max(1000, feePaid),
    });
    await expectClean();
  });
});

type OwnShipmentSeen = Awaited<ReturnType<BranchWork["get"]>>;
/** عمولة التسليم كما حُسبت، إن كانت تُقيّد عند التسليم */
const commission = async () => {
  const { rows } = await w.owner.query<{ kind: string; sum: string }>(
    "select kind, sum(balance) from accounts where kind like '%commission%' group by kind having sum(balance) <> 0",
  );
  return Object.fromEntries(rows.map(({ kind, sum }) => [kind, Math.abs(Number(sum))]));
};
