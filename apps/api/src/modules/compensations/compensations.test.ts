import type { Case, CaseDetail, Compensation, MerchantBalance } from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { balances, resetMoney } from "../../../test/money.ts";
import type { Person } from "../../../test/world.ts";

let w: BranchWork;
let support: string;
let region: string;
let admin2: string;
let owner: Person;

beforeAll(async () => {
  w = await createBranchWork();
  support = await w.signIn(await w.addPerson("support", "branch", { branchId: w.basra.id }));
  region = await w.signIn(await w.addPerson("region_manager", "region", { regionId: w.south.id }));
  owner = await w.addPerson("hq_admin", "company");
  admin2 = await w.signIn(owner);
});
beforeEach(() => resetMoney(w));
afterAll(() => w.close());

const run = (name: string) => w.app.background.runNow(name);
const post = (cookie: string, path: string, body: object) =>
  w.call(cookie, "POST", `/api/${path}`, body);
const step = (cookie: string, id: number, name: string, over: object = {}) =>
  post(cookie, `compensations/${id}/steps`, { step: name, note: "سبب مكتوب", ...over });
const mustStep = async (cookie: string, id: number, name: string, over: object = {}) => {
  const res = await step(cookie, id, name, over);
  if (res.statusCode !== 200) throw new Error(`${name}: ${res.body}`);
};
const caseOf = async (number: string): Promise<CaseDetail> => {
  const { items } = await w.must<{ items: { id: number }[] }>(
    w.cookies.admin,
    "GET",
    `/api/cases?number=${number}`,
  );
  return w.must(w.cookies.admin, "GET", `/api/cases/${items[0]?.id}`);
};
const claimOf = async (number: string): Promise<Compensation> => {
  const claim = (await caseOf(number)).compensations[0];
  if (!claim) throw new Error("no compensation");
  return claim;
};
const balance = () =>
  w.must<MerchantBalance>(w.cookies.admin, "GET", `/api/merchants/${w.shop}/balance`);
const report = (number: string, kind: string) =>
  post(support, "cases", {
    ...{ kind, number, courierId: null, merchantId: null, branchId: null, value: 0 },
    note: "أبلغ التاجر",
  });
/** مفقودة انتهت مدة البحث عنها */
async function lose(over: object = {}): Promise<string> {
  const number = await w.stored(over);
  await w.mustAct(w.cookies.store, number, "report_missing", { note: "ليست في مكانها" });
  await w.owner.query(
    "update cases set created_at = now() - interval '121 hours' where closed_at is null",
  );
  await run("case_days");
  return number;
}

describe("إعلان الضياع", () => {
  test("بعد 120 ساعة يعلنها النظام ويطلب تعويضها وحده، بما كان التاجر سيستلمه", async () => {
    const early = await w.stored();
    await w.mustAct(w.cookies.store, early, "report_missing", { note: "ليست في مكانها" });
    await w.owner.query("update cases set created_at = now() - interval '119 hours'");
    await run("case_days");
    expect(await w.get(early)).toMatchObject({ status: "at_warehouse" });

    const number = await lose();
    expect(await w.get(number)).toMatchObject({ status: "lost" });
    const file = await caseOf(number);
    expect(file).toMatchObject({ kind: "missing", stage: "deciding", closedAt: null });
    expect(file.compensations).toMatchObject([
      { status: "proposed", reason: "lost", amount: 45_000, proposedByName: null },
    ]);
    // المحاولة الثانية لا تطلبه مرتين
    await run("case_days");
    expect((await caseOf(number)).compensations).toHaveLength(1);
  });

  test("الراجع يُعوّض بقيمته المعلنة، وبلا قيمة ينتظر من يكتبها", async () => {
    const declared = await w.stored({ declaredValue: 70_000 });
    const unknown = await w.stored();
    for (const number of [declared, unknown]) {
      await w.confirmReturn(support, number);
      await w.mustAct(w.cookies.manager, number, "declare_lost", { note: "محضر" });
    }
    expect(await claimOf(declared)).toMatchObject({ reason: "lost_return", amount: 70_000 });
    const claim = await claimOf(unknown);
    expect(claim).toMatchObject({ basis: "invoice", amount: null, steps: ["reject", "revise"] });
    expect((await step(region, claim.id, "approve")).statusCode).toBe(403);
    await mustStep(support, claim.id, "revise", { amount: 60_000 });
    // المدير هو من أعلن فقدانها
    expect((await step(w.cookies.manager, claim.id, "approve")).statusCode).toBe(403);
    await mustStep(region, claim.id, "approve");
  });

  test("المدير لا يعلن فقدان ما فوق حد موافقته", async () => {
    const number = await w.stored({ codAmount: 300_000 });
    const lost = (cookie: string) => w.act(cookie, number, "declare_lost", { note: "محضر" });
    expect((await lost(w.cookies.manager)).statusCode).toBe(403);
    expect((await lost(region)).statusCode).toBe(200);
  });
});

