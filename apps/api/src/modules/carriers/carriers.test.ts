/** الشحنة عند شركة توصيل: من القائمة إلى التأكيد، ثم أخبارها، ثم التسوية بالصافي */
import { randomUUID } from "node:crypto";
import type {
  CarrierBatch,
  CarrierFile,
  CarrierLine,
  CarrierParcel,
  CarrierSettlement,
  CarrierStatuses,
  CarrierWork,
  LedgerCheckResult,
} from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { giveTo, startCarrier } from "../../../test/carrier.ts";
import { balances, countCash, deliverBy } from "../../../test/money.ts";
import { checkLedger } from "../ledger-checks/nightly.ts";

let b: BranchWork;
let id: number;
/** محاسب الإدارة العامة: يعدّ ويسوّي */
let desk: string;
beforeAll(async () => {
  b = await createBranchWork();
  desk = await b.signIn(await b.addPerson("accountant", "company"));
});
afterAll(() => b.close());

const file = (cookie = b.cookies.admin) =>
  b.must<CarrierFile>(cookie, "GET", `/api/carriers/${id}`);
const scan = (code: string, carrier = id) =>
  b.call(b.cookies.store, "POST", `/api/carriers/${carrier}/scan`, {
    ...{ branchId: b.basra.id, code },
  });
const codeOf = (res: Awaited<ReturnType<typeof scan>>) => res.json().code as string;
const say = (number: string, meaning: string, over: object = {}, requestId = randomUUID()) =>
  b.call(b.cookies.manager, "POST", `/api/carriers/${id}/results`, {
    ...{ requestId, number, meaning, reason: null, postponedTo: null, amount: null, note: null },
    ...over,
  });
const mustSay = async (...args: Parameters<typeof say>) => {
  const res = await say(...args);
  if (res.statusCode !== 200) throw new Error(res.body);
};
const linesOf = async (filter = "open") =>
  (
    await b.must<{ items: CarrierLine[] }>(
      b.cookies.admin,
      "GET",
      `/api/carriers/${id}/lines?filter=${filter}`,
    )
  ).items;
const settle = (over: object) =>
  b.call(desk, "POST", `/api/carriers/${id}/settle`, {
    ...{ way: "cash", reference: null, ...over },
  });
const ledgerFailures = async () => {
  const results = await b.app.background.runNow("carrier_send").then(() => ledger());
  return results.filter(({ failures }) => failures > 0).map(({ code }) => code);
};
const ledger = (): Promise<LedgerCheckResult[]> =>
  b.db.asSystem((tx) => checkLedger(tx, "2099-01-01"));

