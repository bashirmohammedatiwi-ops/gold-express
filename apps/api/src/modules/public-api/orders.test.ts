/** طلب في عدة طرود من نظام التاجر: بالمفتاح الحقيقي، وبالتجريبي على القواعد نفسها */
import type {
  ApiErrorBody,
  ApiEvents,
  ApiOrder,
  ApiShipment,
  NewKey,
  Shipment,
} from "@dahab/shared";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { type ApiWorld, createApiWorld } from "../../../test/api-world.ts";
import type { BranchWork } from "../../../test/branch-work.ts";

let a: ApiWorld;
let b: BranchWork;
let live: NewKey;
let trial: NewKey;
beforeAll(async () => {
  a = await createApiWorld();
  ({ b } = a);
  live = await a.newKey();
  trial = await a.newKey({ mode: "test" });
});
afterAll(() => b.close());

const PARCELS = [
  { cod_amount: 20_000, description: "قميص" },
  { cod_amount: 90_000, pieces: 2 },
  { cod_amount: 0, declared_value: 30_000 },
];
const body = (over: object = {}) => {
  const { cod_amount: _, ...shared } = a.order();
  return { ...shared, parcels: PARCELS, ...over };
};
const send = (over: object = {}, key = live) =>
  a.call<ApiOrder & ApiErrorBody>("POST", "orders", body(over), key.secret);
const make = async (over: object = {}, key = live) => {
  const { status, body: made } = await send(over, key);
  expect(status).toBe(201);
  return made;
};
const read = async (number: string, key = live) =>
  (await a.call<ApiOrder & ApiErrorBody>("GET", `orders/${number}`, undefined, key.secret)).body;
const on = async (
  number: string,
  path: string,
  payload: object | undefined,
  key: NewKey,
  method: "POST" | "PATCH" = "POST",
) =>
  (await a.call<ApiShipment & ApiErrorBody>(method, `${path}/${number}`, payload, key.secret)).body;
const cancel = (number: string, key: NewKey) =>
  a.call<ApiShipment>("POST", `shipments/${number}/cancel`, {}, key.secret);
const codes = ({ warnings }: ApiOrder) => warnings.map(({ code }) => code);
const feesOf = ({ parcels }: ApiOrder) => parcels.map(({ fee }) => fee);
const numbersOf = ({ parcels }: ApiOrder) => parcels.map(({ number }) => number);
const at = (order: ApiOrder, parcel: number) => numbersOf(order)[parcel - 1] ?? "";

