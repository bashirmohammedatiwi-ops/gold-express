import { randomUUID } from "node:crypto";
import type { OwnHandoverWork, OwnParcel, OwnPickupPlace } from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import type { Device } from "../../../test/merchant-app.ts";
import { createMerchantWork, type MerchantWork } from "../../../test/merchant-work.ts";

let b: BranchWork;
let m: MerchantWork;
let courier: string;
let packing: Device;
let viewer: Device;

const mark = (numbers: string[], by = m.owner) => by.call("POST", "labels/printed", { numbers });
const holdBack = (numbers: string[], isHeldBack = true, by = m.owner) =>
  by.call("POST", "hold-back", { numbers, isHeldBack });
const only = async (by = m.owner): Promise<OwnPickupPlace | undefined> =>
  (await by.must<OwnHandoverWork>("GET", "handover-work")).places[0];
const nextOf = async (number: string, by = m.owner) =>
  (await m.open(number, by)).next?.step ?? null;
const askCourier = async () => {
  const time = (await only())?.times[0];
  return m.owner.must<{ id: number }>("POST", "pickups", {
    ...{ requestId: randomUUID(), storeId: null, note: null, day: time?.day, part: time?.part },
  });
};
const startCount = async () =>
  (
    await b.must<{ id: number }>(courier, "POST", "/api/handovers", {
      ...{ merchantId: b.shop, storeId: null },
    })
  ).id;
const take = (id: number, code: string) =>
  b.call(courier, "POST", `/api/handovers/${id}/items`, { code });

beforeAll(async () => {
  b = await createBranchWork();
  m = await createMerchantWork(b);
  courier = await b.signIn(b.people.najafDriver);
  packing = (await m.hire("packing")).device;
  viewer = (await m.hire("viewer")).device;
});
beforeEach(async () => {
  await b.owner.query("delete from handover_items");
  await b.owner.query("delete from pickups");
  await b.owner.query("delete from handovers");
  await b.owner.query("update shipments set status = 'cancelled' where status <> 'cancelled'");
});
afterAll(async () => {
  vi.restoreAllMocks();
  await b.close();
});

