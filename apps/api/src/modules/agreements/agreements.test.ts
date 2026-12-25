/** السعر المتفق عليه. الحالات المرقمة هي حالات وثيقة قواعد العمل */
import { randomUUID } from "node:crypto";
import type { AgreementFile, AgreementInput, Shipment } from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { createWorld, type World } from "../../../test/world.ts";

const DAY = 86_400_000;
const inDays = (n: number) => new Date(Date.now() + n * DAY).toISOString();

let w: World;
let admin: string;
let otherAdmin: string;
let manager: string;
let colleague: string;
let ops: string;
let center: number;
let outskirts: number;
let najafCenter: number;
let merchantId: number;
let storeId: number;
let otherStore: number;

const ok = async (cookie: string, method: string, url: string, body?: object) => {
  const res = await w.call(cookie, method, url, body);
  if (res.statusCode >= 300) throw new Error(`${method} ${url}: ${res.statusCode} ${res.body}`);
  return res.json();
};

beforeAll(async () => {
  w = await createWorld();
  const branch = { branchId: w.najaf.id };
  admin = await w.signIn(await w.addPerson("hq_admin", "company"));
  otherAdmin = await w.signIn(await w.addPerson("hq_admin", "company"));
  manager = await w.signIn(await w.addPerson("branch_manager", "branch", branch));
  colleague = await w.signIn(await w.addPerson("branch_manager", "branch", branch));
  ops = await w.signIn(await w.addPerson("operations", "branch", branch));
  const area = async (governorate: string, name: string, isCenter: boolean, branchId: number) =>
    (await ok(admin, "POST", "/api/areas", { governorate, name, isCenter, branchId })).id;
  center = await area("basra", "العشار", true, w.basra.id);
  outskirts = await area("basra", "الزبير", false, w.basra.id);
  najafCenter = await area("najaf", "حي السعد", true, w.najaf.id);
  for (const [governorate, isCenter] of [
    ["basra", true],
    ["basra", false],
    ["najaf", true],
  ] as const) {
    await ok(admin, "POST", "/api/prices", {
      priceListId: null,
      originBranchId: null,
      governorate,
      isCenter,
      fee: 5000,
      effectiveFrom: null,
    });
  }
});
afterAll(() => w.close());

let phone = 7_800_000_000;
beforeEach(async () => {
  await w.owner.query("truncate price_floors");
  phone += 1;
  merchantId = (
    await ok(admin, "POST", "/api/merchants", {
      name: `تاجر ${phone}`,
      phone: `0${phone}`,
      branchId: w.najaf.id,
      priceListId: null,
      address: "",
      goodsType: "",
      allowOpen: false,
    })
  ).id;
  const store = async (name: string) =>
    (
      await ok(manager, "POST", `/api/merchants/${merchantId}/stores`, {
        name,
        branchId: w.najaf.id,
        address: "",
      })
    ).id;
  storeId = await store("الأول");
  otherStore = await store("الثاني");
});

type Rate = AgreementInput["rates"][number];
const to = (fee: number, over: Partial<Rate> = {}): Rate => ({
  originBranchId: null,
  areaId: null,
  governorate: null,
  isCenter: null,
  fee,
  ...over,
});
const agreement = (over: Partial<AgreementInput>): AgreementInput => ({
  merchantId,
  storeId: null,
  startsAt: null,
  endsAt: null,
  returnFee: null,
  reason: "يرسل كمية كبيرة",
  rates: [to(4500)],
  ...over,
});
const propose = async (over: Partial<AgreementInput>, cookie = manager): Promise<number> =>
  (await ok(cookie, "POST", "/api/agreements", agreement(over))).id;
const decide = (cookie: string, id: number, approve = true) =>
  w.call(cookie, "POST", `/api/agreements/${id}/decision`, { approve, note: "سبب" });
