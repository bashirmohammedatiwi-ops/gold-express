/** تالف دفعنا قيمته، وشحنة وُجدت واحتفظ تاجرها بالتعويض: من يقررها، وإلى أين يذهب ثمنها */
import type { AccountKind, CaseDetail, ChargeDetail, CompanyGoodsFile } from "@dahab/shared";
import readXlsx from "read-excel-file/node";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { createGoodsWork, type GoodsWork } from "../../../test/goods.ts";
import { balances, putInBox, resetMoney } from "../../../test/money.ts";
import { newPhoto } from "../../../test/photo.ts";
import { checkLedger } from "../ledger-checks/nightly.ts";

let b: BranchWork;
let g: GoodsWork;
let region: string;
beforeAll(async () => {
  b = await createBranchWork();
  g = await createGoodsWork(b);
  region = await b.signIn(await b.addPerson("region_manager", "region", { regionId: b.south.id }));
});
beforeEach(() => resetMoney(b));
afterAll(() => b.close());

const post = (cookie: string, path: string, body: object) =>
  b.call(cookie, "POST", `/api/${path}`, body);
const claimStep = async (cookie: string, id: number, step: string, over: object = {}) => {
  const res = await post(cookie, `compensations/${id}/steps`, { step, note: "ثبت ذلك", ...over });
  if (res.statusCode !== 200) throw new Error(`${step}: ${res.body}`);
};
const fileOf = async (number: string): Promise<CaseDetail> => {
  const url = `/api/cases?number=${number}`;
  const { items } = await b.must<{ items: { id: number }[] }>(b.cookies.admin, "GET", url);
  return b.must(b.cookies.admin, "GET", `/api/cases/${items[0]?.id}`);
};
const cost = async (kind: AccountKind = "compensation_expense") => (await balances(b))[kind] ?? 0;
const net = async () => (await cost()) - (await cost("compensation_recovery"));
/** بلا فحص الرصيد بحركاته: resetMoney يصفّر الأرصدة ويُبقي القيود */
const failures = async () =>
  (await b.db.asSystem((tx) => checkLedger(tx, "2026-01-01")))
    .filter((check) => check.failures > 0 && check.code !== "account_moves")
    .map(({ code }) => code);

/** تلفت في المخزن ودفعنا 45,000 لتاجرها. تبقى في الطريق إلى مخزننا حتى يستلمها */
async function paidDamage() {
  const number = await b.stored();
  const opened = await post(g.support, "cases", {
    ...{ kind: "damaged", number, courierId: null, merchantId: null, branchId: null, value: 0 },
    note: "كُسرت في المخزن",
  });
  const claim = await payFor(number);
  return { number, caseId: opened.json().id as number, claim };
}
/** أُعلن أنها لا تُسلَّم، ودُفعت قيمتها لتاجرها */
async function payFor(number: string): Promise<number> {
  await b.mustAct(b.cookies.manager, number, "declare_lost", { note: "محضر" });
  const claim = (await fileOf(number)).compensations[0]?.id ?? 0;
  await claimStep(region, claim, "approve");
  await claimStep(g.support, claim, "accept");
  return claim;
}
async function damaged() {
  const paid = await paidDamage();
  await g.mustStep(b.cookies.store, paid.number, "receive");
  return paid;
}
/** ضاعت ودفعناها، ثم وُجدت في الجرد */
async function foundAgain() {
  const number = await b.stored();
  const claim = await payFor(number);
  await b.scanAll(b.cookies.store, "stocktake", [number]);
  return { number, claim };
}
/** موظف ثبت أن التلف بسببه، ووافق أن يدفع قيمتها كلها */
async function chargeCourier(caseId: number): Promise<number> {
  const opened = await post(b.cookies.manager, `cases/${caseId}/charges`, {
    ...{ userId: b.people.courier.id, ground: "gross_negligence", reason: "رماها من السيارة" },
  });
  const id = opened.json().id as number;
  const plan = { amount: 45_000, monthlyWage: 300_000, instalment: 45_000 };
  await chargeStep(b.cookies.courier, id, "reply");
  await chargeStep(region, id, "decide", plan);
  await chargeStep(b.cookies.courier, id, "agree");
  return id;
}
const chargeStep = async (cookie: string, id: number, step: string, over: object = {}) => {
  const body = { step, note: "سبب مكتوب", paper: null, ...over };
  const res = await post(cookie, `charges/${id}/steps`, body);
  if (res.statusCode !== 200) throw new Error(`${step}: ${res.body}`);
};
const chargeOf = (id: number) => b.must<ChargeDetail>(b.cookies.admin, "GET", `/api/charges/${id}`);