describe("من يوافق", () => {
  test("كل مبلغ لصاحب حده، وفوق 500,000 شخصان من الإدارة", async () => {
    const small = await claimOf(await lose());
    await mustStep(w.cookies.manager, small.id, "approve");
    const middle = await claimOf(await lose({ codAmount: 205_000 }));
    expect(middle).toMatchObject({ neededScope: "region", neededPeople: 1 });
    expect((await step(w.cookies.manager, middle.id, "approve")).statusCode).toBe(403);
    await mustStep(region, middle.id, "approve");

    const number = await lose({ codAmount: 700_000 });
    const large = await claimOf(number);
    await mustStep(w.cookies.admin, large.id, "approve");
    expect(await claimOf(number)).toMatchObject({ status: "proposed", neededPeople: 2 });
    expect((await step(w.cookies.admin, large.id, "approve")).statusCode).toBe(403);
    await mustStep(admin2, large.id, "approve");
    expect(await claimOf(number)).toMatchObject({ status: "approved" });
  });

  test("من اقترحه لا يوافق عليه، ولا من فتح قضيته", async () => {
    const number = await w.stored();
    await w.mustAct(w.cookies.manager, number, "report_missing", { note: "ليست في مكانها" });
    await w.owner.query("update cases set created_at = now() - interval '121 hours'");
    await run("case_days");
    const { id } = await claimOf(number);
    expect((await step(w.cookies.manager, id, "approve")).statusCode).toBe(403);
    await mustStep(region, id, "revise", { amount: 40_000 });
    expect((await step(region, id, "approve")).statusCode).toBe(403);
    await mustStep(w.cookies.admin, id, "approve");
  });

  test("تعديل غيره للمبلغ لا يعيد لمن اقترحه حق الموافقة", async () => {
    const number = await w.stored();
    const { id: caseId } = (await report(number, "damaged")).json();
    const proposed = await post(w.cookies.manager, `cases/${caseId}/compensations`, {
      ...{ reason: "partial", basis: "agreed", amount: 40_000, isMass: false, note: "كسر" },
    });
    const { id } = proposed.json();
    const same = await step(support, id, "revise", { amount: 40_000 });
    expect(same.json().fields).toHaveProperty("amount");
    await mustStep(support, id, "revise", { amount: 35_000 });
    expect((await step(w.cookies.manager, id, "approve")).statusCode).toBe(403);
    expect(await claimOf(number)).toMatchObject({ proposedByName: expect.any(String) });
    await mustStep(region, id, "approve");
  });

  test("مجموع الفرع في الشهر فوق حده يذهب للإدارة، ولو صغر المبلغ", async () => {
    await w.must(w.cookies.admin, "PUT", "/api/work-rules", {
      branchId: w.basra.id,
      rules: { compensationMonth: 80_000 },
      daysOff: null,
    });
    const first = await claimOf(await lose());
    await mustStep(w.cookies.manager, first.id, "approve");
    const second = await claimOf(await lose());
    expect(second).toMatchObject({ neededScope: "company" });
    expect((await step(region, second.id, "approve")).statusCode).toBe(403);
    await mustStep(w.cookies.admin, second.id, "approve");
  });
});

