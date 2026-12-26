import { randomUUID } from "node:crypto";
import type { LateShipment, MemberMe, OwnShipment, Team } from "@dahab/shared";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { createMerchantApp, type Device } from "../../../test/merchant-app.ts";
import { newWriterPass } from "../merchant-team/writer-pass.ts";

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
  const device = await app.join(phone);
  return { id, phone, device, pass: await passOf(device) };
};
const passOf = async (device: Device) =>
  (await device.must<MemberMe>("GET", "me")).current?.writerPass ?? "";
const stop = (id: number) => owner.must("POST", `team/${id}/stop`);
const shipment = (over: object = {}) => ({
  ...{ requestId: randomUUID(), storeId: null, reference: null, recipientName: "مريم حسن" },
  ...{ recipientPhone: "07705550121", recipientPhone2: null, governorate: "basra" },
  ...{ areaId: b.areas.ashar, address: "قرب جامع الرشيد", codAmount: 45_000, pieces: 1 },
  ...{ declaredValue: null, description: null, notes: null, allowOpen: false },
  ...over,
});
const send = (by: Device, pass: string, one: object) =>
  by.call("POST", "late-shipments", { pass, writtenAt: "2026-12-26T09:10:00Z", shipment: one });
const nameOf = async (id: number) =>
  (await owner.must<Team>("GET", "team")).members.find((one) => one.id === id)?.fullName;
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
  const { id, device, pass } = await hire("order_entry");
  const one = shipment();
  expect((await send(device, pass, one)).json().code).toBe("still_working");
  await stop(id);
  expect((await device.call("POST", "shipments", one)).statusCode).toBe(401);
  // الهاتف لم يصله الجواب فأعادها
  for (const _ of [1, 2]) expect((await send(device, pass, one)).statusCode).toBe(200);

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

  await send(device, pass, one);
  expect(await waiting()).toEqual([]);
});

test("ما حذفه لا يعود، ولا يبقى عندنا هاتف الزبون", async () => {
  const { id, device, pass } = await hire("order_entry");
  await stop(id);
  const one = shipment();
  await send(device, pass, one);
  const [late] = await waiting();
  await owner.must("POST", `late-shipments/${late?.id}/delete`);
  await send(device, pass, one);
  expect(await waiting()).toEqual([]);
  const { rows } = await b.owner.query("select fields from late_shipments where id = $1", [
    late?.id,
  ]);
  expect(rows).toEqual([{ fields: null }]);
});

test("وصلت وهو يعمل ثم أُوقف قبل أن يصله الجواب: لا تنتظر أحداً", async () => {
  const { id, device, pass } = await hire("order_entry");
  const one = shipment();
  await device.must("POST", "shipments", one);
  await stop(id);
  expect((await send(device, pass, one)).statusCode).toBe(200);
  expect(await waiting()).toEqual([]);
});

test("سُحب منه إدخال الشحنات وهو داخل: تنتظر كذلك", async () => {
  const { id, device, pass } = await hire("order_entry");
  await owner.must("PUT", `team/${id}`, {
    ...{ fullName: "علي", job: "packing", storeIds: [], onlyOwn: false },
    ...{ powers: [], discountPerShipment: 0, discountPerDay: 0 },
  });
  const one = shipment();
  expect((await device.call("POST", "shipments", one)).statusCode).toBe(403);
  expect((await send(device, pass, one)).statusCode).toBe(200);
  const [late] = await waiting();
  await owner.must("POST", `late-shipments/${late?.id}/delete`);
});

test("زميله داخل الآن من الهاتف نفسه: تصل صاحب الحساب باسم كاتبها", async () => {
  const left = await hire("order_entry");
  const colleague = await hire("order_entry");
  await stop(left.id);
  await send(colleague.device, left.pass, shipment());
  const [late] = await waiting();
  expect(late?.memberName).toBe((await nameOf(left.id)) ?? "");
  await owner.must("POST", `late-shipments/${late?.id}/delete`);
});

test("ورقة مزورة أو معدّلة أو قديمة لا تُقبل", async () => {
  const { id, device, pass } = await hire("order_entry");
  const other = await hire("order_entry");
  await stop(id);
  const [, day, mark] = pass.split(".");
  for (const wrong of ["", "x", `${other.id}.${day}.${mark}`, `${id}.${Number(day) + 1}.${mark}`]) {
    expect((await send(device, wrong, shipment())).statusCode).toBe(404);
  }
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() - 31 * 86_400_000 });
  const old = newWriterPass(id, b.config.SECRETS_KEYS[0]);
  vi.useRealTimers();
  expect((await send(device, old, shipment())).json().code).toBe("too_late");
  expect(await waiting()).toEqual([]);
});

test("عاد إلى عمله وهي تنتظر: ينشئها هاتفه، ولا تبقى عند صاحب الحساب", async () => {
  const { id, device, pass, phone } = await hire("order_entry");
  const [one, two] = [shipment(), shipment()];
  await stop(id);
  await send(device, pass, one);
  await send(device, pass, two);
  const [first] = await waiting();
  await owner.must("POST", `late-shipments/${first?.id}/create`);
  await owner.must("POST", `team/${id}/resume`);
  await device.must("POST", "auth/login", { phone, password: app.PASSWORD });

  const decided = await device.call("POST", "shipments", one);
  expect([decided.statusCode, decided.json().code]).toEqual([409, "already_decided"]);
  const made = await device.must<OwnShipment>("POST", "shipments", two);
  expect(await waiting()).toEqual([]);
  // لم يصله الجواب فأعادها
  expect((await device.must<OwnShipment>("POST", "shipments", two)).number).toBe(made.number);
});

test("ما لم يُقرر فيه خلال شهر تُمسح بيانات زبونه", async () => {
  const { id, device, pass } = await hire("order_entry");
  await stop(id);
  await send(device, pass, shipment());
  await b.owner.query("update late_shipments set arrived_at = now() - interval '31 days'");
  await b.app.background.runNow("late_shipments");
  expect(await waiting()).toEqual([]);
  const { rows } = await b.owner.query("select 1 from late_shipments where fields is not null");
  expect(rows).toEqual([]);
});

test("منطقة أو متجر لا يصلح يُرفض قبل أن يصل صاحب الحساب", async () => {
  const { id, device, pass } = await hire("order_entry");
  await stop(id);
  expect((await send(device, pass, shipment({ areaId: 999_999 }))).json().fields).toHaveProperty(
    "areaId",
  );
  expect((await send(device, pass, shipment({ storeId: 999_999 }))).json().fields).toHaveProperty(
    "storeId",
  );
});

test("القرار لصاحب الحساب وحده، ولا يراها مدير متجره ولا تاجر آخر", async () => {
  const left = await hire("order_entry");
  const manager = await hire("store_manager");
  await stop(left.id);
  await send(left.device, left.pass, shipment());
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