describe("المكان وما يفعله التاجر بعده", () => {
  test("من يده إلى يد الزبون: كل خطوة بمكانها، وكل عدد يفتح ما يعدّه", async () => {
    const number = await m.create();
    expect(await m.open(number)).toMatchObject({
      ...{ place: "yours", placeText: "عندك", isPrinted: false, isHeldBack: false },
      next: { step: "print", text: "اطبع الملصق" },
    });
    expect(await m.counts()).toMatchObject({ yours: 1, company: 0, courier: 0, unprinted: 1 });
    expect(await m.numbers("mark=unprinted")).toEqual([number]);

    expect((await mark([number])).statusCode).toBe(200);
    expect(await nextOf(number)).toBe("ask_courier");
    expect((await only())?.unprinted).toBe(0);
    await askCourier();
    expect(await nextOf(number)).toBe(null);

    const file = await startCount();
    await take(file, number);
    expect(await nextOf(number)).toBe(null);
    await b.must(courier, "POST", `/api/handovers/${file}/send`, {});
    expect(await nextOf(number)).toBe("confirm_count");
    // المطّلع يرى المكان نفسه، ولا عمل له
    expect(await m.open(number, viewer)).toMatchObject({ place: "yours", next: null });
    await m.owner.must("POST", `handovers/${file}/answer`, { agrees: true, count: 1, flaws: [] });
    expect(await m.open(number)).toMatchObject({ place: "company", next: null, isPrinted: false });

    await m.put(number, "status = 'out_for_delivery', holder_type = 'courier'");
    expect(await m.numbers("place=courier")).toEqual([number]);
    await m.put(number, "status = 'delivered', status_changed_at = now()");
    expect(await m.open(number)).toMatchObject({ place: "arrived", placeText: "وصل" });
    expect(await m.counts()).toMatchObject({ courier: 0, deliveredToday: 1, running: 0 });
    expect(await m.numbers("place=arrived&mark=today")).toEqual([number]);
    await m.put(number, "status_changed_at = now() - interval '2 days'");
    expect(await m.numbers("place=arrived&mark=today")).toEqual([]);
    expect(await m.numbers("place=arrived")).toContain(number);
  });

  test("الراجع خارج الأربعة أينما كان، والملغى والمفقود انتهيا", async () => {
    const back = await m.create();
    await m.put(back, "status = 'out_for_delivery', return_decided_at = now()");
    expect(await m.open(back)).toMatchObject({ place: "back", next: null });
    await m.put(back, "status = 'at_warehouse', direction = 'return'");
    expect(await nextOf(back)).toBe("collect");
    await m.put(back, `current_branch_id = ${b.basra.id}`);
    expect(await nextOf(back)).toBe(null);
    expect(await m.numbers("place=back")).toEqual([back]);
    expect(await m.counts()).toMatchObject({ returning: 1, company: 0, courier: 0 });

    const [cancelled, lost] = [await m.create(), await m.create()];
    await m.owner.must("POST", `shipments/${cancelled}/cancel`);
    await m.put(lost, "status = 'lost'");
    await m.put(back, "status = 'returned'");
    for (const number of [cancelled, lost, back]) {
      expect(await m.open(number)).toMatchObject({ place: "ended", next: null });
    }
    expect((await m.numbers("place=ended")).slice(0, 3)).toEqual([lost, cancelled, back]);
  });

  test("ما ينتظره يسبق كل خطوة، ولمن يستطيعه وحده", async () => {
    const number = await m.create();
    await m.put(
      number,
      `status = 'out_for_delivery', failure_reason = 'wrong_number', attempt_failed_at = now()`,
    );
    expect(await nextOf(number)).toBe("fix_phone");
    expect(await nextOf(number, packing)).toBe(null);
  });

  test("المتجر والمحافظة وأيام الإضافة تضيّق القائمة والبحث معاً", async () => {
    const old = await m.create();
    // كل ما قبلها قديم مثلها: رقم الشحنة ووقتها يكبران معاً
    await b.owner.query("update shipments set created_at = now() - interval '10 days'");
    const here = await m.create({ recipientName: "سارة كريم" });
    const mosul = await m.create({ governorate: "nineveh", areaId: b.areas.mosul });
    const day = (ago: number) =>
      new Date(Date.now() + 3 * 3_600_000 - ago * 86_400_000).toISOString().slice(0, 10);
    expect(await m.numbers("place=yours&governorate=nineveh")).toEqual([mosul]);
    expect(await m.numbers(`place=yours&from=${day(0)}`)).toEqual([mosul, here]);
    expect(await m.numbers(`place=yours&from=${day(12)}&to=${day(8)}`)).toEqual([old]);
    expect(await m.numbers(`q=${encodeURIComponent("سارة")}&governorate=nineveh`)).toEqual([]);
    expect(await m.numbers("place=yours&storeId=999999")).toEqual([]);
    expect(await m.numbers("place=yours", m.stranger)).toEqual([]);
  });
});

