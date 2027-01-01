import { randomUUID } from "node:crypto";
import { isShipmentNumber, LABEL_PAPERS, type OwnShipment } from "@dahab/shared";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { createMerchantWork, type MerchantWork } from "../../../test/merchant-work.ts";

let b: BranchWork;
let m: MerchantWork;
beforeAll(async () => {
  b = await createBranchWork();
  m = await createMerchantWork(b);
});
afterAll(async () => {
  vi.restoreAllMocks();
  await b.close();
});

const issue = (requestId: string, storeId: number | null = null, count = 2) =>
  m.owner.must<{ numbers: string[] }>("POST", "blank-labels", { requestId, storeId, count });
const create = "blank-labels/shipments";

test("دفعة واحدة عند تكرار الإصدار ولا تُنشأ شحنات قبل الربط", async () => {
  const requestId = randomUUID();
  const before = await m.counts();
  const [first, again] = await Promise.all([issue(requestId), issue(requestId)]);
  expect(first).toEqual(again);
  expect(new Set(first.numbers).size).toBe(2);
  expect(first.numbers.every(isShipmentNumber)).toBe(true);
  expect(await m.counts()).toEqual(before);
  const url = `blank-labels/${requestId}?paper=`;
  for (const paper of LABEL_PAPERS) {
    const file = await m.owner.call("GET", url + paper);
    expect(file.statusCode, file.statusCode === 200 ? "" : file.body).toBe(200);
    expect(file.rawPayload.subarray(0, 4).toString()).toBe("%PDF");
    expect(file.headers["cache-control"]).toBe("no-store");
  }
  expect((await m.owner.call("GET", `${url}a5`)).statusCode).toBe(422);
  expect((await m.stranger.call("GET", `${url}square`)).statusCode).toBe(404);
  expect(
    (await m.owner.call("POST", "blank-labels", { requestId, storeId: null, count: 3 })).statusCode,
  ).toBe(409);
});

test("رقم طرد واحد، بلا طباعة ثانية أو إتاحة الملصق بعد الإلغاء", async () => {
  const requestId = randomUUID();
  const {
    numbers: [labelNumber],
  } = await issue(requestId, null, 1);
  if (!labelNumber) throw new Error("missing label");
  const check = { number: labelNumber, storeId: null };
  expect((await m.stranger.call("POST", "blank-labels/check", check)).statusCode).toBe(409);
  expect(
    await m.owner.must("POST", "blank-labels/check", {
      ...check,
      number: labelNumber.replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)] ?? d),
    }),
  ).toEqual({ number: labelNumber });
  const body = m.body({ labelNumber, reference: "ABC-55" });
  const created = await m.owner.must<OwnShipment>("POST", create, body);
  expect(created).toMatchObject({
    number: labelNumber,
    isPrinted: true,
    reference: "ABC-55",
    place: "yours",
  });
  expect((await m.owner.must<OwnShipment>("POST", create, body)).number).toBe(labelNumber);
  expect((await m.owner.call("POST", "blank-labels/check", check)).statusCode).toBe(409);
  expect((await m.owner.call("GET", `blank-labels/${requestId}?paper=label`)).statusCode).toBe(409);
  expect(await m.numbers("mark=unprinted")).not.toContain(labelNumber);
  expect(await m.numbers("mark=going")).toContain(labelNumber);
  await m.owner.must("POST", `shipments/${labelNumber}/cancel`);
  expect((await m.owner.call("POST", create, m.body({ labelNumber }))).statusCode).toBe(409);
});

test("تعديل طلب على ملصق جاهز لا يطلب طبعه: ليس عليه إلا الرقم. والملصق العادي يُطلب", async () => {
  const {
    numbers: [labelNumber = ""],
  } = await issue(randomUUID(), null, 1);
  const ready = await m.owner.must<OwnShipment>("POST", create, m.body({ labelNumber }));
  const plain = await m.create();
  await m.owner.must("POST", "labels/printed", { numbers: [plain] });
  const address = "خلف المستشفى";
  for (const number of [ready.number, plain]) {
    await b.must(b.cookies.admin, "PATCH", `/api/shipments/${number}`, { address });
  }
  expect((await m.open(labelNumber)).isPrinted).toBe(true);
  expect((await m.open(plain)).isPrinted).toBe(false);
  const { requestId: _, storeId: __, ...fields } = m.body({ codAmount: 70_000 });
  await m.owner.must("PUT", `shipments/${labelNumber}`, fields);
  expect(await m.open(labelNumber)).toMatchObject({ codAmount: 70_000, isPrinted: true });
  expect(await m.numbers("mark=unprinted")).not.toContain(labelNumber);
});

