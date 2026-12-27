/** بضاعة عندها شركة توصيل: قطع دفعنا فرقها، وشحنة ضاعت عندها ثم وُجدت. من يحصل على ثمنها */
import { randomUUID } from "node:crypto";
import type { AccountKind, CarrierFile, CaseDetail } from "@dahab/shared";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { giveTo, startCarrier } from "../../../test/carrier.ts";
import { createGoodsWork, type GoodsWork } from "../../../test/goods.ts";
import { createMerchantApp } from "../../../test/merchant-app.ts";
import { balances } from "../../../test/money.ts";
import { checkLedger } from "../ledger-checks/nightly.ts";

let b: BranchWork;
let g: GoodsWork;
let carrier: number;
let number: string;
let before: Partial<Record<AccountKind, number>>;
beforeAll(async () => {
  b = await createBranchWork();
  g = await createGoodsWork(b);
  carrier = await startCarrier(b, "manual");
  const owner = await createMerchantApp(b).join("07801111111");
  await owner.must("PUT", "rules", { allowOpen: false, allowPartial: true, minPercent: null });
});
afterAll(() => b.close());
beforeEach(async () => {
  before = await balances(b);
  number = await b.stored({ pieces: 3 });
  await giveTo(b, carrier, number);
});
afterEach(async () => {
  const checks = await b.db.asSystem((tx) => checkLedger(tx, "2026-01-01"));
  expect(checks.filter(({ failures }) => failures > 0)).toEqual([]);
});

const post = (cookie: string, path: string, body: object) =>
  b.call(cookie, "POST", `/api/${path}`, body);
const must = async (...args: Parameters<typeof post>) => {
  const res = await post(...args);
  if (res.statusCode >= 300) throw new Error(`${args[1]}: ${res.body}`);
  return res.json();
};
/** ما تغيّر منذ بدأ الاختبار */
const change = async (kind: AccountKind) => ((await balances(b))[kind] ?? 0) - (before[kind] ?? 0);
const net = async () =>
  (await change("compensation_expense")) - (await change("compensation_recovery"));
const say = (meaning: string, over: object = {}) =>
  must(b.cookies.manager, `carriers/${carrier}/results`, {
    ...{ requestId: randomUUID(), number, meaning, amount: null },
    ...{ reason: null, postponedTo: null, note: null, ...over },
  });
const caseOf = async (kind: string): Promise<CaseDetail> => {
  const { rows } = await b.owner.query(
    `select c.id from cases c join shipments s on s.id = c.shipment_id
     where s.number = $1 and c.kind = $2`,
    [number, kind],
  );
  return b.must(b.cookies.admin, "GET", `/api/cases/${rows[0]?.id}`);
};

/** سلّمت قسماً بـ 30,000 بلا علم التاجر، ودفعنا الفرق 20,000. باقي القطع عندها */
async function leftover(): Promise<void> {
  await say("partial", { amount: 30_000 });
  await must(g.support, `shipments/${number}/calls`, {
    ...{ requestId: randomUUID(), party: "merchant", result: "refused_amount", cash: 30_000 },
    ...{ postponedTo: null, phone: null, note: "قال: لم أوافق" },
  });
  const { id } = await caseOf("carrier_partial");
  const body = { decision: "company_bears", note: "لم نخبرهم بشرطه" };
  await must(b.cookies.admin, `cases/${id}/decision`, body);
}
const claimStep = (cookie: string, id: number, step: string) =>
  must(cookie, `compensations/${id}/steps`, { step, note: "ثبت ذلك" });
const charge = (amount: number) =>
  post(b.cookies.admin, `carriers/${carrier}/losses`, { number, amount, note: "كما اتفقنا" });
/** ضاعت عندها ودفعنا 45,000 لتاجرها، وحسبنا عليها هذا المبلغ، ثم وُجدت في مخزننا */
async function lostThere(charged: number): Promise<number> {
  await say("lost");
  await b.mustAct(b.cookies.manager, number, "declare_lost", { note: "أقرت الشركة" });
  const claim = (await caseOf("missing")).compensations[0]?.id ?? 0;
  await claimStep(g.judge, claim, "approve");
  await claimStep(g.support, claim, "accept");
  if (charged > 0) expect((await charge(charged)).statusCode).toBe(200);
  await b.scanAll(b.cookies.store, "receive", [number]);
  return claim;
}
const carrierOwes = async () =>
  (await b.must<CarrierFile>(b.cookies.admin, "GET", `/api/carriers/${carrier}`)).net ?? 0;

