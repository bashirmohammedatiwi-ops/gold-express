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
  await w.owner.query("truncate price_floors, floor_requests");
  phone += 1;
  merchantId = (
    await ok(admin, "POST", "/api/merchants", {
      name: `تاجر ${phone}`,
      phone: `0${phone}`,
      branchId: w.najaf.id,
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
const setFloor = (body: object): Promise<{ waits: boolean }> =>
  ok(admin, "PUT", "/api/price-floors", body);
const decideFloor = async (cookie: string, approve = true, note = "") => {
  const [request] = await ok(cookie, "GET", "/api/floor-requests");
  return w.call(cookie, "POST", `/api/floor-requests/${request.id}/decision`, { approve, note });
};
/** يسري: يوافق شخص ثانٍ إذا احتاج */
const agreedFloor = async (body: object) => {
  const { waits } = await setFloor(body);
  if (waits) expect((await decideFloor(otherAdmin)).statusCode).toBe(200);
};
const floor = (isCenter: boolean, minFee: number, governorate = "basra") =>
  agreedFloor({ kind: "delivery", originBranchId: null, governorate, isCenter, minFee });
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
    await agreedFloor({ kind: "return", minFee: 1000 });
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

const requestList = (priceListId: number | null, id = merchantId) =>
  w.call(admin, "POST", `/api/merchants/${id}/price-list`, { priceListId, reason: "حجم كبير" });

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
    const link = await requestList(listId);
    expect(link.json().fields).toHaveProperty("priceListId");

    await price({ originBranchId: w.najaf.id, fee: 4800 });
    const move = () => w.call(admin, "PATCH", `/api/stores/${storeId}`, { branchId: w.basra.id });
    expect((await move()).json().fields).toHaveProperty("branchId");
    await agree({ storeId, rates: [to(4000)] });
    expect((await move()).statusCode).toBe(200);
  });

  test("تاجر بلا متاجر ينتقل إلى فرع أغلى", async () => {
    const { id } = await ok(admin, "POST", "/api/merchants", {
      name: "بلا متاجر",
      phone: `079${String(phone).slice(-8)}`,
      branchId: w.najaf.id,
      address: "",
      goodsType: "",
      allowOpen: false,
    });
    const move = () => w.call(admin, "PATCH", `/api/merchants/${id}`, { branchId: w.basra.id });
    await price({ originBranchId: w.najaf.id, fee: 4700 });
    expect((await move()).json().fields).toHaveProperty("branchId");
    await price({ originBranchId: w.basra.id, fee: 4600 });
    expect((await move()).statusCode).toBe(200);
  });

  test("منطقة تنتقل من المركز إلى الأطراف وأجرة الأطراف أعلى", async () => {
    await price({ governorate: "najaf", isCenter: true, fee: 4000 });
    await price({ governorate: "najaf", isCenter: false, fee: 8000 });
    const set = (isCenter: boolean) =>
      w.call(admin, "PATCH", `/api/areas/${najafCenter}`, { isCenter });
    expect((await set(false)).json().fields).toHaveProperty("isCenter");
    // والعكس خفض، فيُقبل. ومن يغطيه اتفاق لا يرتفع عليه شيء
    const { id } = await ok(admin, "POST", "/api/areas", {
      governorate: "najaf",
      name: "الكوفة",
      isCenter: false,
      branchId: w.najaf.id,
    });
    const lower = await w.call(admin, "PATCH", `/api/areas/${id}`, { isCenter: true });
    expect(lower.statusCode).toBe(200);
  });
});

describe("ربط التاجر بقائمة أسعار", () => {
  const list = async (fee: number): Promise<number> => {
    const { id } = await ok(admin, "POST", "/api/price-lists", { name: `قائمة ${phone}` });
    for (const isCenter of [true, false]) {
      await ok(admin, "POST", "/api/prices", {
        priceListId: id,
        originBranchId: null,
        governorate: "basra",
        isCenter,
        fee,
        effectiveFrom: null,
      });
    }
    return id;
  };
  const floors = async () => {
    for (const isCenter of [true, false]) await floor(isCenter, 4000);
  };
  const merchant = () => ok(admin, "GET", `/api/merchants/${merchantId}`);
  const answer = (cookie: string, approve = true, note = "") =>
    w.call(cookie, "POST", `/api/merchants/${merchantId}/price-list/decision`, { approve, note });

  test("لا يسري بشخص واحد، وتحت أقل سعر توافق عليه الإدارة العامة وحدها", async () => {
    await floors();
    const id = await list(100);
    expect((await requestList(id)).statusCode).toBe(201);
    expect((await requestList(id)).statusCode).toBe(409);
    expect(await merchant()).toMatchObject({
      priceListId: null,
      pendingPriceList: { priceListId: id, needsCompany: true, can: { approve: false } },
    });
    expect((await answer(admin)).statusCode).toBe(403);
    expect((await answer(manager)).statusCode).toBe(403);
    expect((await ok(manager, "GET", "/api/agreements/counts")).pendingLists).toBe(1);
    expect((await answer(otherAdmin)).statusCode).toBe(200);
    expect(await merchant()).toMatchObject({ priceListId: id, pendingPriceList: null });
    expect((await answer(otherAdmin)).json().code).toBe("already_decided");
  });

  test("ضمن الحد يوافق مدير الفرع، والرفض له سبب ولا يغير شيئاً", async () => {
    await floors();
    const id = await list(4200);
    await requestList(id);
    expect((await answer(manager, false)).json().fields).toHaveProperty("note");
    expect((await answer(manager, false, "حجمه قليل")).statusCode).toBe(200);
    expect((await merchant()).priceListId).toBeNull();
    await requestList(id);
    expect((await answer(ops)).statusCode).toBe(403);
    expect((await answer(manager)).statusCode).toBe(200);
    expect((await merchant()).priceListId).toBe(id);
  });
});

