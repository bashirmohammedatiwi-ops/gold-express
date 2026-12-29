import { randomUUID } from "node:crypto";
import type { Overview, Shipment, ShipmentList } from "@dahab/shared";
import { desc, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { rowsRead } from "../../../test/rows-read.ts";
import { actorOf, createWorld, type Person, type World } from "../../../test/world.ts";
import { shipmentEvents, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { IS_LATE, IS_OPEN } from "../../lib/scope.ts";
import { matching } from "./shipment-paths.ts";

let w: World;
let admin: string;
let najafManager: string;
let najafOps: string;
let najafCourierPerson: Person;
let basraOps: string;
let basraCourier: string;
let basraCourier2: string;
let basraManager: string;
let basraCourierPerson: Person;
let mosulManager: string;
let najafArea: number;
let basraArea: number;
let mosulArea: number;
let shop: number;
let listed: number;
let mosulShop: number;
let list: number;

const ok = async (cookie: string, method: string, url: string, body?: object) => {
  const res = await w.call(cookie, method, url, body);
  if (res.statusCode >= 300) throw new Error(`${method} ${url}: ${res.statusCode} ${res.body}`);
  return res.json();
};

beforeAll(async () => {
  w = await createWorld();
  const at = (branch: { id: number }) => ({ branchId: branch.id });
  const add = async (role: Parameters<World["addPerson"]>[0], branch: { id: number }) =>
    w.addPerson(role, "branch", at(branch));
  admin = await w.signIn(await w.addPerson("hq_admin", "company"));
  najafManager = await w.signIn(await add("branch_manager", w.najaf));
  najafOps = await w.signIn(await add("operations", w.najaf));
  najafCourierPerson = await add("courier", w.najaf);
  basraOps = await w.signIn(await add("operations", w.basra));
  basraCourierPerson = await add("courier", w.basra);
  basraCourier = await w.signIn(basraCourierPerson);
  basraCourier2 = await w.signIn(await add("courier", w.basra));
  basraManager = await w.signIn(await add("branch_manager", w.basra));
  mosulManager = await w.signIn(await add("branch_manager", w.mosul));

  const area = async (governorate: string, name: string, isCenter: boolean, branchId: number) =>
    (await ok(admin, "POST", "/api/areas", { governorate, name, isCenter, branchId })).id;
  najafArea = await area("najaf", "حي السعد", true, w.najaf.id);
  basraArea = await area("basra", "العشار", true, w.basra.id);
  mosulArea = await area("nineveh", "تلعفر", false, w.mosul.id);

  list = (await ok(admin, "POST", "/api/price-lists", { name: "متاجر كبيرة" })).id;
  const merchant = async (name: string, phone: string, branchId: number) =>
    (
      await ok(admin, "POST", "/api/merchants", {
        name,
        phone,
        branchId,
        address: "",
        goodsType: "ملابس",
        allowOpen: false,
      })
    ).id;
  shop = await merchant("متجر ليان", "07801111111", w.najaf.id);
  listed = await merchant("دار الأناقة 50%", "07802222222", w.najaf.id);
  await w.owner.query("update merchants set price_list_id = $1 where id = $2", [list, listed]);
  mosulShop = await merchant("بيت الهدايا", "07803333333", w.mosul.id);
  for (const [governorate, isCenter] of [
    ["najaf", true],
    ["basra", true],
    ["nineveh", false],
  ] as const) {
    await setPrice({ governorate, isCenter, fee: 5000 });
  }
  for (const isCenter of [true, false]) {
    await ok(admin, "POST", "/api/fee-shares", {
      branchId: null,
      isCenter,
      destinationShare: 3000,
      effectiveFrom: null,
    });
  }
});
afterAll(() => w.close());

const setPrice = (over: object) =>
  ok(admin, "POST", "/api/prices", {
    priceListId: null,
    originBranchId: null,
    governorate: "basra",
    isCenter: true,
    fee: 5000,
    effectiveFrom: null,
    ...over,
  });
const quote = async (merchantId: number, areaId = basraArea) =>
  (await ok(admin, "POST", "/api/quotes", { merchantId, storeId: null, areaId })).fee;

const body = (over: object = {}) => ({
  requestId: randomUUID(),
  merchantId: shop,
  storeId: null,
  reference: "",
  recipientName: "أم حسين",
  recipientPhone: "07701234567",
  recipientPhone2: null,
  governorate: "basra",
  areaId: basraArea,
  address: "العشار، قرب الجسر",
  codAmount: 50_000,
  declaredValue: null,
  pieces: 1,
  description: "",
  notes: "",
  allowOpen: false,
  ...over,
});
const create = (over: object = {}, cookie = najafOps): Promise<Shipment> =>
  ok(cookie, "POST", "/api/shipments", body(over));
const act = (cookie: string, number: string, operation: string, over: object = {}) =>
  w.call(cookie, "POST", `/api/shipments/${number}/operations`, {
    requestId: randomUUID(),
    operation,
    ...over,
  });
const run = async (number: string, steps: [string, string, object?][]) => {
  for (const [cookie, operation, over] of steps) {
    const res = await act(cookie, number, operation, over);
    if (res.statusCode !== 200) throw new Error(`${operation}: ${res.body}`);
  }
};
const toNajafWarehouse = (number: string) => run(number, [[najafOps, "warehouse_in"]]);
const loadForBasra = (number: string) =>
  w.loadOnTrip(najafOps, number, { from: w.najaf, to: w.basra, driver: najafCourierPerson });
const toBasra = async (number: string) => {
  await toNajafWarehouse(number);
  await loadForBasra(number);
  await run(number, [[basraOps, "arrive"]]);
};
const get = (cookie: string, number: string): Promise<Shipment> =>
  ok(cookie, "GET", `/api/shipments/${number}`);
const find = async (cookie: string, query: string) =>
  ((await ok(cookie, "GET", `/api/shipments?${query}`)) as ShipmentList).items.map((s) => s.number);

describe("الأسعار", () => {
  test("القائمة قبل السعر العام، وفرع المصدر قبل كل الفروع، والسعر الفارغ يرجع للمستوى التالي", async () => {
    await w.owner.query(
      "insert into price_floors (kind, governorate, is_center, min_fee) values ('delivery', 'basra', true, 4000)",
    );
    expect(await quote(listed)).toBe(5000);
    await setPrice({ priceListId: list, fee: 4500 });
    expect(await quote(listed)).toBe(4500);
    expect(await quote(shop)).toBe(5000);
    await setPrice({ priceListId: list, originBranchId: w.najaf.id, fee: 4200 });
    expect(await quote(listed)).toBe(4200);
    const inNotice = new Date(Date.now() + 15 * 86_400_000).toISOString();
    const { id } = await setPrice({
      priceListId: list,
      originBranchId: w.najaf.id,
      fee: null,
      effectiveFrom: inNotice,
    });
    await w.owner.query("update prices set effective_from = now() where id = $1", [id]);
    expect(await quote(listed)).toBe(4500);
  });

  test("سعر قادم لا يعمل قبل وقته، وسعر بتاريخ قديم مرفوض", async () => {
    const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
    await expect(setPrice({ fee: 9000, effectiveFrom: inDays(1) })).rejects.toThrow(/إشعار/);
    await setPrice({ fee: 9000, effectiveFrom: inDays(15) });
    expect(await quote(shop)).toBe(5000);
    const past = await w.call(admin, "POST", "/api/prices", {
      priceListId: null,
      originBranchId: null,
      governorate: "basra",
      isCenter: true,
      fee: 1,
      effectiveFrom: "2020-01-01T00:00:00Z",
    });
    expect(past.statusCode).toBe(422);
  });

  test("المعاينة تحسب الأثر ولا تغير السعر", async () => {
    await create();
    const preview = await ok(admin, "POST", "/api/prices/preview", {
      priceListId: null,
      originBranchId: null,
      governorate: "basra",
      isCenter: true,
      fee: 6000,
    });
    expect(preview.after - preview.before).toBe(preview.shipments * 1000);
    expect(preview.shipments).toBeGreaterThan(0);
    expect(await quote(shop)).toBe(5000);
  });

  test("مصدر الأجرة وقياس الأداء لمن يرى الأسعار، ولا توقف كلفة أكبر من الأجرة شحنة", async () => {
    await setPrice({ governorate: "nineveh", isCenter: false, fee: 2500 });
    const cheap = await create({ governorate: "nineveh", areaId: mosulArea });
    expect(cheap.pricing).toBeNull();
    const seen = await get(admin, cheap.number);
    expect(seen).toMatchObject({
      fee: 2500,
      pricing: { source: "general", origin: -500, destination: 3000 },
    });
  });

  test("الأسعار بيد الإدارة العامة", async () => {
    const price = { governorate: "basra", isCenter: true, fee: 1, effectiveFrom: null };
    const owner = { priceListId: null, originBranchId: null };
    const res = await w.call(najafManager, "POST", "/api/prices", { ...price, ...owner });
    expect(res.statusCode).toBe(403);
    const link = await w.call(najafManager, "POST", `/api/merchants/${shop}/price-list`, {
      priceListId: list,
      reason: "حجم كبير",
    });
    expect(link.statusCode).toBe(403);
  });
});

describe("رحلة الشحنة", () => {
  test("رقم عملية استُعمل لا يصلح لعملية أخرى، وإعادة إرسالها لا تكررها", async () => {
    const { number } = await create();
    const requestId = randomUUID();
    expect((await act(najafOps, number, "warehouse_in", { requestId })).statusCode).toBe(200);
    expect((await act(najafOps, number, "warehouse_in", { requestId })).statusCode).toBe(200);
    const other = await act(najafOps, number, "report_missing", { requestId, note: "بحثنا" });
    expect(other.json().code).toBe("request_reused");
    const events = (await get(najafOps, number)).events.map(({ type }) => type);
    expect(events).toEqual(["create", "warehouse_in"]);
  });

  test("مدير إقليم المصدر يرى شحنته في إقليم آخر ولا يغيّر حالتها ولا يعلن فقدانها", async () => {
    const north = await w.signIn(
      await w.addPerson("region_manager", "region", { regionId: w.north.id }),
    );
    const south = await w.signIn(
      await w.addPerson("region_manager", "region", { regionId: w.south.id }),
    );
    const { number } = await create({ merchantId: mosulShop }, mosulManager);
    const lose = (cookie: string) => act(cookie, number, "declare_lost", { note: "تلفت" });
    expect((await get(south, number)).editable).toBe("address");
    expect((await get(north, number)).editable).toBe("all");
    await w.owner.query(
      "update shipments set status = 'at_warehouse', current_branch_id = $1 where number = $2",
      [w.basra.id, number],
    );
    expect((await get(north, number)).operations).not.toContain("declare_lost");
    expect((await lose(north)).json().code).toBe("other_branch");
    expect((await lose(south)).statusCode).toBe(200);
  });

  test("من النجف إلى زبون في البصرة، ثم تصحيح التسليم", async () => {
    const before = (await ok(admin, "GET", "/api/overview")) as Overview;
    const { number } = await create();
    await toBasra(number);
    expect((await act(basraCourier2, number, "deliver")).json().code).toBe("wrong_status");
    await run(number, [[basraCourier, "go_out"]]);
    expect((await act(basraCourier2, number, "deliver")).json().code).toBe("not_holder");
    await run(number, [
      [basraCourier, "fail_attempt", { reason: "no_answer" }],
      [basraCourier, "fail_attempt", { reason: "phone_off" }],
      [basraOps, "back_to_warehouse"],
      [basraCourier2, "go_out"],
      [basraCourier2, "deliver"],
    ]);
    const done = await get(admin, number);
    expect(done).toMatchObject({ status: "delivered", attempts: 2, holderType: "customer" });
    expect(done.currentBranchName).toBe("البصرة");
    expect(done.events.map((e) => e.type)).toEqual([
      "create",
      "warehouse_in",
      "load_transfer",
      "arrive",
      "go_out",
      "fail_attempt",
      "fail_attempt",
      "back_to_warehouse",
      "go_out",
      "deliver",
    ]);

    const after = (await ok(admin, "GET", "/api/overview")) as Overview;
    expect(after.flow.created - before.flow.created).toBe(1);
    expect(after.flow.outForDelivery - before.flow.outForDelivery).toBe(2);
    expect(after.flow.failed - before.flow.failed).toBe(1);
    expect(after.flow.delivered - before.flow.delivered).toBe(1);
    expect(after.flow.deliveredOfOut - before.flow.deliveredOfOut).toBe(1);
    expect(Number(after.flow.collected) - Number(before.flow.collected)).toBe(50_000);

    const couriers = await ok(basraManager, "GET", `/api/branches/${w.basra.id}/couriers`);
    expect(couriers.map((c: { deliveredToday: number }) => c.deliveredToday).sort()).toEqual([
      0, 1,
    ]);

    expect((await act(basraManager, number, "correct_delivery")).statusCode).toBe(422);
    await run(number, [[basraManager, "correct_delivery", { note: "ضغط تسليم بالغلط" }]]);
    expect(await get(admin, number)).toMatchObject({ status: "out_for_delivery" });
    const corrected = (await ok(admin, "GET", "/api/overview")) as Overview;
    expect(corrected.flow).toMatchObject({
      collected: before.flow.collected,
      delivered: before.flow.delivered,
      deliveredOfOut: before.flow.deliveredOfOut,
      failed: after.flow.failed,
    });
  });

  test("محاولة تعذرت ثم سُلّمت في الخروج نفسه تُحسب مرة، تسليماً لا تعذراً", async () => {
    const before = (await ok(admin, "GET", "/api/overview")) as Overview;
    const { number } = await create();
    await toBasra(number);
    await run(number, [
      [basraCourier, "go_out"],
      [basraCourier, "fail_attempt", { reason: "no_answer" }],
      [basraManager, "force_deliver", { note: "الزبون أكد الاستلام بالهاتف" }],
    ]);
    const { flow } = (await ok(admin, "GET", "/api/overview")) as Overview;
    expect(flow.failed).toBe(before.flow.failed);
    expect(flow.delivered - before.flow.delivered).toBe(1);
    expect(flow.forced - before.flow.forced).toBe(1);
    await run(number, [[basraManager, "correct_delivery", { note: "لم يستلمها" }]]);
    const corrected = (await ok(admin, "GET", "/api/overview")) as Overview;
    expect(corrected.flow.forced).toBe(before.flow.forced);
    expect(corrected.flow.delivered).toBe(before.flow.delivered);
  });

  test("الراجع يعود إلى فرعه ثم إلى التاجر", async () => {
    const { number } = await create();
    await toBasra(number);
    await run(number, [
      [basraCourier, "go_out"],
      [basraCourier, "fail_attempt", { reason: "refused" }],
      [basraOps, "back_to_warehouse"],
    ]);
    await ok(basraManager, "POST", `/api/shipments/${number}/calls`, {
      requestId: randomUUID(),
      party: "customer",
      result: "refused_on_arrival",
      postponedTo: null,
      phone: null,
      note: null,
    });
    await w.loadOnTrip(basraOps, number, {
      from: w.basra,
      to: w.najaf,
      driver: basraCourierPerson,
    });
    await run(number, [[najafOps, "arrive"]]);
    await w.returnToMerchant(najafOps, number, w.najaf);
    const done = await get(admin, number);
    expect(done).toMatchObject({ status: "returned", direction: "return", holderType: "merchant" });
    expect(done.operations).toEqual([]);
  });

  test("التأجيل ضمن ثلاثة أيام فقط", async () => {
    const { number } = await create();
    await toBasra(number);
    await run(number, [[basraCourier, "go_out"]]);
    const day = (n: number) =>
      new Date(Date.now() + n * 86_400_000).toLocaleDateString("en-CA", {
        timeZone: "Asia/Baghdad",
      });
    for (const n of [0, 4]) {
      const res = await act(basraCourier, number, "postpone", { postponedTo: day(n) });
      expect(res.statusCode).toBe(422);
    }
    expect((await act(basraCourier, number, "postpone", { postponedTo: day(3) })).statusCode).toBe(
      200,
    );
  });

  test("عنوان غير واضح: تُقبل بلا أجرة، ولا تُنقل حتى تُحدد المنطقة", async () => {
    const { number, fee } = await create({ areaId: null });
    expect(fee).toBeNull();
    await run(number, [[najafOps, "warehouse_in"]]);
    expect((await loadForBasra(number)).reason).toBe("needs_area");
    expect(await find(najafOps, "needsArea=true")).toContain(number);
    await ok(najafOps, "PATCH", `/api/shipments/${number}`, { areaId: basraArea });
    expect(await get(najafOps, number)).toMatchObject({ fee: 5000, areaName: "العشار" });
    expect((await loadForBasra(number)).ok).toBe(true);
    const late = await w.call(najafOps, "PATCH", `/api/shipments/${number}`, { codAmount: 1 });
    expect(late.statusCode).toBe(409);
  });

  test("المبلغ لا يتغير بعد دخول المخزن", async () => {
    const { number } = await create();
    await ok(najafOps, "PATCH", `/api/shipments/${number}`, { codAmount: 40_000 });
    await run(number, [[najafOps, "warehouse_in"]]);
    const res = await w.call(najafOps, "PATCH", `/api/shipments/${number}`, { codAmount: 1 });
    expect(res.json().code).toBe("not_editable");
    expect((await get(najafOps, number)).codAmount).toBe(40_000);
  });

  test("المنطقة يجب أن تكون من المحافظة نفسها، والوصل لا يتكرر للتاجر", async () => {
    const wrong = await w.call(najafOps, "POST", "/api/shipments", body({ areaId: najafArea }));
    expect(wrong.json().fields.areaId).toBeTruthy();
    await create({ reference: "R-1" });
    const again = await w.call(najafOps, "POST", "/api/shipments", body({ reference: "R-1" }));
    expect(again.statusCode).toBe(409);
    await create({ reference: "R-1", merchantId: listed });
  });
});

describe("إعادة الإرسال لا تكرر العملية", () => {
  test("إنشاء متزامن بالرقم نفسه ينتج شحنة واحدة", async () => {
    const same = body();
    const results = await Promise.all(
      Array.from({ length: 5 }, () => w.call(najafOps, "POST", "/api/shipments", same)),
    );
    expect(results.map((r) => r.statusCode)).toEqual([201, 201, 201, 201, 201]);
    expect(new Set(results.map((r) => r.json().number)).size).toBe(1);
  });

  test("عملية مكررة تُحسب مرة، ورقمها لا يعمل لغيرها", async () => {
    const [a, b] = [await create(), await create()];
    const requestId = randomUUID();
    const twice = await Promise.all(
      [1, 2, 3].map(() => act(najafOps, a.number, "warehouse_in", { requestId })),
    );
    expect(twice.every((r) => r.statusCode === 200)).toBe(true);
    expect((await get(najafOps, a.number)).events).toHaveLength(2);
    for (const [cookie, number] of [
      [najafOps, b.number],
      [najafManager, a.number],
    ] as const) {
      const res = await act(cookie, number, "warehouse_in", { requestId });
      expect(res.json().code).toBe("request_reused");
    }
  });

  test("مندوبان يمسحان الشحنة نفسها: واحد فقط يأخذها", async () => {
    const { number } = await create();
    await toBasra(number);
    const both = await Promise.all([
      act(basraCourier, number, "go_out"),
      act(basraCourier2, number, "go_out"),
    ]);
    expect(both.map((r) => r.statusCode).sort()).toEqual([200, 409]);
  });
});

describe("كل فرع يرى شحناته", () => {
  test("المصدر والوجهة يريانها، وغيرهما لا", async () => {
    const { number } = await create();
    expect((await get(najafManager, number)).number).toBe(number);
    expect((await get(basraManager, number)).number).toBe(number);
    expect((await w.call(mosulManager, "GET", `/api/shipments/${number}`)).statusCode).toBe(404);
    expect((await act(mosulManager, number, "declare_lost", { note: "تجربة" })).statusCode).toBe(
      404,
    );
    expect(await find(mosulManager, `q=${number}`)).toEqual([]);
    expect((await w.call(mosulManager, "GET", `/api/labels?numbers=${number}`)).statusCode).toBe(
      404,
    );
  });

  test("القاعدة تعزل وحدها: فرع آخر، ومن لا دور له، واتصال بلا نطاق", async () => {
    const { number } = await create();
    const actor = (place: Partial<Actor>, role = "branch_manager"): Actor =>
      actorOf(role, basraCourierPerson.id, {
        branchId: w.mosul.id,
        branchRegionId: w.north.id,
        ...place,
      });
    const seen = (a: Actor) =>
      w.db.asActor(a, async (tx) => ({
        numbers: (await tx.select({ n: shipments.number }).from(shipments)).map((s) => s.n),
        events: (await tx.select().from(shipmentEvents)).length,
      }));
    expect((await seen(actor({ branchId: w.basra.id }))).numbers).toContain(number);
    expect((await seen(actor({}))).numbers).not.toContain(number);
    const nothing = { numbers: [], events: 0 };
    const removed = { role: "removed" };
    expect(await seen({ ...actor({ branchId: w.najaf.id }), ...removed })).toEqual(nothing);
    const company = actor({ scope: "company", branchId: null }, "hq_admin");
    expect(await seen({ ...company, ...removed })).toEqual(nothing);
    await expect(w.owner.query("delete from shipment_events")).rejects.toThrow(/append-only/);
  });

  test("القاعدة تعرف الصلاحية لا الفرع وحده: من ينقل لا يغيّر المبلغ، والمحاسب لا يغيّر شيئاً", async () => {
    const { number } = await create();
    const as = (role: string) =>
      actorOf(role, najafCourierPerson.id, { branchId: w.najaf.id, branchRegionId: w.south.id });
    const set = (role: string, values: Partial<typeof shipments.$inferInsert>) =>
      w.db.asActor(as(role), (tx) =>
        tx
          .update(shipments)
          .set(values)
          .where(eq(shipments.number, number))
          .returning({ id: shipments.id }),
      );
    await expect(set("courier", { codAmount: 1 })).rejects.toThrow();
    await expect(set("support", { codAmount: 1 })).rejects.toThrow();
    await expect(set("courier", { fee: 1 })).rejects.toThrow();
    expect(await set("courier", { notes: "عند الباب" })).toHaveLength(1);
    expect(await set("operations", { codAmount: 1000 })).toHaveLength(1);
    // المحاسب شاهد على ما يبقى مع المندوب، ولا يغيّر غيره
    await expect(set("accountant", { notes: "x" })).rejects.toThrow();
    await expect(set("accountant", { status: "delivered" })).rejects.toThrow();
    expect(await set("accountant", { keptAt: new Date() })).toHaveLength(1);
    expect(await set("auditor", { keptAt: new Date() })).toHaveLength(0);
  });

  test("فلتر الإقليم والحالة والفرع الحالي", async () => {
    const { number } = await create();
    const has = async (query: string) =>
      (await find(admin, `${query}&q=${number}`)).includes(number);
    expect(await has(`regionId=${w.south.id}`)).toBe(true);
    expect(await has(`regionId=${w.north.id}`)).toBe(false);
    expect(await has("status=new")).toBe(true);
    expect(await has("status=delivered")).toBe(false);
    expect(await has(`atBranchId=${w.basra.id}`)).toBe(false);
  });

  test("قائمة الفرع: كل ما يمر به مرة واحدة، من أي باب", async () => {
    const inside = await create({ areaId: najafArea, governorate: "najaf" });
    const passing = await create();
    const coming = await create();
    const elsewhere = await create();
    const put = (number: string, column: string) =>
      w.owner.query(`update shipments set ${column} = $1 where number = $2`, [w.mosul.id, number]);
    await put(passing.number, "current_branch_id");
    await put(coming.number, "next_branch_id");
    const seen = await find(mosulManager, "status=new");
    expect(seen).toEqual(expect.arrayContaining([passing.number, coming.number]));
    expect(seen).not.toContain(elsewhere.number);
    // مصدرها ووجهتها ومكانها فرع واحد
    const mine = await find(najafManager, `branchId=${w.najaf.id}`);
    expect(mine.filter((number) => number === inside.number)).toHaveLength(1);
    expect(mine.slice(0, 4)).toEqual(
      [elsewhere, coming, passing, inside].map(({ number }) => number),
    );
    expect(await find(admin, `atBranchId=${w.mosul.id}`)).toContain(passing.number);
    expect(await find(admin, `regionId=${w.north.id}`)).toContain(passing.number);
  });

  test("ملف التاجر يجمع شحناته، ولا يفتحه فرع آخر", async () => {
    const before = await ok(najafManager, "GET", `/api/merchants/${shop}`);
    await create();
    const after = await ok(najafManager, "GET", `/api/merchants/${shop}`);
    expect(after.activity.open - before.activity.open).toBe(1);
    expect((await w.call(mosulManager, "GET", `/api/merchants/${shop}`)).statusCode).toBe(404);
  });

  test("التجار حسب الفرع", async () => {
    const names = async (cookie: string) =>
      (await ok(cookie, "GET", "/api/merchants")).items.map((m: { id: number }) => m.id);
    expect(await names(najafManager)).toEqual([listed, shop]);
    expect(await names(mosulManager)).toEqual([mosulShop]);
    const url = `/api/merchants/${listed}`;
    expect((await w.call(najafManager, "PATCH", url, { isActive: false })).statusCode).toBe(422);
    await ok(najafManager, "PATCH", url, { isActive: false, stopReason: "ديون" });
    const stopped = await w.call(najafOps, "POST", "/api/shipments", body({ merchantId: listed }));
    expect(stopped.json().fields.merchantId).toBe("التاجر متوقف");
    await ok(najafManager, "PATCH", url, { isActive: true });
    const [again] = (await ok(najafManager, "GET", "/api/merchants")).items;
    expect(again).toMatchObject({ isActive: true, stopReason: null });
    const other = await w.call(najafOps, "POST", "/api/shipments", body({ merchantId: mosulShop }));
    expect(other.json().fields.merchantId).toBeTruthy();
  });
});

describe("البحث والهاتف والملصق", () => {
  // بطؤه لا يظهر إلا في شركة كبيرة: طريق واحد بلا فهرس يقرأ ملايين الشحنات مع كل بحث
  test("البحث يقرأ ما وجده وحده", async () => {
    const [one] = await w.db.asSystem((tx) => tx.select().from(shipments).limit(1));
    if (!one) throw new Error("no shipment yet");
    const admin = actorOf("hq_admin", randomUUID(), { scope: "company" });
    const search = (q: string) =>
      w.db.asActor(admin, (tx) =>
        rowsRead(tx, "shipments", () =>
          tx.execute(matching(admin, q, { depth: 20, before: undefined })),
        ),
      );
    expect(await search(one.number)).toBe(1);
    expect(await search("9999999990")).toBe(0);
  });

  test("المتأخرة في الشركة كلها تُقرأ من المفتوحة وحدها، لا مما انتهى", async () => {
    const { number } = await create();
    await w.owner.query("update shipments set status = 'cancelled' where number = $1", [number]);
    await w.owner.query("analyze shipments");
    await w.db.asSystem(async (tx) => {
      // القاعدة تقرأ طرف فهرس الوقت وهي تختار طريقها، فصف واحد فوق المفتوح
      const open = (await tx.$count(shipments, IS_OPEN)) + 1;
      expect(open).toBeLessThan(await tx.$count(shipments));
      // في شركة كبيرة لا يُرتب كل المفتوح لأجل صفحة، فيُمنع الترتيب هنا أيضاً
      await tx.execute(sql`set local enable_sort = off`);
      const latest = () => tx.select().from(shipments).where(IS_LATE).orderBy(desc(shipments.id));
      expect(await rowsRead(tx, "shipments", () => latest().limit(20))).toBeLessThanOrEqual(open);
    });
  });

  test("بالرقم والوصل والهاتف واسم التاجر، بأي كتابة", async () => {
    const { number } = await create({
      reference: "ABC-77",
      recipientPhone: "07709998877",
      merchantId: listed,
    });
    const arabic = number.replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)] ?? d);
    for (const q of [number, arabic, "ABC-77", "+964 770 999 8877", "دار الأناقة", "50%"]) {
      expect(await find(basraManager, `q=${encodeURIComponent(q)}`)).toContain(number);
    }
    expect(await find(basraManager, `q=${encodeURIComponent("%%")}`)).toEqual([]);
  });

  test("الهاتف مخفي، وكشفه يُسجل باسم صاحبه", async () => {
    const { number } = await create();
    const page = await w.call(najafOps, "GET", `/api/shipments/${number}`);
    expect(page.body).not.toContain("07701234567");
    expect(page.json().recipientPhone).toBe("0770•••4567");
    const shown = await ok(najafOps, "POST", `/api/shipments/${number}/phones`);
    expect(shown.phone).toBe("07701234567");
    const log = (await ok(najafManager, "GET", "/api/audit?group=shipment")).items;
    expect(log[0]).toMatchObject({ action: "shipment.phone_revealed", entityLabel: number });
  });

  test("شحنة صارت في إقليم آخر: كشفها في سجل إقليم من كشفه أو فرعه", async () => {
    const { number } = await create();
    await w.owner.query("update shipments set current_branch_id = $2 where number = $1", [
      ...[number, w.mosul.id],
    ]);
    const region = { regionId: w.south.id };
    const manager = await w.signIn(await w.addPerson("region_manager", "region", region));
    await ok(manager, "POST", `/api/shipments/${number}/phones`);
    await ok(najafOps, "POST", `/api/shipments/${number}/phones`);
    const { rows } = await w.owner.query(
      `select region_id, branch_id from audit_log
       where action = 'shipment.phone_revealed' and entity_id = $1 order by id`,
      [number],
    );
    expect(rows).toEqual([
      { region_id: w.south.id, branch_id: null },
      { region_id: null, branch_id: w.najaf.id },
    ]);
  });

  test("القائمة على دفعات بلا تكرار", async () => {
    const earlier = await find(mosulManager, `merchantId=${mosulShop}`);
    await Promise.all(
      Array.from({ length: 55 }, () =>
        create({ merchantId: mosulShop, areaId: mosulArea, governorate: "nineveh" }, mosulManager),
      ),
    );
    const seen: string[] = [];
    let cursor: number | null = null;
    do {
      const url: string = `/api/shipments?merchantId=${mosulShop}${cursor ? `&cursor=${cursor}` : ""}`;
      const page: ShipmentList = await ok(mosulManager, "GET", url);
      seen.push(...page.items.map((s) => s.number));
      cursor = page.nextCursor;
    } while (cursor);
    expect(new Set(seen).size).toBe(earlier.length + 55);
    expect(seen).toHaveLength(earlier.length + 55);
  });
});