test("التراجع عن الحجز عند الرفض، وموظف واحد يربط الورقة عند التزامن", async () => {
  const {
    numbers: [labelNumber, second],
  } = await issue(randomUUID());
  const entry = (await m.hire("order_entry")).device;
  expect(
    (await entry.call("POST", "blank-labels", { storeId: null, count: 1, requestId: randomUUID() }))
      .statusCode,
  ).toBe(403);
  expect((await m.stranger.call("POST", create, m.body({ labelNumber }))).statusCode).toBe(409);
  expect(
    (await m.owner.call("POST", create, m.body({ labelNumber, areaId: 2000000000 }))).statusCode,
  ).toBe(422);
  const calls = [m.body({ labelNumber }), m.body({ labelNumber })] as const;
  const made = await Promise.all(calls.map((body) => entry.call("POST", create, body)));
  expect(made.map((r) => r.statusCode).sort()).toEqual([201, 409]);
  const body = calls[made[0]?.statusCode === 201 ? 0 : 1];
  expect((await entry.call("POST", create, { ...body, labelNumber: second })).statusCode).toBe(409);
  expect(
    (await entry.call("POST", "blank-labels/check", { number: second, storeId: null })).statusCode,
  ).toBe(200);
});

test("يستعيد المُصدر دفعات متجره فقط ويُحدّث الباقي بعد الربط", async () => {
  const storeId = await m.store("النخيل");
  const other = await m.store("الربيع");
  const { device: manager } = await m.hire("store_manager", [storeId]);
  const { device: entry } = await m.hire("order_entry", [storeId]);
  const path = `blank-labels?storeId=${storeId}`;
  const requestId = randomUUID();
  const first = await issue(requestId, storeId);
  await issue(randomUUID(), other);
  const last = randomUUID();
  await issue(last, storeId, 4);
  expect(await manager.must("GET", path)).toEqual({ batches: [] });
  expect((await entry.call("GET", path)).statusCode).toBe(403);
  expect((await manager.call("GET", `blank-labels?storeId=${other}`)).statusCode).toBe(422);
  const read = () => m.owner.must<{ batches: unknown[] }>("GET", path);
  expect((await read()).batches).toMatchObject([
    { requestId: last, count: 4, remaining: 4 },
    { requestId, count: 2, remaining: 2 },
  ]);
  await entry.must("POST", create, m.body({ storeId, labelNumber: first.numbers[0] }));
  expect((await read()).batches).toMatchObject([
    { requestId: last, count: 4, remaining: 4 },
    { requestId, count: 2, remaining: 1 },
  ]);
  expect((await m.owner.call("GET", path)).headers["cache-control"]).toBe("no-store");
});

test("لا ينتقل الملصق بين المتاجر ولا يراه من لا ينشئ الشحنات", async () => {
  const a = await m.store("الكرادة");
  const other = await m.store("المنصور");
  const {
    numbers: [labelNumber],
  } = await issue(randomUUID(), a, 1);
  const viewer = await m.hire("viewer", [a]);
  const clerk = await m.hire("order_entry", [other]);
  expect(
    (await viewer.device.call("POST", "blank-labels/check", { number: labelNumber, storeId: a }))
      .statusCode,
  ).toBe(403);
  expect(await m.query(b.shop, "select number from merchant_blank_labels", viewer.id)).toEqual([]);
  expect(await m.query(b.shop, "select number from merchant_blank_labels", clerk.id)).toEqual([]);
  for (const storeId of [a, other]) {
    expect(
      (await clerk.device.call("POST", create, m.body({ labelNumber, storeId }))).statusCode,
    ).toBe(409);
  }
  expect(
    (await m.owner.call("POST", create, m.body({ labelNumber, storeId: other }))).statusCode,
  ).toBe(409);
  expect(
    (await m.owner.must<OwnShipment>("POST", create, m.body({ labelNumber, storeId: a }))).number,
  ).toBe(labelNumber);
});

test("مدير الموقع يصدر دفعة لمتجره ليربطها موظف الإدخال بطرد واحد", async () => {
  const storeId = await m.store("الجامعة");
  const other = await m.store("المنطقة الأخرى");
  const { device: manager, id: managerId } = await m.hire("store_manager", [storeId]);
  const clerk = (await m.hire("order_entry", [storeId])).device;
  const requestId = randomUUID();
  for (const count of [0, 101]) {
    expect(
      (await manager.call("POST", "blank-labels", { storeId, count, requestId })).statusCode,
    ).toBe(422);
  }
  expect(
    (await manager.call("POST", "blank-labels", { storeId: other, count: 2, requestId }))
      .statusCode,
  ).toBe(422);
  const { numbers } = await manager.must<{ numbers: string[] }>("POST", "blank-labels", {
    storeId,
    count: 100,
    requestId,
  });
  expect(new Set(numbers).size).toBe(100);
  const labelNumber = numbers[0];
  expect(
    (
      await clerk.call(
        "POST",
        create,
        m.body({
          labelNumber,
          storeId,
          moreParcels: [{ codAmount: 15000, declaredValue: null, pieces: 2, description: null }],
        }),
      )
    ).statusCode,
  ).toBe(422);
  const made = await clerk.must<OwnShipment>(
    "POST",
    create,
    m.body({ labelNumber, storeId, pieces: 2 }),
  );
  expect(made).toMatchObject({ number: labelNumber, storeId, pieces: 2, isPrinted: true });
  const url = `blank-labels/${requestId}?paper=square`;
  expect((await clerk.call("GET", url)).statusCode).toBe(403);
  expect((await manager.call("GET", url)).statusCode).toBe(200);
  const remaining = await m.query(
    b.shop,
    "select number from merchant_blank_labels where used_at is null",
    managerId,
  );
  expect(remaining).toHaveLength(99);
  expect(remaining).not.toContainEqual({ number: labelNumber });
});