describe("التسليم إلى الشركة", () => {
  beforeAll(async () => {
    id = await startCarrier(b, "manual");
  });

  test("لا تعمل قبل أن يكتمل إعدادها، ولا يبقى ناقصاً وهي تعمل", async () => {
    const { admin } = b.cookies;
    const { id: fresh } = await b.must<{ id: number }>(admin, "POST", "/api/carriers", {
      ...{ name: "شركة جديدة", phone: "07811119999", branchId: b.najaf.id, link: "api" },
    });
    const now = await b.must<CarrierFile>(admin, "GET", `/api/carriers/${fresh}`);
    expect(now.needs).toEqual(["prices", "ceiling", "link", "statuses"]);
    expect(now.state).toBe("setup");
    const early = await b.call(admin, "POST", `/api/carriers/${fresh}/start`);
    expect(early.json().code).toBe("carrier_setup");
    const number = await b.stored();
    expect(codeOf(await scan(number, fresh))).toBe("carrier_setup");
    const emptied = await b.call(admin, "PUT", `/api/carriers/${id}/prices`, { prices: [] });
    expect(emptied.json().code).toBe("carrier_setup");
  });

  test("حفظ بلا تغيير يعيد الملف كما هو", async () => {
    const same = await b.call(b.cookies.admin, "PATCH", `/api/carriers/${id}`, {});
    expect(same.statusCode).toBe(200);
    expect(same.json()).toEqual(await file());
  });

  test("ليست في قائمة التجار، وحسابها حساب تاجر", async () => {
    const { items } = await b.must<{ items: { id: number }[] }>(
      b.cookies.admin,
      "GET",
      "/api/merchants",
    );
    expect(items.map((merchant) => merchant.id)).not.toContain(id);
    expect((await b.call(b.cookies.admin, "GET", `/api/merchants/${id}`)).statusCode).toBe(200);
  });

  test("العهدة لنا حتى تؤكد الشركة العدد، وما لم تؤكده لا يوقف غيره", async () => {
    const { store } = b.cookies;
    const [first, second, third] = [await b.stored(), await b.stored(), await b.stored()];
    for (const code of [first, second, third]) expect((await scan(code)).statusCode).toBe(200);
    expect(codeOf(await scan(first))).toBe("already_listed");
    const { open } = await b.must<CarrierWork>(
      store,
      "GET",
      `/api/carriers/${id}/work?branchId=${b.basra.id}`,
    );
    expect(open?.parcels).toHaveLength(3);
    const path = `/api/carrier-batches/${open?.id}`;
    await b.must(store, "POST", `${path}/give`, { receiverName: "كرار" });
    expect((await b.get(first)).holderType).toBe("branch");

    const res = await b.act(b.cookies.store, second, "go_out", { courierId: b.people.courier.id });
    expect(res.json().code).toBe("in_carrier_list");

    await b.must(store, "POST", `${path}/confirm`, { numbers: [first], confirmedBy: "كرار" });
    expect(await b.get(first)).toMatchObject({
      status: "out_for_delivery",
      holderType: "carrier",
      attempts: 1,
    });
    expect((await b.get(second)).status).toBe("at_warehouse");
    const back = await b.must<CarrierBatch>(store, "POST", `${path}/put-back`, { number: second });
    expect(back.status).toBe("given");
    const ended = await b.must<CarrierBatch>(store, "POST", `${path}/confirm`, {
      ...{ numbers: null, confirmedBy: "كرار" },
    });
    expect(ended.status).toBe("done");
    // بقيت على رفها، فتخرج مع مندوبنا كأي شحنة
    await b.goOut(b.people.courier, second);
  });

  test("لا تُسلَّم لها: ليست هنا، أو راجعة، أو خارج محافظاتها، أو مرّت بشركة من قبل", async () => {
    expect(codeOf(await scan(await b.create()))).toBe("elsewhere");
    const mosul = await b.stored({ governorate: "nineveh", areaId: b.areas.mosul });
    expect(codeOf(await scan(mosul))).toBe("not_covered");
    const number = await b.stored();
    await giveTo(b, id, number);
    await mustSay(number, "failed", { reason: "no_answer" });
    await b.must(b.cookies.store, "POST", `/api/carriers/${id}/returns`, {
      ...{ branchId: b.basra.id, code: number },
    });
    expect((await b.get(number)).holderType).toBe("branch");
    expect(codeOf(await scan(number))).toBe("passed_one");
  });

  test("حد دينها يحسب ما عليها وما في طريقه إليها", async () => {
    const { admin } = b.cookies;
    const { exposure } = await file();
    await b.must(admin, "PATCH", `/api/carriers/${id}`, { debtCeiling: (exposure ?? 0) + 60_000 });
    const [first, second] = [await b.stored(), await b.stored()];
    expect((await scan(first)).statusCode).toBe(200);
    expect(codeOf(await scan(second))).toBe("over_ceiling");
    const work = await b.must<CarrierWork>(
      b.cookies.store,
      "GET",
      `/api/carriers/${id}/work?branchId=${b.basra.id}`,
    );
    expect(work.barred.find(({ number }) => number === second)?.why).toBe("تتجاوز حد دينها");
    expect(work.ready.map(({ number }) => number)).not.toContain(second);
    await b.must(b.cookies.store, "POST", `/api/carrier-batches/${work.open?.id}/put-back`, {
      number: first,
    });
    await b.must(admin, "PATCH", `/api/carriers/${id}`, { debtCeiling: 1_000_000 });
  });

  test("ما أرسلته إلينا شركة لا يُحول إلى شركة", async () => {
    const number = await b.stored({ merchantId: id });
    expect(codeOf(await scan(number))).toBe("carriers_own");
  });

  test("كل واحد يرى عمله: الفرع بلا مال، وفرع آخر لا يسلّم من مخزننا", async () => {
    expect(await file(b.cookies.store)).toMatchObject({ money: null, net: null, prices: [] });
    expect((await file()).money).not.toBeNull();
    const other = await b.call(b.cookies.najafStore, "POST", `/api/carriers/${id}/scan`, {
      ...{ branchId: b.basra.id, code: await b.stored() },
    });
    expect(other.statusCode).toBe(403);
    for (const path of ["lines", "settlements"]) {
      const res = await b.call(b.cookies.manager, "GET", `/api/carriers/${id}/${path}`);
      expect(res.statusCode).toBe(403);
    }
    const priced = await b.call(b.cookies.manager, "PUT", `/api/carriers/${id}/prices`, {
      prices: [],
    });
    expect(priced.statusCode).toBe(403);
    const carrier = await b.call(b.cookies.courier, "GET", "/api/carriers");
    expect(carrier.statusCode).toBe(403);
  });

  test("متوقفة: لا جديد إليها، وما عندها يكمل", async () => {
    const number = await b.stored();
    await giveTo(b, id, number);
    await b.must(b.cookies.admin, "POST", `/api/carriers/${id}/stop`);
    expect(codeOf(await scan(await b.stored()))).toBe("carrier_stopped");
    await mustSay(number, "delivered");
    expect((await b.get(number)).status).toBe("delivered");
    await b.must(b.cookies.admin, "POST", `/api/carriers/${id}/start`);
  });
});