describe("كيف تصير لنا", () => {
  test("التالف ينتظر أن يستلمه المخزن، ولا يُقترح فيه شيء قبلها", async () => {
    const { number } = await paidDamage();
    expect(await g.read(number)).toMatchObject({ kind: "damaged", status: "awaited" });
    expect((await g.propose(number)).statusCode).toBe(403);
    expect((await g.photograph(number)).json().code).toBe("not_stored");
    await g.mustStep(b.cookies.store, number, "receive");
    expect(await g.read(number)).toMatchObject({
      ...{ status: "stored", cost: 45_000, employeeBears: 0, carrierBears: 0 },
      ...{ storeName: b.basra.name, keeperName: expect.stringContaining("operations") },
    });
  });

  test("نقص القيمة وحده يُبقي البضاعة لتاجرها", async () => {
    const number = await b.stored();
    const opened = await post(g.support, "cases", {
      ...{ kind: "damaged", number, courierId: null, merchantId: null, branchId: null, value: 0 },
      note: "خدش بسيط",
    });
    const asked = await post(g.support, `cases/${opened.json().id}/compensations`, {
      ...{ reason: "partial", basis: "agreed", amount: 9_000, isMass: false, note: "خدش" },
    });
    await claimStep(region, asked.json().id, "approve");
    await claimStep(g.support, asked.json().id, "accept");
    await expect(g.find(number)).rejects.toThrow("no goods");
  });

  test("وُجدت واحتفظ التاجر بالمبلغ: هي في المخزن الذي مُسحت فيه، ولا تعود بمسحة ثانية", async () => {
    const { number, claim } = await foundAgain();
    await claimStep(region, claim, "keep");
    expect(await g.read(number)).toMatchObject({ kind: "found", status: "stored", cost: 45_000 });
    await b.scanAll(b.cookies.store, "stocktake", [number]);
    expect(await b.get(number)).toMatchObject({ status: "lost" });
    const again = await post(b.cookies.manager, `compensations/${claim}/steps`, {
      ...{ step: "take_back", note: "غيّر رأيه" },
    });
    expect(again.statusCode).toBe(403);
  });

  test("لم تصل خلال سبعة أيام: تُفتح لها قضية واحدة، وتُنهى بقرار الإدارة أو بوصولها", async () => {
    const late = async () => {
      const { number } = await paidDamage();
      await b.owner.query("update company_goods set arrive_by = now() - interval '1 minute'");
      await b.app.background.runNow("late_goods");
      await b.app.background.runNow("late_goods");
      return number;
    };
    const number = await late();
    const { lateCaseId } = await g.read(number);
    const lateCase = () => b.must<CaseDetail>(b.cookies.admin, "GET", `/api/cases/${lateCaseId}`);
    const { id: goodsId } = await g.find(number);
    expect(await lateCase()).toMatchObject({ kind: "goods_not_back", value: 45_000, goodsId });
    expect((await g.step(b.cookies.manager, number, "write_off")).statusCode).toBe(403);
    // لم تكن عند شركة توصيل
    expect((await g.step(g.judge, number, "charge_carrier")).statusCode).toBe(403);
    await g.mustStep(g.judge, number, "write_off");
    expect(await lateCase()).toMatchObject({ outcome: "company_bears", stage: "closed" });
    // ظهرت بعد شهر: تدخل المخزن كأي بضاعة لنا
    await g.mustStep(b.cookies.store, number, "receive");
    expect(await g.read(number)).toMatchObject({ status: "stored" });

    const second = await late();
    await g.mustStep(b.cookies.store, second, "receive");
    const { lateCaseId: closed } = await g.read(second);
    const ended = await b.must<CaseDetail>(b.cookies.admin, "GET", `/api/cases/${closed}`);
    expect(ended).toMatchObject({ outcome: "arrived" });
  });
});

