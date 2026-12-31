import { randomUUID } from "node:crypto";
import { MOST_PARCELS, type OwnShipment, type Shipment } from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { createMerchantWork, type MerchantWork } from "../../../test/merchant-work.ts";
import { resetMoney } from "../../../test/money.ts";

/** طرد يزيد على طلب محفوظ، من لوحتنا ومن بوابة التاجر. القواعد في docs/decisions.md */

let w: BranchWork;
let m: MerchantWork;
let staff: string;
const FEE = 5000;

beforeAll(async () => {
  w = await createBranchWork();
  m = await createMerchantWork(w);
  staff = w.cookies.najafStore;
});
beforeEach(async () => {
  await resetMoney(w);
  await w.must(w.cookies.admin, "PUT", "/api/work-rules", {
    ...{ branchId: null, daysOff: null, rules: { courierCommission: 700 } },
  });
});
afterAll(() => w.close());

const parcel = (codAmount: number, over: object = {}) => ({
  ...{ requestId: randomUUID(), codAmount, declaredValue: null, pieces: 1 },
  ...{ description: "عباءة", ...over },
});
const add = (number: string, codAmount: number, over: object = {}, cookie = staff) =>
  w.call(cookie, "POST", `/api/shipments/${number}/parcels`, parcel(codAmount, over));
const added = async (number: string, codAmount: number): Promise<Shipment> => {
  const res = await add(number, codAmount);
  expect(res.statusCode, res.body).toBe(201);
  return res.json();
};
const own = (number: string, codAmount: number, by = m.owner) =>
  by.call("POST", `shipments/${number}/parcels`, parcel(codAmount));
const order = (amounts: number[], over: object = {}) =>
  m.create({
    ...{ codAmount: amounts[0], reference: `ط-${randomUUID().slice(0, 8)}`, ...over },
    moreParcels: amounts
      .slice(1)
      .map((codAmount) => ({ codAmount, declaredValue: null, pieces: 1, description: null })),
  });
const feesOf = async (first: string) => {
  const one = await w.get(first);
  const rest = await Promise.all(one.siblings.map(({ number }) => w.get(number)));
  return [one, ...rest].map(({ fee }) => fee);
};

describe("من لوحتنا", () => {
  test("شحنة وحدها تصير طلباً: زبون واحد، ووصل واحد، وأجرة واحدة", async () => {
    const number = await order([45_000]);
    const two = await added(number, 20_000);
    const one = await w.get(number);
    expect(one).toMatchObject({ parcel: { order: number, no: 1, of: 2 }, fee: FEE });
    expect(two).toMatchObject({
      ...{ codAmount: 20_000, fee: 0, description: "عباءة", reference: one.reference },
      ...{ recipientName: one.recipientName, areaId: one.areaId, address: one.address },
      ...{ parcel: { order: number, no: 2, of: 2 }, siblings: [{ number, no: 1 }] },
    });
    expect(one.events.at(-1)).toMatchObject({ type: "edit", note: "أُضيف الطرد 2 إلى الطلب" });
    expect(await m.logged("shipment.parcel_added")).toBe(1);
  });

  test("الأجرة على أكبرها مبلغاً ولا تتغير بسعر جديد", async () => {
    const number = await order([10_000, 15_000]);
    // كأنه سعر جديد أُعلن للتجار وجاء يومه
    const price = (fee: number) =>
      w.owner.query("update prices set fee = $1 where governorate = 'basra'", [fee]);
    await price(9000);
    const three = await added(number, 60_000);
    await price(FEE);
    expect(await feesOf(number)).toEqual([0, 0, FEE]);
    expect(three.parcel).toEqual({ order: number, no: 3, of: 3 });
  });

  test("عمولة واحدة للزيارة كما لو كُتبت معاً", async () => {
    const number = await order([10_000]);
    const { number: two } = await added(number, 20_000);
    await w.owner.query(
      `update shipments set status = 'at_warehouse', holder_type = 'branch', current_branch_id = $1
       where number = any($2)`,
      [w.basra.id, [number, two]],
    );
    await w.goOut(w.people.courier, number, two);
    await w.accept(w.people.courier);
    for (const [one, collected] of [
      [number, 10_000],
      [two, 20_000],
    ] as const) {
      const res = await w.act(w.cookies.courier, one, "deliver", { collected });
      expect(res.statusCode, res.body).toBe(200);
    }
    const { rows } = await w.owner.query(
      `select sum(amount)::int as amount, sum(commission)::int as commission from merchant_dues d
       join shipments s on s.id = d.shipment_id where s.number = any($1) and void_at is null`,
      [[number, two]],
    );
    expect(rows).toEqual([{ amount: 30_000 - FEE, commission: 700 }]);
  });

  test("الإرسال مرتين طرد واحد، وإضافتان معاً طردان برقمين", async () => {
    const number = await order([10_000]);
    const same = parcel(5000);
    const send = () => w.call(staff, "POST", `/api/shipments/${number}/parcels`, same);
    const [a, b] = await Promise.all([send(), send()]);
    expect(a.json().number).toBe(b.json().number);
    const both = await Promise.all([add(number, 6000), add(a.json().number, 7000)]);
    expect(both.map(({ statusCode }) => statusCode)).toEqual([201, 201]);
    const { siblings, parcel: place } = await w.get(number);
    expect(siblings.map(({ no }) => no)).toEqual([2, 3, 4]);
    expect(place?.of).toBe(4);
  });

  test("بعد الاستلام، أو والمندوب يعدّه، أو بعد عشرة: يُرفض بسببه ولا يتغير شيء", async () => {
    const number = await order([10_000, 20_000]);
    const second = (await w.get(number)).siblings[0]?.number ?? "";
    const courier = await w.signIn(w.people.najafDriver);
    const { id } = await w.must<{ id: number }>(courier, "POST", "/api/handovers", {
      ...{ merchantId: w.shop, storeId: null },
    });
    await w.must(courier, "POST", `/api/handovers/${id}/items`, { code: number });
    expect((await add(second, 5000)).json().code).toBe("in_handover");
    await w.owner.query("delete from handover_items where handover_id = $1", [id]);
    await m.put(second, "status = 'picked_up'");
    const late = await add(number, 5000);
    expect(late.statusCode).toBe(409);
    expect(late.json()).toMatchObject({
      code: "order_closed",
      message: "استلمنا الطرد 2 من هذا الطلب، فلا يزيد عليه طرد. أضف الجديد وحده، وله أجرته",
    });
    expect((await w.get(number)).parcel?.of).toBe(2);
    const full = await order(Array(MOST_PARCELS).fill(5000));
    expect((await add(full, 5000)).json().message).toBe("الطلب 10 طرود أو أقل");
    const gone = await order([10_000]);
    await m.owner.must("POST", `shipments/${gone}/cancel`);
    expect((await add(gone, 5000)).json().code).toBe("order_closed");
  });

  test("فرع آخر لا يراها أو لا يضيف إليها، ومن يقرأ وحده لا يضيف", async () => {
    const number = await order([10_000]);
    expect((await add(number, 5000, {}, w.cookies.mosulManager)).statusCode).toBe(404);
    expect((await add(number, 5000, {}, w.cookies.store)).statusCode).not.toBe(201);
    expect((await add(number, 5000, {}, w.cookies.courier)).statusCode).toBe(403);
    expect((await w.get(number)).parcel).toBeNull();
  });
});