describe("المحطات", () => {
  test("مدير الفرع يضيف محطة لفرعه فقط، والموظف يُربط بمحطة من فرعه", async () => {
    const station = (branchId: number) => ({
      branchId,
      name: "نقطة السوق",
      kind: "hub",
      address: "",
    });
    const { id } = await ok(najafManager, "POST", "/api/stations", station(w.najaf.id));
    const other = await w.call(najafManager, "POST", "/api/stations", station(w.mosul.id));
    expect(other.statusCode).toBe(422);
    const place = (branchId: number) => ({
      placement: { role: "courier", scope: "branch", regionId: null, branchId, stationId: id },
    });
    const url = `/api/users/${najafCourierPerson.id}`;
    expect((await ok(admin, "PATCH", url, place(w.najaf.id))).stationName).toBe("نقطة السوق");
    const wrong = await w.call(admin, "PATCH", url, place(w.basra.id));
    expect(wrong.statusCode).toBe(422);
    const [seen] = await ok(najafManager, "GET", "/api/stations");
    expect(seen).toMatchObject({ name: "نقطة السوق", staffCount: 1, shipmentCount: 0 });
    expect(await ok(mosulManager, "GET", "/api/stations")).toEqual([]);
  });
});

test("متجر تاجره في فرع آخر: رسالة على الحقل لمن لا يعمل هناك، وفرعه والإدارة يضيفان له", async () => {
  const merchant = await ok(admin, "POST", "/api/merchants", {
    ...{ name: "تاجر بمتجرين", phone: "07804444444", branchId: w.najaf.id },
    ...{ address: null, goodsType: null, allowOpen: false },
  });
  const inBasra = { name: "متجر البصرة", branchId: w.basra.id, address: null };
  const store = await ok(admin, "POST", `/api/merchants/${merchant.id}/stores`, inBasra);
  const sent = { merchantId: merchant.id, storeId: store.id };
  const add = (cookie: string, over: object) =>
    w.call(cookie, "POST", "/api/shipments", body({ ...sent, ...over }));

  const refused = await add(najafOps, {});
  expect(refused.statusCode).toBe(422);
  expect(refused.json().fields).toHaveProperty("storeId");
  const asked = { ...sent, areaId: basraArea };
  expect((await w.call(najafOps, "POST", "/api/quotes", asked)).statusCode).toBe(422);
  expect((await add(basraOps, {})).statusCode).toBe(201);
  expect((await add(admin, {})).statusCode).toBe(201);

  // توقف المتجر، فتخرج شحناته من فرع التاجر. فرع البصرة لا يضيفها
  await ok(admin, "PATCH", `/api/stores/${store.id}`, { isActive: false });
  const late = await add(basraOps, { storeId: null });
  expect(late.statusCode).toBe(422);
  expect(late.json().fields).toHaveProperty("merchantId");
});