describe.each(["live", "test"] as const)("بالمفتاح %s", (mode) => {
  const key = () => (mode === "live" ? live : trial);

  test("كل طرد برقمه ومبلغه، والأجرة مرة واحدة على أكبرها، ويجمعها رقم أول طرد", async () => {
    const order = await make({}, key());
    expect(order).toMatchObject({ fee: 5000, cod_amount: 110_000, warnings: [] });
    expect(order.number).toBe(at(order, 1));
    expect(new Set(numbersOf(order)).size).toBe(3);
    expect(feesOf(order)).toEqual([0, 5000, 0]);
    expect(order.parcels.map(({ order: place }) => place)).toEqual(
      [1, 2, 3].map((parcel) => ({ number: order.number, parcel, parcels: 3 })),
    );
    expect(order.parcels.map(({ cod_amount: cod }) => cod)).toEqual([20_000, 90_000, 0]);
    expect(order.parcels.map(({ pieces }) => pieces)).toEqual([1, 2, 1]);
    expect(order.parcels.every(({ reference }) => reference === order.reference)).toBe(true);
    // يُقرأ برقم أي طرد
    expect(await read(at(order, 3), key())).toEqual(order);
  });

  test("إرساله مرتين طلب واحد، ولو معاً", async () => {
    const one = body();
    const sent = await Promise.all(
      [1, 2, 3].map(() => a.call<ApiOrder>("POST", "orders", one, key().secret)),
    );
    expect(sent.map(({ status }) => status).sort()).toEqual([200, 200, 201]);
    expect(new Set(sent.map(({ body: made }) => made.number)).size).toBe(1);
    const again = await a.call<ApiOrder>("POST", "orders", one, key().secret);
    expect([again.status, codes(again.body)]).toEqual([200, ["already_exists"]]);
    expect(again.body.parcels).toHaveLength(3);
  });

  test("رقم الطلب لا يكون لشحنة وحدها ولطلب في عدة طرود", async () => {
    const order = await make({}, key());
    const alone = await a.call<ApiShipment>(
      "POST",
      "shipments",
      a.order({ reference: order.reference }),
      key().secret,
    );
    // من يرسل بالطريق القديم يعود له أول طرد، كما يعود له ما أرسله من قبل
    expect([alone.status, alone.body.number]).toEqual([200, order.number]);
    const other = await send({ reference: order.reference, parcels: PARCELS.slice(1) }, key());
    expect([other.status, other.body.error.code]).toEqual([409, "reference_used"]);
    const { body: single } = await a.call<ApiShipment>(
      ...(["POST", "shipments", a.order(), key().secret] as const),
    );
    const clash = await send({ reference: single.reference }, key());
    expect([clash.status, clash.body.error.code]).toEqual([409, "reference_used"]);
  });

  test("كل خطأ باسم حقله، ولو كان في طرد", async () => {
    const refused = async (parcels: unknown) => {
      const { status, body: said } = await send({ parcels }, key());
      return [status, said.error.code, said.error.fields[0]?.field];
    };
    const good = { cod_amount: 10_000 };
    expect(await refused([good])).toEqual([422, "parcel_count", "parcels"]);
    expect(await refused(Array(11).fill(good))).toEqual([422, "parcel_count", "parcels"]);
    expect(await refused(undefined)).toEqual([422, "required", "parcels"]);
    expect(await refused([good, { cod_amount: 45 }])).toEqual([
      ...[422, "invalid_amount", "parcels.1.cod_amount"],
    ]);
    expect(await refused([good, { cod_amount: 0 }])).toEqual([
      ...[422, "declared_value_required", "parcels.1.declared_value"],
    ]);
    expect(await refused([good, {}])).toEqual([422, "required", "parcels.1.cod_amount"]);
  });

  test("حقل لا نعرفه في الطلب أو في طرده يُنبَّه إليه", async () => {
    expect(codes(await make({ colour: "أحمر" }, key()))).toEqual(["unknown_fields"]);
    const inParcel = PARCELS.map((parcel) => ({ ...parcel, weight: 3 }));
    expect(codes(await make({ parcels: inParcel }, key()))).toEqual(["unknown_fields"]);
  });

  test("إلغاء الطرد الذي عليه الأجرة ينقلها إلى غيره، والمجموع بلا الملغى", async () => {
    const order = await make({}, key());
    await cancel(at(order, 2), key());
    const now = await read(order.number, key());
    expect(feesOf(now)).toEqual([5000, 0, 0]);
    expect(now).toMatchObject({ fee: 5000, cod_amount: 20_000 });
  });

  test("تغيير الزبون أو منطقته من أي طرد يتغير في كلها، والمبلغ لطرده", async () => {
    const order = await make({}, key());
    const patch = { address: "الزبير، قرب السوق", area: "الزبير", phone2: "07709998877" };
    await on(at(order, 1), "shipments", { ...patch, cod_amount: 25_000 }, key(), "PATCH");
    const now = await read(order.number, key());
    for (const parcel of now.parcels) {
      expect(parcel).toMatchObject({ address: patch.address, phone2: patch.phone2 });
      expect(parcel.area?.id).toBe(b.areas.zubair);
    }
    expect(feesOf(now)).toEqual([0, 5000, 0]);
    expect(now.parcels.map(({ cod_amount: cod }) => cod)).toEqual([25_000, 90_000, 0]);
  });

  test("شحنة أُرسلت وحدها ليست طلباً، وorder فيها null", async () => {
    const { body: single } = await a.call<ApiShipment>(
      "POST",
      "shipments",
      a.order(),
      key().secret,
    );
    expect(single.order).toBeNull();
    const { status, body: said } = await a.call<ApiErrorBody>(
      ...(["GET", `orders/${single.number}`, undefined, key().secret] as const),
    );
    expect([status, said.error.code]).toEqual([404, "not_an_order"]);
  });

  test("ملصقات الطلب كله في ملف واحد", async () => {
    const order = await make({}, key());
    const { res } = await a.call(
      ...(["GET", `labels?numbers=${numbersOf(order).join()}`, undefined, key().secret] as const),
    );
    expect(res.headers["content-type"]).toBe("application/pdf");
  });
});