describe("جواب التاجر والمال", () => {
  test("قبوله يدخل مستحقه مرة واحدة، والمصروف باسم الفرع، وتُغلق القضية", async () => {
    const number = await lose();
    const { id } = await claimOf(number);
    await mustStep(w.cookies.manager, id, "approve");
    expect(await balance()).toMatchObject({ available: 0 });
    const both = await Promise.all([step(support, id, "accept"), step(support, id, "accept")]);
    expect(both.map(({ statusCode }) => statusCode).sort()).toEqual([200, 403]);
    expect(await balance()).toMatchObject({ available: 45_000 });
    expect(await balances(w)).toEqual({ compensation_expense: 45_000, merchant_due: 45_000 });
    expect(await caseOf(number)).toMatchObject({ outcome: "compensated", stage: "closed" });
  });

  test("إذا لم يجب يدخل بعد سبعة أيام", async () => {
    const { id } = await claimOf(await lose());
    await mustStep(w.cookies.manager, id, "approve");
    await run("case_days");
    expect(await balance()).toMatchObject({ available: 0 });
    await w.owner.query("update compensations set pay_by = now() - interval '1 minute'");
    await run("case_days");
    await run("case_days");
    expect(await balance()).toMatchObject({ available: 45_000 });
  });

  test("اعتراضه يدفع ما اتُفق عليه فوراً، وينظر في الزيادة من لم يقرر قبلها", async () => {
    const number = await lose();
    const { id } = await claimOf(number);
    await mustStep(w.cookies.manager, id, "approve");
    await mustStep(support, id, "object");
    expect(await balance()).toMatchObject({ available: 45_000 });
    expect((await step(support, id, "revise", { amount: 30_000 })).statusCode).toBe(422);
    // الزيادة على ما كان سيستلمه تحتاج دليلاً غيره
    const raised = await step(support, id, "revise", { amount: 60_000 });
    expect(raised.json().fields).toHaveProperty("amount");
    await mustStep(support, id, "revise", { amount: 60_000, basis: "invoice" });
    expect((await step(w.cookies.manager, id, "approve")).statusCode).toBe(403);
    await mustStep(region, id, "approve");
    await mustStep(support, id, "accept");
    expect(await balance()).toMatchObject({ available: 60_000 });
    // الاعتراض الثاني آخرها
    await mustStep(support, id, "object");
    expect((await step(region, id, "approve")).statusCode).toBe(403);
    await mustStep(w.cookies.admin, id, "approve");
    expect(await claimOf(number)).toMatchObject({ status: "paid", round: 2, paidAmount: 60_000 });
    expect((await step(support, id, "object")).statusCode).toBe(403);
  });

  test("إعادة الأجرة تنقص إيرادها، ولا تتجاوزها", async () => {
    const number = await w.stored();
    const opened = await post(support, "cases", {
      kind: "wrong_fee",
      number,
      courierId: null,
      merchantId: null,
      branchId: null,
      value: 0,
      note: "حُسبت مرتين",
    });
    const path = `cases/${opened.json().id}/compensations`;
    const body = { reason: "fee", basis: "fee", amount: 5000, isMass: false, note: "خطؤنا" };
    expect((await post(support, path, { ...body, amount: 6000 })).statusCode).toBe(422);
    expect((await post(support, path, { ...body, reason: "lost" })).statusCode).toBe(409);
    const { id } = (await post(support, path, body)).json();
    expect((await post(support, path, body)).statusCode).toBe(409);
    await mustStep(w.cookies.manager, id, "approve");
    await mustStep(support, id, "accept");
    expect(await balances(w)).toEqual({ fee_revenue: -5000, merchant_due: 5000 });
  });
});