const file = (id: number): Promise<AgreementFile> => ok(admin, "GET", `/api/agreements/${id}`);
/** يُعد ويُوافق عليه */
const agree = async (over: Partial<AgreementInput>): Promise<number> => {
  const id = await propose(over);
  expect((await decide(admin, id)).statusCode).toBe(200);
  return id;
};
const quote = async (store: number, areaId = center) =>
  (await ok(admin, "POST", "/api/quotes", { merchantId, storeId: store, areaId })).fee;
const floor = (isCenter: boolean, minFee: number, governorate = "basra") =>
  ok(admin, "PUT", "/api/price-floors", {
    kind: "delivery",
    originBranchId: null,
    governorate,
    isCenter,
    minFee,
  });
const ship = (areaId: number, over: object = {}): Promise<Shipment> =>
  ok(ops, "POST", "/api/shipments", {
    requestId: randomUUID(),
    merchantId,
    storeId,
    reference: "",
    recipientName: "زبون",
    recipientPhone: "07701234567",
    recipientPhone2: null,
    governorate: "basra",
    areaId,
    address: "قرب الجسر",
    codAmount: 50_000,
    declaredValue: null,
    pieces: 1,
    description: "",
    notes: "",
    allowOpen: false,
    ...over,
  });

describe("أي سعر يفوز", () => {
  test("1: المتجر قبل التاجر قبل السعر العام", async () => {
    expect(await quote(storeId)).toBe(5000);
    await agree({});
    await agree({ storeId, rates: [to(4000)] });
    expect(await quote(storeId)).toBe(4000);
    expect(await quote(otherStore)).toBe(4500);
  });

  test("2: وجهة لا يشملها اتفاق المتجر تأخذ سعر التاجر", async () => {
    await agree({});
    await agree({ storeId, rates: [to(4000, { governorate: "najaf" })] });
    expect(await quote(storeId, najafCenter)).toBe(4000);
    expect(await quote(storeId, center)).toBe(4500);
  });

  test("3: المستوى قبل الدقة", async () => {
    await agree({ storeId, rates: [to(4000, { governorate: "basra" })] });
    await agree({ rates: [to(3500, { areaId: center })] });
    expect(await quote(storeId)).toBe(4000);
    expect(await quote(otherStore)).toBe(3500);
  });

  test("الأدق داخل الاتفاق: المنطقة، ثم المركز، ثم المحافظة، ثم الكل. والفرع يحسم التساوي", async () => {
    await agree({
      rates: [
        to(4900),
        to(4800, { governorate: "basra" }),
        to(4700, { governorate: "basra", originBranchId: w.najaf.id }),
        to(4600, { governorate: "basra", isCenter: true }),
        to(4500, { areaId: outskirts }),
        to(4000, { originBranchId: w.mosul.id }),
      ],
    });
    expect(await quote(storeId, najafCenter)).toBe(4900);
    expect(await quote(storeId, center)).toBe(4600);
    expect(await quote(storeId, outskirts)).toBe(4500);
    await agree({
      rates: [to(4400, { governorate: "basra" }), to(4300, { originBranchId: w.najaf.id })],
    });
    expect(await quote(storeId, outskirts)).toBe(4400);
  });

  test("فرع المتجر هو فرع المصدر", async () => {
    const { id } = await ok(admin, "POST", `/api/merchants/${merchantId}/stores`, {
      name: "فرع البصرة",
      branchId: w.basra.id,
      address: "",
    });
    await agree({ rates: [to(4500), to(3000, { originBranchId: w.basra.id })] });
    expect(await quote(id)).toBe(3000);
    expect(await quote(storeId)).toBe(4500);
    expect((await ship(center, { storeId: null }).catch(String)).toString()).toContain("storeId");
  });

  test("7: لا سعر في أي مستوى يعني رفضاً واضحاً", async () => {
    const { id } = await ok(admin, "POST", "/api/areas", {
      governorate: "erbil",
      name: `منطقة ${phone}`,
      isCenter: true,
      branchId: w.mosul.id,
    });
    const res = await w.call(admin, "POST", "/api/quotes", { merchantId, storeId, areaId: id });
    expect(res.json()).toMatchObject({ code: "no_price" });
    await ok(admin, "PATCH", `/api/areas/${id}`, { isActive: false });
  });
});

