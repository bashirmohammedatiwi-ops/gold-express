/** أين تعمل الشركة: محافظة بلا فرع، ومن تختاره القاعدة، وما يظهر لعامل المخزن */
import type { CarrierFile, CarrierWaiting, Shipment, StoreWorkItem } from "@dahab/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { giveTo, startCarrier } from "../../../test/carrier.ts";

let b: BranchWork;
let cheap: number;
let dear: number;
beforeAll(async () => {
  b = await createBranchWork();
  dear = await startCarrier(b, "manual");
  cheap = await startCarrier(b, "manual");
});
afterAll(() => b.close());

const price = (id: number, governorate: string, centerFee: number) =>
  b.must(b.cookies.admin, "PUT", `/api/carriers/${id}/prices`, {
    prices: [{ governorate, centerFee, edgeFee: 6000, returnFee: 1000, isRouted: true }],
  });
const waitingAt = async (cookie: string, branchId: number) => {
  const path = `/api/carrier-work?branchId=${branchId}`;
  return (await b.must<{ items: CarrierWaiting[] }>(cookie, "GET", path)).items;
};

test("القاعدة تختار الأرخص، وعامل المخزن يرى عدد ما ينتظرها، ثم ما في قائمتها", async () => {
  await price(cheap, "basra", 3000);
  const [first] = [await b.stored(), await b.stored()];
  const { store, courier } = b.cookies;
  expect(await waitingAt(store, b.basra.id)).toMatchObject([
    { id: cheap, ready: 2, listed: 0, given: 0 },
  ]);
  await b.must(store, "POST", `/api/carriers/${cheap}/scan`, {
    ...{ branchId: b.basra.id, code: first },
  });
  expect(await waitingAt(store, b.basra.id)).toMatchObject([{ id: cheap, ready: 1, listed: 1 }]);
  const other = await b.call(store, "GET", `/api/carrier-work?branchId=${b.najaf.id}`);
  expect(other.statusCode).toBeGreaterThanOrEqual(400);
  const outsider = await b.call(courier, "GET", `/api/carrier-work?branchId=${b.basra.id}`);
  expect(outsider.statusCode).toBe(403);
});

test("محافظة بلا فرع يعمل: نوصل إليها بالشركة، وتخرج من فرع الانطلاق بلا رحلة", async () => {
  await b.owner.query("update branches set stage = 'not_started' where id = $1", [b.mosul.id]);
  const toMosul = { governorate: "nineveh", areaId: b.areas.mosul };
  await expect(b.create(toMosul)).rejects.toThrow(/لا نوصل إلى هذه المنطقة/);
  await price(dear, "nineveh", 5000);
  const number = await b.create(toMosul);
  const { najafStore } = b.cookies;
  await b.mustAct(najafStore, number, "warehouse_in");
  expect(await waitingAt(najafStore, b.najaf.id)).toMatchObject([{ id: dear, ready: 1 }]);
  const trips = async () =>
    (
      await b.must<StoreWorkItem[]>(najafStore, "GET", `/api/store-work?branchId=${b.najaf.id}`)
    ).filter(({ toBranchId }) => toBranchId === b.mosul.id);
  expect(await trips()).toEqual([]);
  // عاد الفرع يعمل، فتخرج إليه برحلة كغيرها
  await b.owner.query("update branches set stage = 'working' where id = $1", [b.mosul.id]);
  expect(await trips()).toMatchObject([{ waiting: 1 }]);
});

test("ملف الشحنة يقول عند أي شركة هي، وأداء الشركة مما انتهى عندها", async () => {
  await b.must(b.cookies.admin, "PATCH", `/api/carriers/${dear}`, { debtCeiling: 5_000_000 });
  await price(dear, "basra", 3500);
  const number = await b.stored();
  expect((await b.get(number)).carrier).toBeNull();
  await giveTo(b, dear, number);
  const { items } = await b.must<{ items: { id: number; name: string }[] }>(
    b.cookies.admin,
    "GET",
    "/api/carriers",
  );
  const name = items.find(({ id }) => id === dear)?.name;
  // عامل المخزن لا يرى حساب الشركة، ويرى اسمها في الملف
  const seen = await b.must<Shipment>(b.cookies.store, "GET", `/api/shipments/${number}`);
  expect(seen.carrier).toEqual({ id: dear, name, number: null });
  await b.must(b.cookies.manager, "POST", `/api/carriers/${dear}/results`, {
    ...{ requestId: crypto.randomUUID(), number, meaning: "delivered", reason: null },
    ...{ postponedTo: null, amount: seen.codAmount, note: null },
  });
  await b.app.background.runNow("carrier_days");
  const { performance } = await b.must<CarrierFile>(
    b.cookies.admin,
    "GET",
    `/api/carriers/${dear}`,
  );
  expect(performance).toMatchObject({ finished: 1, delivered: 1 });
});