describe("أجرة وبضاعة في قضية واحدة", () => {
  /** طُلب ردّ أجرتها للتأخير، ثم أُعلن فقدانها */
  async function both() {
    const number = await w.stored();
    const { id: caseId } = (await report(number, "no_movement")).json();
    const fee = await post(support, `cases/${caseId}/compensations`, {
      ...{ reason: "delay", basis: "fee", amount: 5_000, isMass: false, note: "تأخرت" },
    });
    await w.mustAct(w.cookies.manager, number, "declare_lost", { note: "محضر" });
    const file = await caseOf(number);
    const goods = file.compensations.find(({ reason }) => reason === "lost")?.id ?? 0;
    return { number, fee: fee.json().id as number, goods };
  }

  test.each(["fee", "goods"] as const)("انتهت %s أولاً: تبقى القضية للثانية", async (first) => {
    const { number, ...claims } = await both();
    const second = first === "fee" ? "goods" : "fee";
    await mustStep(region, claims[first], "approve");
    // ما ينتظر قراراً قبل ما ينتظر جواب التاجر
    expect(await caseOf(number)).toMatchObject({ stage: "deciding" });
    await mustStep(support, claims[first], "accept");
    expect(await caseOf(number)).toMatchObject({ stage: "deciding", closedAt: null });
    await mustStep(region, claims[second], "approve");
    expect(await caseOf(number)).toMatchObject({ stage: "decided", closedAt: null });
    await mustStep(support, claims[second], "accept");
    expect(await caseOf(number)).toMatchObject({ outcome: "compensated", stage: "closed" });
    expect(await balance()).toMatchObject({ available: 50_000 });
  });

  /** القضية التي انتقل إليها ردّ الأجرة */
  const moved = async (number: string) => {
    const url = `/api/cases?number=${number}`;
    const { items } = await w.must<{ items: Case[] }>(w.cookies.admin, "GET", url);
    const open = items.filter(({ closedAt }) => closedAt === null);
    expect(open).toMatchObject([{ kind: "wrong_fee" }]);
    return w.must<CaseDetail>(w.cookies.admin, "GET", `/api/cases/${open[0]?.id}`);
  };
  const askFee = async (caseId: number): Promise<number> => {
    const fee = await post(support, `cases/${caseId}/compensations`, {
      ...{ reason: "delay", basis: "fee", amount: 5_000, isMass: false, note: "تأخرت" },
    });
    return fee.json().id;
  };

  test("ظهرت قبل قرار البضاعة: تُلغى وحدها، وردّ الأجرة ينتقل إلى قضيته", async () => {
    const { number, fee } = await both();
    await w.scanAll(w.cookies.store, "stocktake", [number]);
    expect(await moved(number)).toMatchObject({ stage: "deciding", compensations: [{ id: fee }] });
    await mustStep(region, fee, "approve");
    await mustStep(support, fee, "accept");
    expect(await balance()).toMatchObject({ available: 5_000 });
  });

  test.each([false, true])("مفقودة وُجدت وقد وُوفق على أجرتها: %s", async (isApproved) => {
    const number = await w.stored();
    await w.mustAct(w.cookies.store, number, "report_missing", { note: "ليست في مكانها" });
    const missing = await caseOf(number);
    const fee = await askFee(missing.id);
    if (isApproved) await mustStep(region, fee, "approve");
    await w.scanAll(w.cookies.store, "stocktake", [number]);
    const { outcome } = await w.must<CaseDetail>(
      w.cookies.admin,
      "GET",
      `/api/cases/${missing.id}`,
    );
    expect(outcome).toBe("found");
    expect(await moved(number)).toMatchObject({ stage: isApproved ? "decided" : "deciding" });
    if (!isApproved) await mustStep(region, fee, "approve");
    await mustStep(support, fee, "accept");
    expect(await balance()).toMatchObject({ available: 5_000 });
  });

  test("راجع متأخر استلمه تاجره: ردّ أجرته يبقى له من يقرره", async () => {
    const number = await w.stored();
    await w.owner.query(
      `update shipments set direction = 'return', origin_branch_id = current_branch_id
       where number = $1`,
      [number],
    );
    await w.owner.query(
      `insert into shipment_events (shipment_id, type, at, actor_name, status)
       select id, 'confirm_return', now() - interval '60 days', 'مدير', status
       from shipments where number = $1`,
      [number],
    );
    await run("case_days");
    const fee = await askFee((await caseOf(number)).id);
    // متجره في النجف، فمنها يستلمه
    await w.owner.query(
      "update shipments set origin_branch_id = $2, current_branch_id = $2 where number = $1",
      [number, w.najaf.id],
    );
    await w.returnToMerchant(w.cookies.najafStore, number, w.najaf);
    expect(await moved(number)).toMatchObject({ stage: "deciding" });
    await mustStep(region, fee, "reject");
  });

  test("لم يبق من يحق له القرار: تظهر قضيتها لكل الإدارة", async () => {
    const { number } = await both();
    const { id } = await caseOf(number);
    const isMine = async (cookie: string) =>
      (await w.must<{ items: Case[] }>(cookie, "GET", "/api/cases?view=mine")).items.some(
        (one) => one.id === id,
      );
    await w.owner.query("update cases set owner_id = null, owner_name = null where id = $1", [id]);
    expect(await isMine(admin2)).toBe(true);
    expect(await isMine(w.cookies.admin)).toBe(true);
    expect(await isMine(region)).toBe(false);
  });

  test("رُفضت الأجرة: تبقى البضاعة عند من يقررها", async () => {
    const { number, fee, goods } = await both();
    await mustStep(region, fee, "reject");
    expect(await caseOf(number)).toMatchObject({ stage: "deciding", closedAt: null });
    await mustStep(region, goods, "approve");
    await mustStep(support, goods, "accept");
    expect(await caseOf(number)).toMatchObject({ outcome: "compensated" });
  });
});