describe("ما يبقى عنده", () => {
  test("لا يدخل عدد المندوب ولا قائمته ولا طباعة الكل، ولا يمسحه حتى يعيده صاحبه", async () => {
    const [stays, goes] = [await m.create(), await m.create()];
    await askCourier();
    expect((await holdBack([stays], true, packing)).statusCode).toBe(200);
    expect(await m.open(stays)).toMatchObject({
      ...{ place: "yours", isHeldBack: true, title: "أبقيتها عندك" },
      next: { step: "release" },
    });
    expect(await only()).toMatchObject({ ready: 1, heldBack: 1, unprinted: 1 });
    expect(await m.counts()).toMatchObject({ yours: 2, heldBack: 1, unprinted: 1 });
    expect(await m.numbers("mark=held_back")).toEqual([stays]);
    expect(await m.numbers("mark=going")).toEqual([goes]);
    const parcels = await m.owner.must<OwnParcel[]>("GET", "ready-parcels");
    expect(parcels.map(({ number }) => number)).toEqual([goes]);
    const { items } = await b.must<{ items: { count: number }[] }>(
      ...[b.cookies.najafStore, "GET", `/api/pickups?branchId=${b.najaf.id}`],
    );
    expect(items).toMatchObject([{ count: 1 }]);

    const file = await startCount();
    expect((await take(file, stays)).json().code).toBe("held_back");
    expect((await take(file, goes)).json().left).toEqual([]);
    expect((await holdBack([goes])).json().code).toBe("in_handover");
    await m.owner.must("POST", "hold-back", { numbers: [stays], isHeldBack: false });
    expect((await take(file, stays)).statusCode).toBe(200);
  });

  test("الإعادة لا تُسجل مرتين، وما استلمناه يُرفض كله، وما ليس له لا يوجد", async () => {
    const [first, second] = [await m.create(), await m.create()];
    const before = await m.logged("own_shipment.held_back");
    await holdBack([first, second]);
    await holdBack([second, first]);
    expect(await m.logged("own_shipment.held_back")).toBe(before + 1);
    await m.put(first, "status = 'picked_up'");
    expect((await holdBack([first, second], false)).json().code).toBe("already_picked_up");
    expect((await m.open(second)).isHeldBack).toBe(true);
    // سلّمها قبل أن يعيدها في تطبيقه
    expect(await m.open(first)).toMatchObject({ place: "company", isHeldBack: false });

    const theirs = await m.create({}, m.stranger);
    expect((await holdBack([second, theirs])).statusCode).toBe(404);
    expect((await mark([theirs])).statusCode).toBe(404);
    expect((await holdBack([second], false, viewer)).statusCode).toBe(403);
    expect((await mark([second], viewer)).statusCode).toBe(403);
  });
});

describe("الملصق المطبوع", () => {
  test("ملف الطباعة لا يعني أنه خرج، وتغيير ما كُتب عليه يعيده غير مطبوع", async () => {
    const number = await m.create();
    expect((await m.owner.call("GET", `labels?numbers=${number}&paper=square`)).statusCode).toBe(
      200,
    );
    expect((await m.open(number)).isPrinted).toBe(false);
    await mark([number]);
    const edit = async (over: object) => {
      const { requestId: _, storeId: __, ...fields } = m.body(over);
      await m.owner.must("PUT", `shipments/${number}`, fields);
      return (await m.open(number)).isPrinted;
    };
    // الهاتف ليس على الملصق
    expect(await edit({ recipientPhone: "07705550199" })).toBe(true);
    expect(await edit({ recipientPhone: "07705550199", fragile: true })).toBe(false);
    await mark([number]);
    expect(await edit({ recipientPhone: "07705550199", parcelSize: "large" })).toBe(false);
    await mark([number]);
    expect(await edit({ recipientPhone: "07705550199", codAmount: 50_000 })).toBe(false);
    await mark([number]);
    await b.must(b.cookies.admin, "PATCH", `/api/shipments/${number}`, {
      address: "عنوان كتبه موظفنا",
    });
    expect((await m.open(number)).isPrinted).toBe(false);
  });

  test("ما استلمناه بين الطباعة والجواب لا يمنع تسجيل الباقي، والإعادة لا تُسجل", async () => {
    const [here, gone] = [await m.create(), await m.create()];
    await m.put(gone, "status = 'picked_up'");
    const before = await m.logged("own_shipment.labels_printed");
    expect((await mark([here, gone], packing)).statusCode).toBe(200);
    expect((await mark([here])).statusCode).toBe(200);
    expect((await m.open(here)).isPrinted).toBe(true);
    expect(await m.logged("own_shipment.labels_printed")).toBe(before + 1);
  });
});