describe("أخبارها والحساب", () => {
  let number: string;
  beforeEach(async () => {
    number = await b.stored();
    await giveTo(b, id, number);
  });

  test("الخبر نفسه مرتين مرة واحدة، والمستحيل يُرفض", async () => {
    const requestId = randomUUID();
    await mustSay(number, "failed", { reason: "no_answer" }, requestId);
    await mustSay(number, "failed", { reason: "no_answer" }, requestId);
    expect((await b.get(number)).attempts).toBe(1);
    await mustSay(number, "out");
    expect((await b.get(number)).attempts).toBe(2);
    await mustSay(number, "returned");
    expect((await say(number, "failed", { reason: "refused" })).json().code).toBe("impossible");
    // ما زالت بعهدتها حتى نمسحها بأيدينا
    expect((await b.get(number)).holderType).toBe("carrier");
  });

  test("التسليم دين عليها بعد أجرتها، وتصحيحه يعكسه", async () => {
    const before = await balances(b);
    await mustSay(number, "delivered");
    const after = await balances(b);
    expect((after.carrier_due ?? 0) - (before.carrier_due ?? 0)).toBe(46_000);
    expect((after.carrier_expense ?? 0) - (before.carrier_expense ?? 0)).toBe(4000);
    expect((after.merchant_due ?? 0) - (before.merchant_due ?? 0)).toBe(45_000);
    await b.mustAct(b.cookies.manager, number, "correct_delivery", { note: "سُجلت خطأ" });
    expect(await balances(b)).toEqual(before);
    expect((await b.get(number)).holderType).toBe("carrier");
    await mustSay(number, "delivered");
    expect(await ledgerFailures()).toEqual([]);
  });

  test("أجرة الراجع عليها تُخصم مما لنا", async () => {
    await mustSay(number, "returning");
    const before = await balances(b);
    await b.must(b.cookies.store, "POST", `/api/carriers/${id}/returns`, {
      ...{ branchId: b.basra.id, code: number },
    });
    const [line] = await linesOf();
    expect(line).toMatchObject({ kind: "return_fee", amount: -1000, number });
    expect((await balances(b)).carrier_due).toBe((before.carrier_due ?? 0) - 1000);
    expect((await b.get(number)).direction).toBe("return");
  });

  test("مبلغ مختلف يقف سطره وحده، ثم يُحسم برقمها أو برقمنا", async () => {
    await mustSay(number, "delivered", { amount: 45_000 });
    const [line] = await linesOf("disputed");
    expect(line).toMatchObject({ number, cash: 50_000, saidCash: 45_000 });
    expect((await linesOf()).map((one) => one.number)).not.toContain(number);
    const before = await balances(b);
    await b.must(b.cookies.admin, "POST", `/api/carrier-lines/${line?.id}/decide`, {
      ...{ verdict: "theirs", note: "الزبون دفع أقل" },
    });
    const after = await balances(b);
    expect((after.difference_expense ?? 0) - (before.difference_expense ?? 0)).toBe(5000);
    expect((await linesOf()).find((one) => one.number === number)?.amount).toBe(41_000);

    const more = await b.stored();
    await giveTo(b, id, more);
    await mustSay(more, "delivered", { amount: 52_000 });
    const [second] = await linesOf("disputed");
    // دور مخصص يجمع القرار والنقد: من حسم لا يأخذ نقد ما حسمه
    const { key } = await b.must<{ key: string }>(b.cookies.admin, "POST", "/api/roles", {
      ...{ label: "مسؤول شركات", hint: "يحسم ويسوّي", scopes: ["company"], grants: [] },
      ...{ permissions: ["differences.decide", "cash.receive", "payouts.prepare"] },
      requiresMfa: true,
    });
    const both = await b.signIn(await b.addPerson(key, "company"));
    await b.must(both, "POST", `/api/carrier-lines/${second?.id}/decide`, {
      ...{ verdict: "theirs", note: "قبضت زيادة" },
    });
    const { net } = await file(both);
    const refused = await b.call(both, "POST", `/api/carriers/${id}/settle`, {
      ...{ way: "cash", reference: null, net },
    });
    expect([refused.statusCode, refused.json().message]).toEqual([
      403,
      "حسمتَ فرقاً في هذا الحساب، فيسوّيه غيرك",
    ]);
    expect((await balances(b)).customer_deposit).toBe(2000);
    const { rows } = await b.owner.query(
      "select kind, value from cases where kind = 'cash_surplus'",
    );
    expect(rows).toEqual([{ kind: "cash_surplus", value: "2000" }]);
    expect(await ledgerFailures()).toEqual([]);
    // نقدها ما زال عند الشركة: التسليم قائم، فلا بضاعة مقابل الأمانة ولا نقص تُحسب منه
    const deposit = await b.owner.query("select id from cases where kind = 'cash_surplus'");
    const decide = async (decision: string) => {
      const res = await b.call(
        b.cookies.admin,
        "POST",
        `/api/cases/${deposit.rows[0].id}/decision`,
        {
          ...{ decision, note: "سألنا الشركة", paper: "ق-1" },
        },
      );
      return [res.statusCode, res.json().code];
    };
    expect(await decide("kept_goods")).toEqual([409, "delivery_stands"]);
    expect(await decide("never_collected")).toEqual([422, "invalid"]);
    expect(await decide("covers_debt")).toEqual([409, "no_debt"]);
  });

  test("الصافي لنا: يدخل الصندوق وحده، ويصير مال التجار جاهزاً", async () => {
    await mustSay(number, "delivered");
    const { net } = await file();
    expect((await settle({ net: (net ?? 0) + 1 })).json().code).toBe("net_changed");
    const settled = await settle({ net });
    expect(settled.statusCode).toBe(200);
    expect(settled.json<CarrierSettlement>()).toMatchObject({ theyOwe: net, weOwe: 0 });
    const now = await balances(b);
    expect(now.cash_box).toBe(net);
    expect(now.carrier_due).toBeUndefined();
    expect((await file()).net).toBe(0);
    expect(await linesOf()).toEqual([]);
    const { rows } = await b.owner.query(
      "select count(*)::int as n from merchant_dues where carrier_id = $1 and cash_at is null and void_at is null",
      [id],
    );
    expect(rows[0].n).toBe(0);
    expect((await settle({ net: 0 })).json().code).toBe("nothing_open");
    expect(await ledgerFailures()).toEqual([]);
  });

  test("ما قبضته هو أجرتها فقط: تُسوّى بلا قيد، ويصير حق تاجرها جاهزاً", async () => {
    const cheap = await b.stored({ codAmount: 4000 });
    await giveTo(b, id, cheap);
    await mustSay(cheap, "delivered");
    expect((await file()).net).toBe(0);
    const settled = await settle({ net: 0, way: null });
    expect(settled.statusCode, settled.body).toBe(200);
    expect(await linesOf()).toEqual([]);
    expect(await ledgerFailures()).toEqual([]);
  });

  test("الصافي لها: يُخصم ما عليها، ويخرج الباقي دفعة بموافقاتها", async () => {
    const theirs = await b.stored({ merchantId: id, codAmount: 200_000 });
    const { courier2 } = b.people;
    await deliverBy(b, courier2, b.cookies.courier2, theirs, 200_000);
    await countCash(b, courier2, b.cookies.courier2);
    const direct = await b.call(b.cookies.admin, "POST", "/api/payouts", {
      ...{ merchantId: id, amount: null, method: "at_branch" },
    });
    expect(direct.json().code).toBe("settle_net");
    await mustSay(number, "delivered");
    const { net, money } = await file();
    expect(net).toBeLessThan(0);
    const settled = await settle({ net, way: null });
    expect(settled.body).toContain("payoutId");
    const { payoutId } = settled.json<CarrierSettlement>();
    const payout = await b.must<{ amount: number }>(
      b.cookies.admin,
      "GET",
      `/api/payouts/${payoutId}`,
    );
    expect(payout.amount).toBe((money?.weOwe ?? 0) - (money?.theyOwe ?? 0));
    expect((await balances(b)).carrier_due).toBeUndefined();
    expect(await ledgerFailures()).toEqual([]);
  });

  test("صافٍ لها أقل من حد دفعات التجار: تُسوّى، ولا يُحبس مال تجارنا", async () => {
    // دفعته من التسوية السابقة ما زالت مفتوحة، ولا تُفتح ثانية قبلها
    await b.owner.query("update payouts set status = 'cancelled' where merchant_id = $1", [id]);
    const theirs = await b.stored({ merchantId: id, codAmount: 60_000 });
    // مندوبا الفرع أقفلا يومهما
    const courier = await b.addPerson("courier", "branch", { branchId: b.basra.id });
    const cookie = await b.signIn(courier);
    await deliverBy(b, courier, cookie, theirs, 60_000);
    await countCash(b, courier, cookie);
    await mustSay(number, "delivered");
    const { net } = await file();
    expect(net).toBeLessThan(0);
    expect(net).toBeGreaterThan(-25_000);
    const settled = await settle({ net, way: null });
    expect(settled.statusCode).toBe(200);
    const { rows } = await b.owner.query(
      `select cash_at from merchant_dues
       where shipment_id = (select id from shipments where number = $1)`,
      [number],
    );
    expect(rows[0].cash_at).not.toBeNull();
  });

  test("أداؤها من مجاميع أيامها، وتُصحح إذا صُحح التسليم", async () => {
    const count = async () => {
      await b.app.background.runNow("carrier_days");
      return (await file()).performance;
    };
    const before = await count();
    await mustSay(number, "delivered");
    expect(await count()).toMatchObject({
      finished: before.finished + 1,
      delivered: before.delivered + 1,
    });
    await b.mustAct(b.cookies.manager, number, "correct_delivery", { note: "سُجلت خطأ" });
    expect(await count()).toMatchObject({ finished: before.finished });
  });

  test("ضاعت عندها: تُحسب عليها مرة، وتسقط عنها إذا وُجدت", async () => {
    await mustSay(number, "lost");
    const charge = () =>
      b.call(b.cookies.admin, "POST", `/api/carriers/${id}/losses`, {
        ...{ number, amount: 40_000, note: "كما اتفقنا" },
      });
    expect((await charge()).json().code).toBe("not_lost_there");
    await b.mustAct(b.cookies.manager, number, "declare_lost", { note: "أقرت الشركة" });
    expect((await charge()).statusCode).toBe(200);
    expect((await charge()).json().code).toBe("already_charged");
    expect((await file()).net).toBe(40_000);
    expect(await ledgerFailures()).toEqual([]);
    await b.scanAll(b.cookies.store, "receive", [number]);
    expect((await b.get(number)).status).toBe("at_warehouse");
    expect((await file()).net).toBe(0);
    expect((await balances(b)).carrier_due).toBeUndefined();
    expect(await ledgerFailures()).toEqual([]);
  });

  test("بلا خبر منذ يوم تظهر لمن يتابع", async () => {
    await b.owner.query(
      `update carrier_parcels set heard_at = now() - interval '25 hours'
       where shipment_id = (select id from shipments where number = $1)`,
      [number],
    );
    const { items } = await b.must<{ items: CarrierParcel[] }>(
      b.cookies.manager,
      "GET",
      `/api/carriers/${id}/parcels?filter=silent`,
    );
    expect(items.map((one) => one.number)).toEqual([number]);
    expect((await file()).silent).toBe(1);
    const statuses = await b.must<CarrierStatuses>(
      b.cookies.manager,
      "GET",
      `/api/carriers/${id}/statuses`,
    );
    expect(statuses.refused).toEqual([]);
  });
});