describe("وُجدت بعد إعلان فقدانها", () => {
  test("قبل الموافقة تعود لعملها ويُلغى طلب تعويضها", async () => {
    const number = await lose();
    await w.scanAll(w.cookies.store, "stocktake", [number]);
    expect(await w.get(number)).toMatchObject({ status: "at_warehouse" });
    expect(await claimOf(number)).toMatchObject({ status: "rejected" });
    expect(await caseOf(number)).toMatchObject({ outcome: "found" });
  });

  test("بعد دفعه يختار التاجر: يسترجعها ويعيد المبلغ", async () => {
    const number = await lose();
    const { id } = await claimOf(number);
    await mustStep(w.cookies.manager, id, "approve");
    await mustStep(support, id, "accept");
    await w.scanAll(w.cookies.store, "stocktake", [number]);
    expect(await w.get(number)).toMatchObject({ status: "lost" });
    await mustStep(w.cookies.manager, id, "take_back");
    expect(await w.get(number)).toMatchObject({ status: "at_warehouse", direction: "return" });
    expect(await balances(w)).toEqual({});
    expect((await step(w.cookies.manager, id, "take_back")).statusCode).toBe(403);
  });

  test("وإذا لم يجب ثلاثة أيام احتفظ بالمبلغ", async () => {
    const number = await lose();
    const { id } = await claimOf(number);
    await mustStep(w.cookies.manager, id, "approve");
    await w.scanAll(w.cookies.store, "stocktake", [number]);
    await w.owner.query(`update cases set created_at = now() - interval '73 hours'
      where kind = 'found_after_payment'`);
    await run("case_days");
    expect(await balance()).toMatchObject({ available: 45_000 });
    expect(await w.get(number)).toMatchObject({ status: "lost" });
  });
});