describe("من بوابة التاجر", () => {
  test("يضيفه وهو عنده، والمطبوع قبله يُطبع من جديد لأن العدد عليه تغيّر", async () => {
    const number = await order([45_000]);
    await m.owner.must("POST", "labels/printed", { numbers: [number] });
    await m.owner.must("POST", "hold-back", { numbers: [number], isHeldBack: true });
    const res = await own(number, 60_000);
    expect(res.statusCode, res.body).toBe(201);
    const two: OwnShipment = res.json();
    expect(two).toMatchObject({
      ...{ fee: FEE, isPrinted: false, isHeldBack: true, parcel: { no: 2, of: 2 } },
      siblings: [{ number, fee: 0 }],
    });
    const one = await m.open(number);
    expect(one.isPrinted).toBe(false);
    expect(one.steps.map(({ title }) => title)).toContain("أُضيف طرد إلى الطلب");
  });

  test("بعد أن استلمناه يُرفض، ولا يصل إليه تاجر آخر ولا من لا يكتب الطلبات", async () => {
    const number = await order([10_000]);
    expect((await own(number, 5000, m.stranger)).statusCode).toBe(404);
    const viewer = await m.hire("viewer");
    expect((await own(number, 5000, viewer.device)).statusCode).toBe(403);
    // المدفوع بلا قيمة، كما في أول طرد
    expect((await own(number, 0)).statusCode).toBe(422);
    await m.put(number, "status = 'at_warehouse'");
    const late = await own(number, 5000);
    expect(late.statusCode).toBe(409);
    expect(late.json().message).toBe(
      "استلمنا هذا الطلب، فلا يزيد عليه طرد. أضف الجديد وحده، وله أجرته",
    );
  });

  test("ملصق جاهز لا عدد عليه، فلا يُطلب طبعه ثانية", async () => {
    const [labelNumber = ""] = (
      await m.owner.must<{ numbers: string[] }>("POST", "blank-labels", {
        ...{ requestId: randomUUID(), storeId: null, count: 1 },
      })
    ).numbers;
    await m.owner.must("POST", "blank-labels/shipments", m.body({ labelNumber }));
    expect((await own(labelNumber, 5000)).statusCode).toBe(201);
    expect((await m.open(labelNumber)).isPrinted).toBe(true);
  });
});