describe("في عملنا", () => {
  test("شحنات عادية من الربط، وأجرتها مرة واحدة على أول ما يُسلَّم، والإشعار يقول أي طرد", async () => {
    const order = await make();
    const ours = await b.must<Shipment>(b.cookies.admin, "GET", `/api/shipments/${at(order, 1)}`);
    expect(ours.siblings.map(({ number }) => number)).toEqual(numbersOf(order).slice(1));
    await b.owner.query(
      `update shipments set status = 'at_warehouse', holder_type = 'branch', current_branch_id = $1
       where number = any($2)`,
      [b.basra.id, numbersOf(order)],
    );
    await b.goOut(b.people.courier, ...numbersOf(order));
    await b.accept(b.people.courier);
    await b.mustAct(b.cookies.courier, at(order, 1), "deliver");
    const now = await read(order.number);
    expect(feesOf(now)).toEqual([5000, 0, 0]);
    expect(now.fee).toBe(5000);
    await a.settled();
    const { body: events } = await a.call<ApiEvents>("GET", "events", undefined, live.secret);
    const told = events.items.findLast(({ type }) => type === "shipment.delivered");
    expect(told?.data).toMatchObject({
      ...{ number: at(order, 1), order: { number: order.number, parcel: 1, parcels: 3 } },
    });
  });

  test("كلها أو لا شيء: طرد لا يُقبل يوقف الطلب كله", async () => {
    const before = await b.owner.query("select count(*) from shipments");
    const { status } = await send({ area_id: b.areas.mosul });
    expect(status).toBe(422);
    expect((await b.owner.query("select count(*) from shipments")).rows).toEqual(before.rows);
  });

  test("كل طرد يُعد شحنة في عدد اليوم", async () => {
    const count = async () =>
      (
        await b.owner.query("select created_that_day n from merchant_keys where member_id = $1", [
          live.key.id,
        ])
      ).rows[0].n;
    const before = await count();
    await make();
    expect(await count()).toBe(before + 3);
  });
});

describe("بالمفتاح التجريبي", () => {
  const move = (number: string, step: string) =>
    on(`${number}/move`, "test/shipments", { step }, trial);

  test("الأجرة على أول ما يُسلَّم، وما رجع قبل غيره ينقلها، والإشعار يقول أي طرد", async () => {
    const order = await make({}, trial);
    for (const step of ["picked_up", "arrived", "out_for_delivery", "delivered"]) {
      await move(at(order, 1), step);
    }
    expect(feesOf(await read(order.number, trial))).toEqual([5000, 0, 0]);
    for (const step of ["picked_up", "arrived", "returning", "returned"]) {
      await move(at(order, 2), step);
    }
    expect(await read(order.number, trial)).toMatchObject({ fee: 5000 });
    await a.settled();
    const { body: events } = await a.call<ApiEvents>("GET", "events", undefined, trial.secret);
    expect(events.items.at(-1)?.data).toMatchObject({
      ...{ status: "returned", order: { number: order.number, parcel: 2, parcels: 3 } },
    });
  });

  test("صفحة الزبون تقول أي طرد هو وأين بقيته", async () => {
    const order = await make({}, trial);
    await move(at(order, 1), "picked_up");
    const { body: page } = await b.app
      .inject({ method: "GET", url: `/api/track/${at(order, 2)}` })
      .then((res) => ({ body: res.json() }));
    expect(page.parcel).toEqual({ no: 2, of: 3 });
    expect(page.siblings.map(({ no }: { no: number }) => no)).toEqual([1, 3]);
  });
});
