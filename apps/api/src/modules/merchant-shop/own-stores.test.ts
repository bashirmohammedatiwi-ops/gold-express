/** صاحب الحساب يفتح متاجره بنفسه، ولا يضيع شيء مما كان بلا متجر */
import { randomUUID } from "node:crypto";
import type { NewKey, OwnHandoverWork, OwnStore, OwnStoreAdded, TeamLog } from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { createMerchantWork, type MerchantWork, OWNER_PHONE } from "../../../test/merchant-work.ts";

let b: BranchWork;
let m: MerchantWork;
let sent = 0;

const add = (name: string, by = m.owner) => by.call("POST", "stores", { name, address: "الكرادة" });
const mustAdd = (name: string) =>
  m.owner.must<OwnStoreAdded>("POST", "stores", { name, address: "الكرادة" });
const list = (by = m.owner) => by.must<OwnStore[]>("GET", "stores");
const names = async () => (await list()).map(({ name }) => name);
const newKey = async (over: object): Promise<string> => {
  await m.owner.must("POST", "owner-code");
  await b.owner.query("delete from login_throttle where key like 'code:%'");
  const { secret } = await m.owner.must<NewKey>("POST", "keys", {
    ...{ name: "نظام المتجر", mode: "live", work: "store", powers: [], storeIds: null },
    ...{ addresses: [], code: m.app.codeOf(OWNER_PHONE), ...over },
  });
  return secret;
};
/** شحنة من نظام التاجر، كما كان يرسلها قبل أن يكون له متجران */
const send = async (key: string) => {
  await b.owner.query("delete from rate_counters");
  sent += 1;
  const res = await b.app.inject({
    ...{ method: "POST", url: "/v1/shipments", headers: { authorization: `Bearer ${key}` } },
    payload: {
      ...{ reference: `S-${sent}`, phone: "07705550131", province: "البصرة", cod_amount: 45_000 },
      address: "العشار، قرب الجامع",
    },
  });
  return { status: res.statusCode, body: res.json() };
};

beforeAll(async () => {
  b = await createBranchWork();
  m = await createMerchantWork(b);
});
beforeEach(async () => {
  await b.owner.query("delete from pickups");
});
afterAll(async () => {
  vi.restoreAllMocks();
  await b.close();
});

test("متجره الثاني يعطي الأول اسماً، وينتقل إليه كل ما كان بلا متجر", async () => {
  const { device: entry } = await m.hire("order_entry");
  const before = await m.create({}, entry);
  const theirs = await m.create({}, m.stranger);
  const [place] = (await m.owner.must<OwnHandoverWork>("GET", "handover-work")).places;
  const time = place?.times[0];
  await m.owner.must("POST", "pickups", {
    ...{ requestId: randomUUID(), storeId: null, note: null, day: time?.day, part: time?.part },
  });
  const shopKey = await newKey({ name: "نظام المتجر" });
  const moneyKey = await newKey({ name: "نظام الحسابات", powers: ["money.use"] });
  expect(await list()).toEqual([]);

  const added = await mustAdd("فرع المنصور");
  expect(added.stores.map(({ name }) => name)).toEqual(["متجر ليان", "فرع المنصور"]);
  expect(added.keysToFix).toEqual(["نظام الحسابات"]);
  const [main, second] = added.stores;

  // طلبه القديم وموظفه ومندوبه القادم كلهم عند المتجر الأول
  expect(await m.open(before)).toMatchObject({ storeName: "متجر ليان", isPrinted: false });
  expect((await m.open(before, entry)).number).toBe(before);
  const { places } = await m.owner.must<OwnHandoverWork>("GET", "handover-work");
  expect(places.slice(0, 1)).toMatchObject([
    { storeId: main?.id, ready: 1, pickup: { id: expect.any(Number) } },
  ]);
  expect((await m.open(await m.create({ storeId: main?.id }, entry))).storeName).toBe("متجر ليان");
  const elsewhere = m.body({ storeId: second?.id });
  expect((await entry.call("POST", "shipments", elsewhere)).json().fields).toHaveProperty(
    "storeId",
  );

  // مفتاحه يعمل كما كان. ومن يقرأ المال يرى الحساب كله، فيكتب صاحبه المتجر
  expect((await send(shopKey)).body.store_id).toBe(main?.id);
  expect(await send(moneyKey)).toMatchObject({
    ...{ status: 422, body: { error: { fields: [{ code: "store_required" }] } } },
  });
  expect(
    (await b.owner.query("select store_id from shipments where number = $1", [theirs])).rows,
  ).toEqual([{ store_id: null }]);
  const { items } = await m.owner.must<{ items: TeamLog[] }>("GET", "team-log");
  expect(items.filter(({ action }) => action === "store.created").length).toBe(2);
});

test("اسم لا يتكرر، ومتجر مفتوح واحد على الأقل، والموقوف يعود", async () => {
  expect((await add("فرع المنصور")).json().fields).toHaveProperty("name");
  const [main, second] = await list();
  const set = (store: OwnStore | undefined, over: object) =>
    m.owner.call("PUT", `stores/${store?.id}`, {
      ...{ name: store?.name, address: store?.address, isActive: store?.isActive, ...over },
    });
  expect((await set(second, { name: main?.name })).json().fields).toHaveProperty("name");
  expect((await set(second, { isActive: false })).statusCode).toBe(200);
  expect((await set(main, { isActive: false })).json().code).toBe("last_store");
  const closed = m.body({ storeId: second?.id });
  expect((await m.owner.call("POST", "shipments", closed)).statusCode).toBe(422);
  const back = await set(second, { isActive: true, address: "شارع 14 رمضان" });
  expect(back.json()[1]).toMatchObject({ isActive: true, address: "شارع 14 رمضان" });
  expect(await m.logged("store.updated")).toBe(2);
});

test("اثنان يفتحان الاسم نفسه معاً: واحد ينجح", async () => {
  const both = await Promise.all([add("فرع زيونة"), add("فرع زيونة")]);
  expect(both.map(({ statusCode }) => statusCode).sort()).toEqual([201, 422]);
  expect(await names()).toEqual(["متجر ليان", "فرع المنصور", "فرع زيونة"]);
});

test("صاحب الحساب وحده، ومتاجره وحده، حتى في القاعدة", async () => {
  const [main] = await list();
  const manager = await m.hire("store_manager", [main?.id ?? 0]);
  expect((await manager.device.call("GET", "stores")).statusCode).toBe(403);
  expect((await add("متجر المدير", manager.device)).statusCode).toBe(403);
  const taken = { name: "مأخوذ", address: null, isActive: true };
  expect((await m.stranger.call("PUT", `stores/${main?.id}`, taken)).statusCode).toBe(404);
  expect(await list(m.stranger)).toEqual([]);

  const insert = (merchantId: number, branchId: number) =>
    `insert into stores (merchant_id, name, branch_id) values (${merchantId}, 'x', ${branchId})`;
  const refused = { cause: { code: "42501" } };
  await expect(m.query(b.shop2, insert(b.shop, b.najaf.id))).rejects.toMatchObject(refused);
  // فرع آخر يغيّر الأجرة، فلا يفتحه التاجر
  await expect(m.query(b.shop, insert(b.shop, b.basra.id))).rejects.toMatchObject(refused);
  const byManager = m.query(b.shop, insert(b.shop, b.najaf.id), manager.id);
  await expect(byManager).rejects.toMatchObject(refused);
  const rename = `update stores set name = 'x' where id = ${main?.id} returning id`;
  expect(await m.query(b.shop2, rename)).toEqual([]);
  expect(await m.query(b.shop, rename, manager.id)).toEqual([]);
});