describe("متى يجوز بيعها", () => {
  test("لا قبل صورتها، ولا قبل انتهاء مدة اعتراض تاجرها", async () => {
    const { number } = await damaged();
    expect((await g.propose(number)).json().code).toBe("needs_photo");
    expect((await g.photograph(number)).statusCode).toBe(200);
    expect((await g.propose(number)).statusCode).toBe(200);
    const early = await g.step(g.judge, number, "approve");
    expect(early.json()).toMatchObject({ code: "goods_wait" });
    expect((await g.read(number)).waitsFor).toContain("لتاجرها أن يعترض حتى");
    await g.settle(number);
    await g.mustStep(g.judge, number, "approve");
  });

  test("اعترض تاجرها بعد الموافقة: لا تُباع حتى يُحسم اعتراضه، وتُحسب الزيادة من كلفتنا", async () => {
    const { number, claim } = await damaged();
    await g.settle(number);
    await g.photograph(number);
    await g.propose(number);
    await claimStep(g.support, claim, "object");
    expect((await g.step(g.judge, number, "approve")).json().message).toContain("اعتراض");
    await claimStep(g.support, claim, "revise", { amount: 60_000, basis: "invoice" });
    await claimStep(b.cookies.admin, claim, "approve");
    await claimStep(g.support, claim, "accept");
    expect(await g.read(number)).toMatchObject({ cost: 60_000 });
  });

  test("ولها قضية مفتوحة: البضاعة دليل، ولو سبقها القرار", async () => {
    const { number } = await damaged();
    await g.decided(number);
    const opened = await post(g.support, "cases", {
      ...{ kind: "other", number, courierId: null, merchantId: null, branchId: null, value: 0 },
      note: "قال التاجر إن القطع غير بضاعته",
    });
    expect(opened.statusCode).toBe(201);
    const refused = await g.sell(number, 20_000);
    expect(refused.json()).toMatchObject({ code: "goods_wait" });
    expect(refused.json().message).toContain("قضية مفتوحة");
  });

  test("ما يفسد لا ينتظر، ويوافق عليه شخصان", async () => {
    const { number } = await damaged();
    await g.photograph(number);
    await g.propose(number, { isPerishable: true });
    await g.mustStep(g.judge, number, "approve");
    expect((await g.sell(number, 20_000)).statusCode).toBe(403);
    expect((await g.step(g.judge, number, "approve")).statusCode).toBe(403);
    await g.mustStep(g.judge2, number, "approve");
    expect((await g.sell(number, 20_000)).statusCode).toBe(200);
  });

  test("من شهر يمكن بيعها ولم يقرر أحد: تظهر لمن يسأل عن المتأخر", async () => {
    const { number } = await damaged();
    const isLate = async () =>
      (await g.list("stored", b.cookies.admin, "&late=true")).some((one) => one.number === number);
    expect(await isLate()).toBe(false);
    await b.owner.query("update company_goods set free_at = now() - interval '31 days'");
    expect(await isLate()).toBe(true);
  });
});