describe("ما يُسجل للغد يُفحص اليوم", () => {
  const tomorrow = () => new Date(Date.now() + 86_400_000).toISOString();
  const inBasra = (priceListId: number | null, fee: number, over: object = {}) =>
    w.call(admin, "POST", "/api/prices", {
      priceListId,
      originBranchId: null,
      governorate: "basra",
      isCenter: true,
      fee,
      effectiveFrom: null,
      ...over,
    });
  const newList = async (fee: number): Promise<number> => {
    const { id } = await ok(admin, "POST", "/api/price-lists", { name: `الغد ${phone}` });
    expect((await inBasra(id, fee)).statusCode).toBe(201);
    return id;
  };
  const minimum = (minFee: number, originBranchId: number | null = null) =>
    agreedFloor({
      kind: "delivery",
      originBranchId,
      governorate: "basra",
      isCenter: true,
      minFee,
    });
  const decideLink = (cookie: string) =>
    w.call(cookie, "POST", `/api/merchants/${merchantId}/price-list/decision`, {
      approve: true,
      note: "",
    });
  const linked = async (fee: number): Promise<number> => {
    const id = await newList(fee);
    await requestList(id);
    expect((await decideLink(otherAdmin)).statusCode).toBe(200);
    return id;
  };
  const feeNow = async () =>
    (await ok(admin, "POST", "/api/quotes", { merchantId, storeId, areaId: center })).fee;

  test("قائمة أرخص اليوم وأغلى غداً لا يُنقل إليها تاجر بلا إشعار", async () => {
    await minimum(4000);
    const id = await newList(4500);
    expect((await inBasra(id, 9500, { effectiveFrom: tomorrow() })).statusCode).toBe(201);
    expect((await requestList(id)).json().fields).toHaveProperty("priceListId");
  });

  test("ومتجر لا ينتقل إلى فرع سعره أغلى غداً", async () => {
    // سُجل قبل 13 يوماً من اليوم بإشعار كامل
    const { id } = await ok(admin, "POST", "/api/prices", {
      priceListId: null,
      originBranchId: w.basra.id,
      governorate: "basra",
      isCenter: true,
      fee: 9500,
      effectiveFrom: new Date(Date.now() + 15 * 86_400_000).toISOString(),
    });
    await w.owner.query("update prices set effective_from = $1 where id = $2", [tomorrow(), id]);
    const move = await w.call(admin, "PATCH", `/api/stores/${storeId}`, { branchId: w.basra.id });
    expect(move.json().fields).toHaveProperty("branchId");
    await w.owner.query("delete from prices where id = $1", [id]);
  });

  test("قائمة تحت الحد غداً توافق عليها الإدارة العامة، لا مدير الفرع", async () => {
    await minimum(4000);
    const id = await newList(4500);
    await inBasra(id, 100, { effectiveFrom: tomorrow() });
    await requestList(id);
    expect((await decideLink(manager)).statusCode).toBe(403);
    expect((await decideLink(otherAdmin)).statusCode).toBe(200);
  });

  test("سعر تحت الحد في قائمة عليها تجار ينتظر شخصاً ثانياً، حالياً كان أو قادماً", async () => {
    await minimum(4000);
    const id = await linked(4500);
    for (const effectiveFrom of [null, tomorrow()]) {
      const { id: requestId, waits } = (await inBasra(id, 100, { effectiveFrom })).json();
      expect(waits).toBe(true);
      expect(await feeNow()).toBe(4500);
      expect((await inBasra(id, 200)).statusCode).toBe(409);
      const answer = (cookie: string, approve: boolean, note = "") =>
        w.call(cookie, "POST", `/api/price-requests/${requestId}/decision`, { approve, note });
      expect((await answer(admin, true)).statusCode).toBe(403);
      expect((await answer(manager, true)).statusCode).toBe(403);
      expect((await answer(otherAdmin, false)).json().fields).toHaveProperty("note");
      if (effectiveFrom) {
        expect((await answer(otherAdmin, true)).statusCode).toBe(200);
        expect((await answer(otherAdmin, true)).json().code).toBe("already_decided");
      } else expect((await answer(admin, false, "خطأ في الرقم")).statusCode).toBe(200);
      expect(await feeNow()).toBe(4500);
    }
    const later = await ok(admin, "GET", `/api/prices?priceListId=${id}`);
    expect(later.map(({ fee }: { fee: number }) => fee).sort()).toEqual([100, 4500]);
    expect((await inBasra(id, 4200)).json().waits).toBe(false);
    expect(await feeNow()).toBe(4200);
  });

  test("حد فرع واحد يكفي ليوقف سعراً لكل الفروع، والسعر العام لا ينتظر أحداً", async () => {
    await minimum(3000);
    await minimum(4400, w.mosul.id);
    const id = await linked(4500);
    expect((await inBasra(id, 4000)).json().waits).toBe(true);
    expect((await inBasra(id, 4000, { originBranchId: w.najaf.id })).json().waits).toBe(false);
    expect((await inBasra(null, 2000)).json().waits).toBe(false);
  });
});