describe("قطع دفعنا فرقها", () => {
  test("20,000 وبيعت بـ 12,000: الكلفة علينا 8,000", async () => {
    await leftover();
    expect(await g.read(number)).toMatchObject({
      ...{ kind: "leftover", status: "awaited", cost: 20_000 },
      ...{ carrierName: expect.any(String), carrierBears: 0 },
    });
    await g.mustStep(b.cookies.store, number, "receive");
    await g.sold(number, 12_000);
    expect((await change("difference_expense")) + (await net())).toBe(8_000);
    expect(await change("cash_box")).toBe(12_000);
  });

  test("طلبها تاجرها: يعيد الفرق من رصيده، والتعويضات لا تتغير", async () => {
    await leftover();
    await g.mustStep(b.cookies.store, number, "receive");
    const due = await change("merchant_due");
    // دفعت الشركة ما قبضته، فصار ثمن الشحنة قابلاً للسحب
    await b.owner.query("update merchant_dues set cash_at = now()");
    const bare = await g.step(b.cookies.manager, number, "give_back", { way: "balance" });
    expect(bare.json().fields).toHaveProperty("receiverName");
    const taken = { way: "balance", receiverName: "علي حسن" };
    await g.mustStep(b.cookies.manager, number, "give_back", taken);
    expect(await change("merchant_due")).toBe(due - 20_000);
    expect(await change("difference_expense")).toBe(0);
    expect(await change("compensation_expense")).toBe(0);
    expect(await g.read(number)).toMatchObject({ status: "returned" });
    // الشحنة نفسها سُلّمت، فلا تتحرك
    expect(await b.get(number)).toMatchObject({ status: "delivered" });
  });

  test("أو يعيده نقداً، ورصيده كما هو", async () => {
    await leftover();
    await g.mustStep(b.cookies.store, number, "receive");
    const due = await change("merchant_due");
    const taken = { way: "cash", receiverName: "علي حسن" };
    await g.mustStep(g.cashier, number, "give_back", taken);
    expect(await change("merchant_due")).toBe(due);
    expect(await change("cash_box")).toBe(20_000);
    expect(await change("difference_expense")).toBe(0);
  });

  test("لم تصل: تُحسب عليها، وإذا وصلت بعدها فهي لها", async () => {
    await leftover();
    const owed = await carrierOwes();
    expect((await g.step(g.judge, number, "charge_carrier")).statusCode).toBe(403);
    await b.owner.query("update company_goods set arrive_by = now() - interval '1 minute'");
    await b.app.background.runNow("late_goods");
    await g.mustStep(g.judge, number, "charge_carrier");
    expect(await carrierOwes()).toBe(owed + 20_000);
    expect(await caseOf("goods_not_back")).toMatchObject({ outcome: "carrier_bears" });
    await g.mustStep(b.cookies.store, number, "receive");
    expect(await g.read(number)).toMatchObject({ status: "theirs", steps: [] });
    expect((await g.propose(number)).statusCode).toBe(403);
    await g.mustStep(b.cookies.store, number, "hand_over", { receiverName: "كرار" });
    expect(await g.read(number)).toMatchObject({ status: "given" });
  });
});

describe("ضاعت عندها ثم وُجدت", () => {
  test("حُسبت عليها كلها واسترجعها تاجرها: لا شيء على أحد", async () => {
    const claim = await lostThere(45_000);
    await claimStep(b.cookies.manager, claim, "take_back");
    expect(await change("compensation_expense")).toBe(0);
    expect(await change("compensation_recovery")).toBe(0);
    expect(await change("carrier_due")).toBe(0);
  });

  test("حُسبت عليها كلها واحتفظ تاجرها بالمبلغ: البضاعة لها", async () => {
    const claim = await lostThere(45_000);
    await claimStep(b.cookies.manager, claim, "keep");
    expect(await g.read(number)).toMatchObject({ status: "theirs", carrierBears: 45_000 });
    await g.mustStep(b.cookies.store, number, "hand_over", { receiverName: "كرار" });
    expect(await change("carrier_due")).toBe(45_000);
  });

  test("اقتُرح بيعها ثم حُسبت عليها كلها: يسقط الاقتراح، ولا تُباع قبل التسليم ولا بعده", async () => {
    const claim = await lostThere(0);
    await claimStep(b.cookies.manager, claim, "keep");
    await g.settle(number);
    await g.photograph(number);
    expect((await g.propose(number)).statusCode).toBe(200);
    expect((await charge(45_000)).statusCode).toBe(200);
    expect(await g.read(number)).toMatchObject({
      ...{ status: "theirs", decision: { status: "cancelled" }, steps: [] },
    });
    const refused = async () => {
      expect((await g.step(g.judge, number, "approve")).statusCode).toBe(403);
      expect((await g.sell(number, 12_000)).statusCode).toBe(403);
    };
    await refused();
    // ولو بقي في القاعدة اقتراح مفتوح
    await b.owner.query(
      "update goods_decisions set status = 'waiting', ended_at = null where goods_id = $1",
      [(await g.find(number)).id],
    );
    await refused();
    await g.mustStep(b.cookies.store, number, "hand_over", { receiverName: "كرار" });
    await refused();
    expect(await change("cash_box")).toBe(0);
    await b.owner.query(
      "update goods_decisions set status = 'cancelled', ended_at = now() where goods_id = $1",
      [(await g.find(number)).id],
    );
  });

  test("دفعت 30,000 وبيعت بـ 20,000: 15,000 تغطي كلفتنا، و5,000 تعود إليها", async () => {
    const claim = await lostThere(30_000);
    await claimStep(b.cookies.manager, claim, "keep");
    expect(await g.read(number)).toMatchObject({ status: "stored", carrierBears: 30_000 });
    await g.sold(number, 20_000);
    expect(await net()).toBe(0);
    expect(await change("carrier_due")).toBe(25_000);
    expect(await change("cash_box")).toBe(20_000);
  });

  test("بيعت ثم أردنا حسابها عليها: ما بقي من القيمة وحده", async () => {
    const claim = await lostThere(0);
    await claimStep(b.cookies.manager, claim, "keep");
    await g.sold(number, 20_000);
    expect((await charge(45_000)).json().fields).toHaveProperty("amount");
    expect((await charge(25_000)).statusCode).toBe(200);
    expect(await net()).toBe(0);
  });
});