describe("من يقرر", () => {
  test("القرار للإدارة وحدها، وليس لمن اقترح أو وجدها أو فتح قضيتها", async () => {
    const { number } = await damaged();
    await g.settle(number);
    await g.photograph(number);
    await g.propose(number, {}, b.cookies.admin);
    for (const cookie of [b.cookies.manager, region, b.cookies.admin]) {
      expect((await g.step(cookie, number, "approve")).statusCode).toBe(403);
    }
    const { user } = await b.must<{ user: { id: string } }>(g.judge, "GET", "/api/auth/me");
    for (const [table, column] of [
      ["company_goods", "kept_by"],
      ["cases", "opened_by"],
      ["cases", "held_by_id"],
    ]) {
      const { rows } = await b.owner.query(`select ${column} as before from ${table} limit 1`);
      await b.owner.query(`update ${table} set ${column} = $1`, [user.id]);
      expect((await g.step(g.judge, number, "approve")).statusCode, column).toBe(403);
      await b.owner.query(`update ${table} set ${column} = $1`, [rows[0].before]);
    }
    await g.mustStep(g.judge, number, "approve");
  });

  test("أقل من نصف السعر، وما فوق 500,000، وإتلاف السليم: شخصان", async () => {
    const needs = async (number: string, over: object) => {
      await g.photograph(number);
      expect((await g.propose(number, over)).statusCode).toBe(200);
      const { decision } = await g.read(number);
      await g.mustStep(g.support, number, "cancel");
      return decision?.neededPeople;
    };
    const { number } = await damaged();
    expect(await needs(number, { price: 11_000 })).toBe(1);
    expect(await needs(number, { price: 10_750 })).toBe(2);
    const destroy = { action: "destroy", quotes: [], price: null };
    expect(await needs(number, destroy)).toBe(1);
    expect(await needs(number, { ...destroy, isIntact: true })).toBe(2);
    await b.owner.query("update company_goods set cost = 500250");
    expect(await needs(number, {})).toBe(2);
  });

  test("البيع يحتاج ثلاثة أسعار وسعراً", async () => {
    const { number } = await damaged();
    await g.photograph(number);
    const res = await g.propose(number, { quotes: [20_000], price: null });
    expect(res.statusCode).toBe(422);
    expect(res.json().fields).toMatchObject({
      ...{ quotes: expect.any(String), price: expect.any(String) },
    });
  });

  test("ثلاثة أشخاص: من اقترح ومن وافق لا يستلم أحدهما ثمنها", async () => {
    const { number } = await damaged();
    await g.settle(number);
    await g.photograph(number);
    const both = await b.addPerson("branch_manager", "branch", { branchId: b.basra.id });
    const manager = await b.signIn(both);
    await g.propose(number, { price: 20_000 }, manager);
    await g.mustStep(g.judge, number, "approve");
    for (const cookie of [manager, g.judge, g.support]) {
      expect((await g.sell(number, 20_000, {}, cookie)).statusCode).toBe(403);
    }
    expect((await g.sell(number, 20_000)).statusCode).toBe(200);
  });

  test("رفض القرار يعيدها بلا قرار، ويُقترح غيره", async () => {
    const { number } = await damaged();
    await g.photograph(number);
    await g.propose(number);
    expect((await g.propose(number)).statusCode).toBe(403);
    await g.mustStep(g.judge, number, "refuse", { note: "السعر قليل" });
    expect((await g.list("stored")).map((one) => one.number)).toContain(number);
    expect((await g.propose(number)).statusCode).toBe(200);
  });

  test("فرع آخر لا يراها، والمندوب لا يصل إليها", async () => {
    const { number } = await damaged();
    const { id } = await g.find(number);
    const url = `/api/company-goods/${id}`;
    expect((await b.call(b.cookies.mosulManager, "GET", url)).statusCode).toBe(404);
    expect(await g.list("stored", b.cookies.mosulManager)).toEqual([]);
    expect((await g.propose(number, {}, b.cookies.mosulManager)).statusCode).toBe(404);
    const photo = await g.photograph(number, "", undefined, b.cookies.mosulManager);
    expect(photo.statusCode).toBe(404);
    expect((await b.call(b.cookies.courier, "GET", url)).statusCode).toBe(403);
    // ورؤية صورها كرؤيتها
    await g.photograph(number);
    const { photos } = await b.must<CompanyGoodsFile>(g.support, "GET", url);
    const picture = `/api/photos/${photos[0]?.id}`;
    expect((await b.call(g.support, "GET", picture)).statusCode).toBe(200);
    expect((await b.call(b.cookies.mosulManager, "GET", picture)).statusCode).toBe(404);
  });

  test("الصورة نفسها مرتين تُرفض", async () => {
    const { number } = await damaged();
    const photo = await newPhoto();
    expect((await g.photograph(number, "", photo)).statusCode).toBe(200);
    expect((await g.photograph(number, "", photo)).json().fields).toHaveProperty("photo");
  });
});

