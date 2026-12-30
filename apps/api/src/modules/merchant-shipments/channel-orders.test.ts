import type { OwnBusinessReport, OwnSalesChannel, OwnShipment, Shipment } from "@dahab/shared";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { createMerchantWork, type MerchantWork } from "../../../test/merchant-work.ts";
import { shipments } from "../../db/schema/index.ts";
import { readLabels } from "../labels/label-data.ts";

let b: BranchWork;
let m: MerchantWork;
let shop: number;
let other: number;
beforeAll(async () => {
  b = await createBranchWork();
  m = await createMerchantWork(b);
  shop = await m.store("المعرض");
  other = await m.store("المخزن");
});
afterAll(() => b.close());
const createChannel = (name: string) =>
  m.owner.must<OwnSalesChannel>("POST", "channels", { name, storeId: shop });

test("لا تخرج القناة من متجرها ولا يغير تعطيلها أصل الطلب أو المبلغ ولا يكرر الطلب", async () => {
  const { id: channelId } = await createChannel("الموقع");
  const entry = await m.hire("order_entry", [shop]);
  const input = m.body({ channelId, storeId: shop, fragile: true, parcelSize: "medium" });
  const order = await entry.device.must<OwnShipment>("POST", "shipments", input);
  expect(order).toMatchObject({
    channelId,
    channelName: "الموقع",
    fragile: true,
    parcelSize: "medium",
  });
  expect(
    (await m.owner.call("POST", "shipments", m.body({ channelId, storeId: other }))).statusCode,
  ).toBe(422);
  expect((await m.stranger.call("POST", "shipments", m.body({ channelId }))).statusCode).toBe(422);
  const [label] = await b.db.asSystem((tx) =>
    readLabels(tx, eq(shipments.number, order.number), 1),
  );
  expect(label?.handling).toBe("قابل للكسر · وسط");
  expect((await m.owner.call("GET", `labels?numbers=${order.number}`)).statusCode).toBe(200);
  const staff = await b.must<Shipment>(b.cookies.admin, "GET", `/api/shipments/${order.number}`);
  expect(staff.handling).toBe(label?.handling);
  await m.owner.must("DELETE", `channels/${channelId}`);
  expect(
    (await m.owner.call("POST", "shipments", m.body({ channelId, storeId: shop }))).statusCode,
  ).toBe(422);
  expect((await entry.device.must<OwnShipment>("POST", "shipments", input)).number).toBe(
    order.number,
  );
  expect(order.fee).toBeNull();
  const { fee } = await m.open(order.number);
  expect(fee).toBeGreaterThan(0);
  const { storeId: _s, requestId: _r, ...change } = m.body();
  const old = await m.owner.must<OwnShipment>("PUT", `shipments/${order.number}`, {
    ...change,
    address: "عنوان آخر",
  });
  expect(old).toMatchObject({
    channelId,
    channelName: "الموقع",
    fragile: true,
    parcelSize: "medium",
    fee,
  });
  const after = await m.owner.must<OwnShipment>("PUT", `shipments/${order.number}`, {
    ...change,
    fragile: false,
    parcelSize: null,
  });
  expect(after).toMatchObject({ channelId, fragile: false, parcelSize: null });
});
test("تقرير القنوات يجمع القطع مرة ويحسب مال الواصل، مع غير المحدد وعزل المتجر", async () => {
  const { id: channelId } = await createChannel("متجر الصور");
  const number = await m.create({
    storeId: shop,
    channelId,
    pieces: 3,
    fragile: true,
    parcelSize: "large",
    moreParcels: [{ codAmount: 15000, declaredValue: null, pieces: 2, description: null }],
  });
  const [sibling] = (await m.open(number)).siblings;
  if (!sibling) throw Error("missing second parcel");
  expect(await m.open(sibling.number)).toMatchObject({
    channelId,
    fragile: true,
    parcelSize: "large",
  });
  await m.put(number, "status='delivered'");
  const extra = await m.create({ storeId: shop, pieces: 4 });
  await m.create({ storeId: other, pieces: 5 });
  const day = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10);
  const query = `from=${day}&to=${day}&storeId=${shop}`;
  const report = await m.owner.must<OwnBusinessReport>("GET", `report?${query}`);
  expect(report.channels.find((row) => row.channelId === channelId)).toMatchObject({
    created: 2,
    arrived: 1,
    collected: 45000,
    pieces: 5,
    storeName: "المعرض",
  });
  expect(report.channels.find((row) => row.channelId === null)).toMatchObject({
    collected: 0,
    pieces: 4,
    created: 1,
  });
  expect(report.channels.reduce((n, c) => n + c.created, 0)).toBe(report.created);
  expect(await m.numbers(`mark=created&channel=${channelId}&${query}`)).toEqual([
    sibling.number,
    number,
  ]);
  expect(await m.numbers(`mark=created&channel=none&${query}`)).toEqual([extra]);
  const viewer = await m.hire("viewer", [other]);
  expect(await m.numbers(`mark=created&channel=${channelId}`, viewer.device)).toEqual([]);
});

test("الجرد يتطلب التجهيز أو الإنشاء ويطابق الدفعة دون كشف أسماء أو هواتف الزبائن", async () => {
  const receipt = "BATCH-33";
  const n = await m.create({ reference: receipt, storeId: shop });
  const n2 = await m.create({ reference: receipt, storeId: other });
  const arabic = n.replace(/\d/g, (d) => String.fromCharCode(1632 + Number(d)));
  const input = { codes: [arabic, receipt, n2, "MISSING"], storeId: null };
  const check = (device: typeof m.owner) => device.must("POST", "paper-check", input);
  const first = { status: "matched", number: n };
  const none = { status: "unknown" };
  expect(await check(m.owner)).toEqual([
    first,
    { status: "many" },
    { status: "matched", number: n2 },
    none,
  ]);
  const { device: packer } = await m.hire("packing", [shop]);
  expect(await check(packer)).toEqual([first, first, none, none]);
  expect(await m.owner.must("POST", "paper-check", { ...input, storeId: shop })).toEqual([
    first,
    first,
    none,
    none,
  ]);
  expect(await check(m.stranger)).toEqual([none, none, none, none]);
  const { device: viewer } = await m.hire("viewer", [shop]);
  expect((await viewer.call("POST", "paper-check", input)).statusCode).toBe(403);
  expect(
    (await m.owner.call("POST", "paper-check", { ...input, codes: Array(51).fill(n) })).statusCode,
  ).toBe(422);
  expect(await m.open(n)).toMatchObject({ isPrinted: false, place: "yours" });
});
