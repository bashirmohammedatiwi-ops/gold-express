/** موظف يعمل في محافظات بعينها: لا يرى غيرها ولا يكتب لها، في السيرفر وفي القاعدة */
import type {
  MemberMe,
  OwnBusinessReport,
  OwnPrices,
  OwnShipmentCounts,
  Team,
} from "@dahab/shared";
import readXlsx from "read-excel-file/node";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import type { Device } from "../../../test/merchant-app.ts";
import { createMerchantWork, type MerchantWork } from "../../../test/merchant-work.ts";

let b: BranchWork;
let m: MerchantWork;
let id: number;
let his: Device;

const toMosul = () => ({ governorate: "nineveh", areaId: b.areas.mosul });
const work = (over: object = {}) => ({
  ...{ fullName: "زيد حسن", job: "order_entry", storeIds: [], onlyOwn: false, ...over },
});

beforeAll(async () => {
  b = await createBranchWork();
  m = await createMerchantWork(b);
  ({ id, device: his } = await m.hire("order_entry", [], { governorates: ["basra"] }));
});
beforeEach(async () => {
  await b.owner.query("update shipments set status = 'cancelled'");
});
afterAll(async () => {
  vi.restoreAllMocks();
  await b.close();
});

test("يرى طلبات محافظته وحدها في القائمة والأعداد والتقرير والملف", async () => {
  const basra = await m.create();
  const mosul = await m.create(toMosul());
  expect(await m.numbers("view=running", his)).toEqual([basra]);
  expect((await his.must<OwnShipmentCounts>("GET", "shipment-counts")).yours).toBe(1);
  expect((await m.counts()).yours).toBe(2);
  expect((await his.call("GET", `shipments/${mosul}`)).statusCode).toBe(404);
  const today = new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);
  const report = await his.must<OwnBusinessReport>("GET", `report?from=${today}&to=${today}`);
  expect(report.governorates.map(({ governorate }) => governorate)).toEqual(["basra"]);

  const seen = async (memberId?: number) =>
    (await m.query(b.shop, "select number from shipments where status = 'new'", memberId)).map(
      ({ number }) => number,
    );
  expect(await seen(id)).toEqual([basra]);
  expect((await seen()).length).toBe(2);
});

test("لا يكتب لغيرها، ولا ينقل إليها طلباً، ولا تظهر له مناطقها ولا أسعارها", async () => {
  const refused = await his.call("POST", "shipments", m.body(toMosul()));
  expect(refused.json().fields).toHaveProperty("areaId");
  const number = await m.create({}, his);
  const { requestId: _, storeId: _store, ...form } = m.body(toMosul());
  expect((await his.call("PUT", `shipments/${number}`, form)).json().fields).toHaveProperty(
    "areaId",
  );
  const areas = await his.must<{ governorate: string }[]>("GET", "areas");
  expect(new Set(areas.map(({ governorate }) => governorate))).toEqual(new Set(["basra"]));

  const move = `update shipments set governorate = 'nineveh' where number = '${number}'`;
  await expect(m.query(b.shop, move, id)).rejects.toMatchObject({ cause: { code: "42501" } });

  await m.owner.must("PUT", `team/${id}`, work({ powers: ["fee.read"] }));
  const { governorates } = await his.must<OwnPrices>("GET", "prices");
  expect(governorates.map(({ governorate }) => governorate)).toEqual(["basra"]);
});

test("لا يعدّ مع المندوب، ففي العدد ما لا يراه", async () => {
  await m.create();
  const { id: packingId, device } = await m.hire("packing", [], { governorates: ["basra"] });
  const { places } = await device.must<{ places: object[] }>("GET", "handover-work");
  expect(places).toEqual([]);
  await b.must(await b.signIn(b.people.najafDriver), "POST", "/api/handovers", {
    ...{ merchantId: b.shop, storeId: null },
  });
  expect(await m.query(b.shop, "select id from handovers", packingId)).toEqual([]);
  expect((await m.query(b.shop, "select id from handovers")).length).toBe(1);
});

test("صاحب الحساب وحده يحددها، ونسخة قديمة لا ترسلها لا تمحوها", async () => {
  await m.owner.must("PUT", `team/${id}`, work());
  const { current } = await his.must<MemberMe>("GET", "me");
  expect(current?.governorates).toEqual(["basra"]);
  const money = { job: "store_manager", powers: ["team.manage"] };
  const refused = await m.owner.call("PUT", `team/${id}`, work(money));
  expect(refused.json().fields).toHaveProperty("governorates");

  const { device: manager } = await m.hire("store_manager");
  const limited = await manager.call("PUT", `team/${id}`, work({ governorates: [] }));
  expect(limited.statusCode).toBe(403);
  const file = await m.owner.call("GET", "../exports/my-team?format=xlsx");
  expect((await readXlsx(file.rawPayload))[0]?.data.flat()).toContain("البصرة");

  await m.owner.must("PUT", `team/${id}`, work({ governorates: [] }));
  const { members } = await m.owner.must<Team>("GET", "team");
  expect(members.find((one) => one.id === id)?.governorates).toEqual([]);
});