describe("ثمنها", () => {
  test("دفعنا 45,000 وبيعت بـ 20,000: بقي علينا 25,000، والنقد في صندوق من استلمه", async () => {
    const { number } = await damaged();
    await g.sold(number, 20_000);
    expect(await net()).toBe(25_000);
    expect(await cost("cash_box")).toBe(20_000);
    expect(await g.read(number)).toMatchObject({
      status: "sold",
      decision: { soldFor: 20_000, buyerName: "حسن علي", status: "done" },
      steps: [],
    });
    expect((await g.sell(number, 20_000)).statusCode).toBe(403);
    expect(await failures()).toEqual([]);
  });

  test("وصل المشتري بعد البيع وحده، وليس فيه كلفتنا ولا اسم التاجر", async () => {
    const { number } = await damaged();
    const { id } = await g.find(number);
    const receipt = (cookie = g.cashier) =>
      b.call(cookie, "GET", `/api/exports/goods-sale?format=xlsx&id=${id}`);
    expect((await receipt()).json().code).toBe("not_sold");
    await g.sold(number, 20_000);
    const { rawPayload } = await receipt();
    const [sheet] = await readXlsx(rawPayload);
    const words = JSON.stringify(sheet?.data);
    expect(words).toContain("07809998877");
    expect(words).not.toMatch(/متجر ليان|45000/);
    expect((await receipt(b.cookies.mosulManager)).statusCode).toBe(404);
  });

  test("بيعتان معاً: تُسجل واحدة", async () => {
    const { number } = await damaged();
    await g.decided(number, { price: 20_000 });
    const both = await Promise.all([g.sell(number, 20_000), g.sell(number, 20_000)]);
    expect(both.map(({ statusCode }) => statusCode).sort()).toEqual([200, 403]);
    expect(await cost("cash_box")).toBe(20_000);
  });

  test("لا أقل من السعر المكتوب، ولا لمن يعمل عندنا", async () => {
    const { number } = await damaged();
    await g.decided(number, { price: 20_000 });
    expect((await g.sell(number, 19_750)).json().fields).toHaveProperty("amount");
    const { rows } = await b.owner.query("select phone from users where id = $1", [
      b.people.courier.id,
    ]);
    const worker = await g.sell(number, 20_000, { buyerPhone: rows[0].phone });
    expect(worker.json().fields).toHaveProperty("buyerPhone");
    expect((await g.sell(number, 25_000)).statusCode).toBe(200);
    expect(await net()).toBe(20_000);
  });

  test("حُمّلت على موظف دفع 30,000 منها، ثم بيعت بـ 20,000: عليه 25,000 ويعود إليه 5,000", async () => {
    const { number, caseId } = await damaged();
    const charge = await chargeCourier(caseId);
    await chargeStep(g.cashier, charge, "pay", { amount: 30_000, remaining: 45_000 });
    expect(await g.read(number)).toMatchObject({ employeeBears: 45_000 });
    await g.sold(number, 20_000);
    expect(await chargeOf(charge)).toMatchObject({ stage: "refund", remaining: -5_000 });
    await chargeStep(g.cashier, charge, "refund");
    expect(await chargeOf(charge)).toMatchObject({ stage: "settled", paid: 25_000 });
    expect(await net()).toBe(0);
    expect(await cost("employee_debt")).toBe(0);
    expect(await failures()).toEqual([]);
  });

  test("إجراء تحميله مفتوح: لا تُباع. وما يفسد يُباع، فلا يُحمّل إلا ما بقي", async () => {
    const { number, caseId } = await damaged();
    const opened = await post(b.cookies.manager, `cases/${caseId}/charges`, {
      ...{ userId: b.people.courier.id, ground: "gross_negligence", reason: "تركها في الشمس" },
    });
    await g.settle(number);
    await g.photograph(number);
    await g.propose(number);
    expect((await g.step(g.judge, number, "approve")).json().message).toContain("خصم قيمتها");
    await g.mustStep(g.support, number, "cancel");
    await g.propose(number, { isPerishable: true });
    await g.mustStep(g.judge, number, "approve");
    await g.mustStep(g.judge2, number, "approve");
    expect((await g.sell(number, 20_000)).statusCode).toBe(200);
    expect(await chargeOf(opened.json().id)).toMatchObject({ value: 25_000, stage: "reply" });
  });

  test("بيعت قبل أن يُفتح التحميل: القيمة ما بقي منها", async () => {
    const { number, caseId } = await damaged();
    await g.sold(number, 20_000);
    const about = await b.must<CaseDetail>(b.cookies.manager, "GET", `/api/cases/${caseId}`);
    expect(about.chargeable).toMatchObject({ value: 25_000 });
  });
});