describe("من يوافق", () => {
  test("بلا حد أدنى توافق الإدارة وحدها، وليس من أعدّه", async () => {
    const id = await propose({}, admin);
    expect((await decide(manager, id)).statusCode).toBe(403);
    expect((await decide(admin, id)).statusCode).toBe(403);
    expect((await decide(otherAdmin, id)).statusCode).toBe(200);
    expect((await decide(otherAdmin, id)).statusCode).toBe(409);
  });

  test("5: السعر الموحد يُفحص على كل وجهة. حد واحد أعلى منه يرفعه للإدارة", async () => {
    await floor(true, 3000);
    await floor(false, 3000);
    await floor(true, 3000, "najaf");
    const allowed = await propose({ rates: [to(3000)] });
    expect((await file(allowed)).impact.needsCompany).toBe(false);
    await floor(false, 3500);
    expect((await file(allowed)).impact.needsCompany).toBe(true);
    expect((await decide(colleague, allowed)).statusCode).toBe(403);
    const above = await propose({ rates: [to(3500)] });
    expect((await decide(colleague, above)).statusCode).toBe(200);
    await floor(false, 4000);
    const { items } = await ok(
      admin,
      "GET",
      `/api/agreements?show=below_floor&merchantId=${merchantId}`,
    );
    expect(items.map((a: { id: number }) => a.id)).toEqual([above]);
  });

  test("6: ما أعدّه مدير الفرع بنفسه توافق عليه الإدارة", async () => {
    await floor(true, 3000);
    const id = await propose({ rates: [to(4000, { areaId: center })] });
    expect((await decide(manager, id)).statusCode).toBe(403);
    expect((await decide(admin, id)).statusCode).toBe(200);
  });

  test("أجرة الراجع لها حدها", async () => {
    await floor(true, 3000);
    const rates = [to(4000, { areaId: center })];
    const id = await propose({ rates, returnFee: 0 });
    const opened = await file(id);
    expect(opened.impact.needsCompany).toBe(true);
    expect(opened.rates[0]).toMatchObject({ areaId: center, governorate: "basra" });
    await ok(admin, "PUT", "/api/price-floors", { kind: "return", minFee: 1000 });
    expect((await file(id)).impact.needsCompany).toBe(true);
    const fair = await propose({ rates, returnFee: 1000 });
    expect((await file(fair)).impact.needsCompany).toBe(false);
  });

  test("لا يراه من لا يرى الأسعار، ولا فرع آخر", async () => {
    const id = await propose({});
    expect((await w.call(ops, "GET", `/api/agreements/${id}`)).statusCode).toBe(403);
    const mosul = await w.signIn(
      await w.addPerson("branch_manager", "branch", { branchId: w.mosul.id }),
    );
    expect((await w.call(mosul, "GET", `/api/agreements/${id}`)).statusCode).toBe(404);
  });
});

describe("متى يبدأ ومتى ينتهي", () => {
  test("8: رفع السعر ينتظر قبول التاجر، ويبقى سعره القديم حتى تنهيه الشركة بإشعار", async () => {
    const old = await agree({ rates: [to(4000)] });
    const raise = await propose({ rates: [to(4500)] });
    expect((await file(raise)).impact.raisedAreas).toBe(3);
    await decide(admin, raise);
    expect((await file(raise)).state).toBe("awaiting_merchant");
    expect(await quote(storeId)).toBe(4000);

    const end = (id: number, days: number) =>
      w.call(admin, "POST", `/api/agreements/${id}/end`, {
        endsAt: inDays(days),
        reason: "تغيرت الكلفة",
      });
    expect((await end(old, 5)).statusCode).toBe(422);
    expect((await end(old, 15)).statusCode).toBe(200);
    expect(await quote(storeId)).toBe(4000);
    expect((await end(old, 20)).json().code).toBe("fixed_term");
  });

  test("النسخة الجديدة تنهي السابقة، ولا يتداخل اتفاقان ساريان ولو نسي الكود", async () => {
    const first = await agree({});
    const second = await agree({ rates: [to(4000)] });
    expect((await file(first)).state).toBe("ended");
    expect((await file(second)).state).toBe("active");
    await expect(
      w.owner.query("update agreements set ends_at = null where id = $1", [first]),
    ).rejects.toThrow(/agreements_no_overlap/);
  });

  test("البداية المستقبلية لا تعمل قبل وقتها، والماضية مرفوضة", async () => {
    const id = await agree({ startsAt: inDays(3) });
    expect((await file(id)).state).toBe("upcoming");
    expect(await quote(storeId)).toBe(5000);
    const past = await w.call(
      manager,
      "POST",
      "/api/agreements",
      agreement({ startsAt: inDays(-1) }),
    );
    expect(past.json().fields).toHaveProperty("startsAt");
  });
});

