/** بضاعة التاجر المحفوظة، واختيارها عند إنشاء الطلب */
import type { OwnGood, OwnShipment } from "@dahab/shared";
import readXlsx from "read-excel-file/node";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import type { Device } from "../../../test/merchant-app.ts";
import { createMerchantWork, type MerchantWork } from "../../../test/merchant-work.ts";

let b: BranchWork;
let m: MerchantWork;
let shirt: OwnGood;
let belt: OwnGood;
let theirs: OwnGood;

const add = (name: string, price: number | null = null, by: Device = m.owner) =>
  by.must<OwnGood>("POST", "goods", { name, price });
const list = (by: Device = m.owner) => by.must<OwnGood[]>("GET", "goods");
const pick = (...goods: [OwnGood, number][]) =>
  goods.map(([{ id }, count]) => ({ goodId: id, count }));
const form = (over: object) => {
  const { requestId: _, storeId: _store, ...fields } = m.body(over);
  return fields;
};

beforeAll(async () => {
  b = await createBranchWork();
  m = await createMerchantWork(b);
  shirt = await add("قميص أزرق", 25_000);
  belt = await add("حزام");
  theirs = await add("قميص أزرق", 1000, m.stranger);
});
afterAll(async () => {
  vi.restoreAllMocks();
  await b.close();
});

test("كل تاجر يرى بضاعته ويغيّرها وحده، ومن لا يكتب الطلبات لا يصلها", async () => {
  expect(await list()).toEqual([belt, shirt]);
  expect(await list(m.stranger)).toEqual([theirs]);
  const change = { name: "مأخوذ", price: 1, isActive: false };
  expect((await m.stranger.call("PUT", `goods/${shirt.id}`, change)).statusCode).toBe(404);
  const { device: packing } = await m.hire("packing");
  for (const [method, path] of [
    ["GET", "goods"],
    ["POST", "goods"],
    ["GET", "../exports/my-goods?format=xlsx"],
  ] as const) {
    const body = method === "POST" ? { name: "بضاعة", price: null } : undefined;
    expect((await packing.call(method, path, body)).statusCode, path).toBe(403);
  }
  // الموظف يضيف ما ينقصه وهو يكتب الطلب
  const { device: entry } = await m.hire("order_entry");
  const cap = await add("قبعة", 5000, entry);
  await entry.must("PUT", `goods/${cap.id}`, { name: "قبعة", price: 5000, isActive: false });
  expect((await list()).at(-1)).toEqual({ ...cap, isActive: false });
  expect([await m.logged("own_goods.added"), await m.logged("own_goods.changed")]).toEqual([4, 1]);

  const file = await m.owner.call("GET", "../exports/my-goods?format=xlsx");
  const [sheet] = await readXlsx(file.rawPayload);
  expect(sheet?.data.flat()).toEqual(expect.arrayContaining(["قميص أزرق", 25_000, "مخفية"]));
});

test("الاسم لا يتكرر عند التاجر نفسه ولو كتبه اثنان معاً", async () => {
  const same = { name: "جورب", price: 2000 };
  const codes = await Promise.all([1, 2].map(() => m.owner.call("POST", "goods", same)));
  expect(codes.map(({ statusCode }) => statusCode).sort()).toEqual([201, 422]);
  const taken = await m.owner.call("PUT", `goods/${belt.id}`, { ...same, isActive: true });
  expect(taken.json().fields).toHaveProperty("name");
});

test("ما يختاره يُكتب في وصف الشحنة وعلى ملصقها، ويعود إليه كما اختاره", async () => {
  const number = await m.create({ goods: pick([shirt, 2], [belt, 1]) });
  const order = await m.open(number);
  expect(order.description).toBe("قميص أزرق ×2، حزام");
  expect(order.goods).toEqual([
    { goodId: shirt.id, name: "قميص أزرق", count: 2 },
    { goodId: belt.id, name: "حزام", count: 1 },
  ]);
  const typed = await m.open(await m.create({ description: "فستان" }));
  expect(typed).toMatchObject({ description: "فستان", goods: [] });

  const refused = [
    { goods: pick([theirs, 1]) },
    { goods: pick([shirt, 1], [shirt, 2]) },
    { goods: pick([shirt, 0]) },
    { goods: pick([shirt, 1]), description: "فستان" },
  ];
  for (const over of refused) {
    expect((await m.owner.call("POST", "shipments", m.body(over))).statusCode).toBe(422);
  }
});

test("تعديل الطلب يبدل بضاعته، ونسخة قديمة لا تعرفها لا تمحوها", async () => {
  const number = await m.create({ goods: pick([shirt, 2], [belt, 1]) });
  const edit = (over: object) =>
    m.owner.must<OwnShipment>("PUT", `shipments/${number}`, form(over));
  await m.owner.must("PUT", `goods/${belt.id}`, { name: "حزام", price: null, isActive: false });
  // المخفية تبقى في طلب هي فيه، ولا تدخل طلباً جديداً
  const kept = await edit({ goods: pick([belt, 1], [shirt, 2]), recipientName: "هناء" });
  expect(kept).toMatchObject({ description: "حزام، قميص أزرق ×2", recipientName: "هناء" });
  const fresh = m.body({ goods: pick([belt, 1]) });
  expect((await m.owner.call("POST", "shipments", fresh)).json().fields).toHaveProperty("goods");

  const old = await edit({ description: "حزام، قميص أزرق ×2" });
  expect(old.goods.map(({ goodId }) => goodId)).toEqual([belt.id, shirt.id]);
  expect((await edit({ description: "فستان" })).goods).toEqual([]);
  expect((await edit({ goods: pick([shirt, 1]) })).description).toBe("قميص أزرق");
  // موظفنا غيّر الوصف، فلا يُعرض للتاجر ما لم يعد على الطلب
  await b.must(b.cookies.admin, "PATCH", `/api/shipments/${number}`, { description: "معطف" });
  expect(await m.open(number)).toMatchObject({ description: "معطف", goods: [] });
});

test("قاعدة البيانات نفسها لا تعطي تاجراً بضاعة غيره ولا بضاعة طلباته", async () => {
  const number = await m.create({ goods: pick([shirt, 1]) });
  const { id } = (await b.owner.query("select id from shipments where number = $1", [number]))
    .rows[0];
  const [goods, picked] = [
    `select id from merchant_goods where merchant_id = ${b.shop}`,
    `select good_id from shipment_goods where shipment_id = ${id}`,
  ];
  expect((await m.query(b.shop, picked)).length).toBe(1);
  expect(await m.query(b.shop2, goods)).toEqual([]);
  expect(await m.query(b.shop2, picked)).toEqual([]);
  const write = `insert into merchant_goods (merchant_id, name) values (${b.shop}, 'x')`;
  await expect(m.query(b.shop2, write)).rejects.toMatchObject({
    cause: { code: "42501" },
  });
});