describe("طلبها تاجرها", () => {
  test("من رصيده: لا يبقى علينا شيء، وتعود إليه كأي راجع", async () => {
    const { number } = await damaged();
    await g.mustStep(b.cookies.manager, number, "give_back", { way: "balance" });
    expect(await balances(b)).toEqual({});
    expect(await b.get(number)).toMatchObject({ status: "at_warehouse", direction: "return" });
    expect(await g.read(number)).toMatchObject({ status: "returned", steps: [] });
    expect(await failures()).toEqual([]);
  });

  test("ونقداً إلى صندوق المحاسب، ومستحقه لا ينقص", async () => {
    const { number } = await damaged();
    // ليس عند من يوافق صندوق فرع، ولا يخصم المحاسب من رصيده
    const wrong = await g.step(g.cashier, number, "give_back", { way: "balance" });
    expect(wrong.json().fields).toHaveProperty("way");
    await g.mustStep(g.cashier, number, "give_back", { way: "cash" });
    expect(await balances(b)).toEqual({ cash_box: 45_000, merchant_due: 45_000 });
    expect(await failures()).toEqual([]);
  });

  test("رصيده لا يكفي: يُطلب نقداً", async () => {
    const { number } = await damaged();
    await b.owner.query("update merchant_dues set amount = 10000");
    const res = await g.step(b.cookies.manager, number, "give_back", { way: "balance" });
    expect(res.json().fields.way).toContain("نقداً");
  });

  test("واقتراح ينتظر يُلغى معها. وبعد صدور القرار لا تعود إليه", async () => {
    const { number } = await damaged();
    await g.decided(number);
    const late = await g.step(b.cookies.manager, number, "give_back", { way: "balance" });
    expect(late.statusCode).toBe(403);
    await g.mustStep(g.judge, number, "cancel", { note: "اتفقنا مع التاجر" });
    await g.propose(number);
    await g.mustStep(b.cookies.manager, number, "give_back", { way: "balance" });
    expect(await g.list("deciding")).toEqual([]);
  });

  test("ما وُجد واحتفظ بتعويضه، ثم أرادها قبل القرار", async () => {
    const { number, claim } = await foundAgain();
    await claimStep(region, claim, "keep");
    await g.mustStep(b.cookies.manager, number, "give_back", { way: "balance" });
    expect(await balances(b)).toEqual({});
    expect(await b.get(number)).toMatchObject({ status: "at_warehouse", direction: "return" });
  });
});

describe("إتلافها", () => {
  const destroy = { action: "destroy", quotes: [], price: null };

  test("محضر مصور في الفرع، ويوقعه من هو خارجه، وتبقى كلفتها علينا", async () => {
    const { number } = await damaged();
    expect((await g.photograph(number, "?record=true")).json().code).toBe("not_destroying");
    await g.decided(number, destroy);
    expect((await g.step(b.cookies.store, number, "destroy")).json().code).toBe("needs_record");
    expect((await g.step(g.judge, number, "witness")).statusCode).toBe(403);
    expect((await g.photograph(number, "?record=true")).statusCode).toBe(200);
    await g.mustStep(b.cookies.store, number, "destroy", { note: "أُحرقت خارج المخزن" });
    expect(await g.read(number)).toMatchObject({ status: "stored" });
    // لا رجوع عن الإتلاف، ومدير الفرع نفسه لا يشهد
    expect((await g.step(g.judge, number, "cancel")).statusCode).toBe(403);
    expect((await g.step(b.cookies.manager, number, "witness")).statusCode).toBe(403);
    await g.mustStep(region, number, "witness", { note: "رأيت الصور والمحضر" });
    const ended = await g.read(number);
    expect(ended).toMatchObject({ status: "destroyed", decision: { status: "done" } });
    expect(ended.decision?.recordPhotos).toHaveLength(1);
    expect(await net()).toBe(45_000);
  });

  test("ما أُقر إتلافه لا يُباع", async () => {
    const { number } = await damaged();
    await g.decided(number, destroy);
    expect((await g.sell(number, 20_000)).statusCode).toBe(403);
  });
});

test("دُفعت لتاجرها نقداً ثم أعادها: الصندوق يطابق", async () => {
  await putInBox(b, g.cashierPerson.id, b.basra.id, 100_000);
  const { number } = await damaged();
  await g.sold(number, 20_000);
  expect(await cost("cash_box")).toBe(120_000);
});