describe("لا يرتفع سعر على تاجر من طريق آخر", () => {
  const price = (over: object) =>
    ok(admin, "POST", "/api/prices", {
      priceListId: null,
      originBranchId: null,
      governorate: "basra",
      isCenter: true,
      fee: 5500,
      effectiveFrom: null,
      ...over,
    });

  test("قائمة أغلى أو فرع أغلى للمتجر", async () => {
    const { id: listId } = await ok(admin, "POST", "/api/price-lists", { name: `غالية ${phone}` });
    await price({ priceListId: listId });
    const link = await w.call(admin, "PATCH", `/api/merchants/${merchantId}`, {
      priceListId: listId,
    });
    expect(link.json().fields).toHaveProperty("priceListId");

    await price({ originBranchId: w.najaf.id, fee: 4800 });
    const move = () => w.call(admin, "PATCH", `/api/stores/${storeId}`, { branchId: w.basra.id });
    expect((await move()).json().fields).toHaveProperty("branchId");
    await agree({ storeId, rates: [to(4000)] });
    expect((await move()).statusCode).toBe(200);
  });
});

describe("السعر على الشحنة", () => {
  const move = (number: string, areaId: number, change?: object, over: object = {}) =>
    w.call(manager, "PATCH", `/api/shipments/${number}`, {
      areaId,
      ...over,
      ...(change
        ? {
            areaChange: {
              reason: "منطقة خطأ",
              ourMistake: false,
              merchantAgreed: false,
              ...change,
            },
          }
        : {}),
    });

  test("4: تغيير المنطقة بأسعار لحظة الإنشاء، ولو انتهى الاتفاق بعدها", async () => {
    const id = await agree({
      rates: [to(4000, { areaId: center }), to(4200, { areaId: outskirts })],
    });
    const { number } = await ship(center);
    await w.owner.query("update agreements set ends_at = now() where id = $1", [id]);
    expect(await quote(storeId, outskirts)).toBe(5000);
    expect((await move(number, outskirts)).json().fields).toHaveProperty("areaChange");
    const moved = (await move(number, outskirts, {})).json() as Shipment;
    expect(moved).toMatchObject({
      fee: 4200,
      storeName: "الأول",
      pricing: { source: "merchant_agreement", agreementId: id },
    });
    expect(moved.events.at(-1)).toMatchObject({
      note: "منطقة خطأ",
      details: { before: { fee: 4000 }, after: { fee: 4200 } },
    });
  });

  test("خطؤنا لا يزيد أجرة التاجر، وأجرة أكبر من المبلغ تلزمها موافقته", async () => {
    await agree({ rates: [to(4000, { areaId: center })] });
    const ours = await ship(center);
    expect((await move(ours.number, outskirts, { ourMistake: true })).json().fee).toBe(4000);
    const small = await ship(center, { codAmount: 4500 });
    expect((await move(small.number, outskirts, {})).statusCode).toBe(422);
    const agreed = await move(small.number, outskirts, { merchantAgreed: true });
    expect(agreed.json().fee).toBe(5000);
  });
});
