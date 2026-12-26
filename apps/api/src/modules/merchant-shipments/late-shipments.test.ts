import { randomUUID } from "node:crypto";
import type { LateShipment, OwnShipment, Team } from "@dahab/shared";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { createMerchantApp, type Device } from "../../../test/merchant-app.ts";

let b: BranchWork;
let app: ReturnType<typeof createMerchantApp>;
let owner: Device;
let next = 0;
const OWNER = "07801111111";

const hire = async (job: string) => {
  const phone = `0782${String(4_000_000 + next++)}`;
  await owner.must("POST", "owner-code");
  await b.owner.query("delete from login_throttle where key like 'code:%'");
  const { id } = await owner.must<{ id: number }>("POST", "team", {
    ...{ fullName: `${job} ${next}`, phone, job, storeIds: [], onlyOwn: false },
    code: app.codeOf(OWNER),
  });
  return { id, phone, device: await app.join(phone) };
};
const stop = (id: number) => owner.must("POST", `team/${id}/stop`);
const shipment = (over: object = {}) => ({
  ...{ requestId: randomUUID(), storeId: null, reference: null, recipientName: "مريم حسن" },
  ...{ recipientPhone: "07705550121", recipientPhone2: null, governorate: "basra" },
  ...{ areaId: b.areas.ashar, address: "قرب جامع الرشيد", codAmount: 45_000, pieces: 1 },
  ...{ declaredValue: null, description: null, notes: null, allowOpen: false },
  ...over,
});
const send = (by: Device, memberId: number, one: object) =>
  by.call("POST", "late-shipments", { memberId, writtenAt: "2026-12-26T09:10:00Z", shipment: one });
const waiting = () => owner.must<LateShipment[]>("GET", "late-shipments");

beforeAll(async () => {
  b = await createBranchWork();
  app = createMerchantApp(b);
  owner = await app.join(OWNER);
});
afterAll(async () => {
  vi.restoreAllMocks();
  await b.close();
});

test("أُوقف قبل أن تصل: لا تُنشأ، وينشئها صاحب الحساب كما كُتبت", async () => {
  const { id, device } = await hire("order_entry");
  const one = shipment();
  expect((await send(device, id, one)).json().code).toBe("still_working");
  await stop(id);
  expect((await device.call("POST", "shipments", one)).statusCode).toBe(401);
  // الهاتف لم يصله الجواب فأعادها
  for (const _ of [1, 2]) expect((await send(device, id, one)).statusCode).toBe(200);

  const [late, ...others] = await waiting();
  expect(others).toEqual([]);
  expect(late).toMatchObject({
    ...{ memberName: "order_entry 1", recipientName: "مريم حسن", codAmount: 45_000 },
    writtenAt: "2026-12-26T09:10:00.000Z",
  });
  const made = await owner.must<OwnShipment>("POST", `late-shipments/${late?.id}/create`);
  expect(made).toMatchObject({ codAmount: 45_000, address: "قرب جامع الرشيد", fee: 5000 });
  expect(await waiting()).toEqual([]);
  expect((await owner.call("POST", `late-shipments/${late?.id}/create`)).statusCode).toBe(409);

  await send(device, id, one);
  expect(await waiting()).toEqual([]);
});

test("ما حذفه لا يعود، ولا يبقى عندنا هاتف الزبون", async () => {
  const { id, device } = await hire("order_entry");
  await stop(id);
  const one = shipment();
  await send(device, id, one);
  const [late] = await waiting();
  await owner.must("POST", `late-shipments/${late?.id}/delete`);
  await send(device, id, one);
  expect(await waiting()).toEqual([]);
  const { rows } = await b.owner.query("select fields from late_shipments where id = $1", [
    late?.id,
  ]);
  expect(rows).toEqual([{ fields: null }]);
});

test("وصلت وهو يعمل ثم أُوقف قبل أن يصله الجواب: لا تنتظر أحداً", async () => {
  const { id, device } = await hire("order_entry");
  const one = shipment();
  await device.must("POST", "shipments", one);
  await stop(id);
  expect((await send(device, id, one)).statusCode).toBe(200);
  expect(await waiting()).toEqual([]);
});

test("سُحب منه إدخال الشحنات وهو داخل: تنتظر كذلك", async () => {
  const { id, device } = await hire("order_entry");
  await owner.must("PUT", `team/${id}`, {
    ...{ fullName: "علي", job: "packing", storeIds: [], onlyOwn: false },
    ...{ powers: [], discountPerShipment: 0, discountPerDay: 0 },
  });
  const one = shipment();
  expect((await device.call("POST", "shipments", one)).statusCode).toBe(403);
  expect((await send(device, id, one)).statusCode).toBe(200);
  const [late] = await waiting();
  await owner.must("POST", `late-shipments/${late?.id}/delete`);
});

test("هاتف لا نعرفه لا يرسل باسم أحد، ولا زميل باسم زميله", async () => {
  const left = await hire("order_entry");
  const colleague = await hire("order_entry");
  await stop(left.id);
  for (const by of [app.device(), colleague.device]) {
    expect((await send(by, left.id, shipment())).statusCode).toBe(404);
  }
  expect(await waiting()).toEqual([]);
});

test("منطقة أو متجر لا يصلح يُرفض قبل أن يصل صاحب الحساب", async () => {
  const { id, device } = await hire("order_entry");
  await stop(id);
  expect((await send(device, id, shipment({ areaId: 999_999 }))).json().fields).toHaveProperty(
    "areaId",
  );
  expect((await send(device, id, shipment({ storeId: 999_999 }))).json().fields).toHaveProperty(
    "storeId",
  );
});

test("القرار لصاحب الحساب وحده، ولا يراها مدير متجره ولا تاجر آخر", async () => {
  const left = await hire("order_entry");
  const manager = await hire("store_manager");
  await stop(left.id);
  await send(left.device, left.id, shipment());
  const [late] = await waiting();
  expect((await manager.device.call("GET", "late-shipments")).statusCode).toBe(403);
  for (const answer of ["create", "delete"]) {
    const res = await manager.device.call("POST", `late-shipments/${late?.id}/${answer}`);
    expect(res.statusCode).toBe(403);
  }
  // القاعدة نفسها تمنعه
  const { members } = await owner.must<Team>("GET", "team");
  const his = members.find(({ id }) => id === manager.id);
  const { rows } = await b.owner.query("select merchant_id from late_shipments where id = $1", [
    late?.id,
  ]);
  const seen = await b.db.asMember(
    { id: his?.id, merchantId: rows[0].merchant_id } as never,
    (tx) => tx.execute("select id from late_shipments"),
  );
  expect(seen.rows).toEqual([]);
  await owner.must("POST", `late-shipments/${late?.id}/delete`);
});