describe("تاجر يتبع فرعاً آخر وله متجر في الفرع", () => {
  test("يُعدّ له سعر لمتجره هذا وحده، ويُكتب في سجل فرع المتجر", async () => {
    const add = async (url: string, body: object) => (await ok(admin, "POST", url, body)).id;
    const guest = await add("/api/merchants", {
      name: "تاجر البصرة",
      phone: "07700000001",
      branchId: w.basra.id,
      address: "",
      goodsType: "",
      allowOpen: false,
    });
    const shop = (name: string, branchId: number) =>
      add(`/api/merchants/${guest}/stores`, { name, branchId, address: "" });
    const here = await shop("متجر النجف", w.najaf.id);
    const there = await shop("متجر البصرة", w.basra.id);
    const attempt = (storeId: number | null) =>
      w.call(manager, "POST", "/api/agreements", agreement({ merchantId: guest, storeId }));
    for (const refused of [null, there]) {
      expect((await attempt(refused)).json().fields).toHaveProperty("storeId");
    }
    const { id } = (await attempt(here)).json();
    const { rows } = await w.owner.query(
      "select branch_id from audit_log where action = 'agreement.proposed' order by id desc limit 1",
    );
    expect(rows[0].branch_id).toBe(w.najaf.id);
    // لا يقرر فيه أحد من فرع المتجر، فلا تفتحه لهم القاعدة للتعديل. ويسحبه من أعدّه
    expect((await decide(colleague, id)).statusCode).toBe(404);
    expect((await decide(manager, id, false)).statusCode).toBe(200);
    expect((await file(id)).state).toBe("rejected");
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

describe("أقل سعر", () => {
  const target = { kind: "delivery", originBranchId: null, governorate: "basra", isCenter: true };
  const now = async () =>
    (await ok(admin, "GET", "/api/price-floors")).map(({ minFee }: { minFee: number }) => minFee);

  test("إنزاله وتحديده أول مرة ينتظران شخصاً ثانياً، ورفعه يسري فوراً", async () => {
    expect(await setFloor({ ...target, minFee: 4000 })).toEqual({ waits: true });
    expect(await now()).toEqual([]);
    expect((await decideFloor(admin)).statusCode).toBe(403);
    expect((await decideFloor(manager)).statusCode).toBe(403);
    expect((await decideFloor(otherAdmin)).statusCode).toBe(200);
    expect(await setFloor({ ...target, minFee: 4500 })).toEqual({ waits: false });

    expect(await setFloor({ ...target, minFee: 50 })).toEqual({ waits: true });
    expect(await now()).toEqual([4500]);
    const again = await w.call(admin, "PUT", "/api/price-floors", { ...target, minFee: 60 });
    expect(again.json().fields).toHaveProperty("minFee");
    expect((await ok(otherAdmin, "GET", "/api/floor-requests"))[0]).toMatchObject({
      minFee: 50,
      currentFee: 4500,
      isMine: false,
    });
    expect((await decideFloor(otherAdmin, false)).json().fields).toHaveProperty("note");
    expect((await decideFloor(admin, false, "خطأ في الرقم")).statusCode).toBe(200);
    expect(await now()).toEqual([4500]);
  });

  test("حد فرع أقل من حد كل الفروع إنزال أيضاً", async () => {
    await agreedFloor({ ...target, minFee: 4000 });
    const ofBranch = { ...target, originBranchId: w.najaf.id };
    expect(await setFloor({ ...ofBranch, minFee: 100 })).toEqual({ waits: true });
    expect((await decideFloor(otherAdmin)).statusCode).toBe(200);
    expect(await setFloor({ ...ofBranch, minFee: 100 })).toEqual({ waits: false });
    expect((await now()).sort()).toEqual([100, 4000]);
  });

  test("أثر الاتفاق يقول كم كانت الأجور بأقل سعر", async () => {
    await floor(true, 4000);
    await floor(false, 4000);
    await ship(center);
    const cheap = (await file(await propose({ rates: [to(3000)] }))).impact;
    expect([cheap.shipments, cheap.after, cheap.atFloor]).toEqual([1, 3000, 4000]);
    expect((await file(await propose({ rates: [to(4200)] }))).impact.atFloor).toBeNull();
  });
});
