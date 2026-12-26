import type { Intake, KeyLog, NewKey } from "@dahab/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type ApiWorld, createApiWorld } from "../../../../test/api-world.ts";

let a: ApiWorld;
let live: NewKey;
let link: string;

beforeAll(async () => {
  a = await createApiWorld();
  live = await a.newKey();
  link = await open(live);
});
afterAll(() => a.b.close());

const at = (key: NewKey, rest = "") => `keys/${key.key.id}/intake${rest}`;
/** الرابط بلا أصله، كما يصل السيرفر */
const open = async (key: NewKey) => {
  const { url } = await a.owner.must<{ url: string }>("POST", at(key));
  return new URL(url).pathname;
};
const view = (key = live) => a.owner.must<Intake>("GET", at(key));
const post = async (url: string, payload: object | string, type = "application/json") => {
  await a.b.owner.query("delete from rate_counters");
  const res = await a.b.app.inject({
    ...{ method: "POST", url, payload, headers: { "content-type": type } },
  });
  return { status: res.statusCode, body: res.json() };
};
/** كما يرسله نظام لا يعرفنا */
const foreign = (number: number, over: object = {}) => ({
  event: "order.created",
  order: {
    ...{ number, total: "45,000", items: [{ title: "قميص" }] },
    customer: { full_name: "مريم حسن", mobile: `0770${6_000_000 + number}` },
    shipping: { city: "البصرة", address: "العشار، قرب الجامع" },
    ...over,
  },
});
const FIELDS = [
  { field: "phone", path: "order.customer.mobile" },
  { field: "name", path: "order.customer.full_name" },
  { field: "province", path: "order.shipping.city" },
  { field: "address", path: "order.shipping.address" },
  { field: "amount", path: "order.total" },
  { field: "reference", path: "order.number" },
];
const WAITS = { orders: [{ status: "waiting", number: null }] };
const save = (key = live, fields = FIELDS, inThousands = false) =>
  a.owner.must<Intake>("PUT", at(key), { fields, inThousands });
const countOf = async (reference: string) => {
  const { rows } = await a.b.owner.query("select 1 from shipments where reference = $1", [
    reference,
  ]);
  return rows.length;
};

test("أول طلب ينتظر المطابقة، ونخمّن حقوله، ثم تُنشأ شحنته", async () => {
  expect(await post(link, foreign(1))).toEqual({ status: 200, body: WAITS });
  const first = await view();
  expect(first).toMatchObject({ isSaved: false, waiting: 1, created: 0, refused: 0 });
  expect(first.fields).toEqual(expect.arrayContaining(FIELDS));
  expect(first.paths).toContainEqual({ path: "order.items[].title", sample: "قميص" });

  const saved = await save();
  expect(saved).toMatchObject({ isSaved: true, waiting: 0, created: 1, problems: [] });
  const { rows } = await a.b.owner.query(
    "select recipient_name, cod_amount::int from shipments where reference = '1'",
  );
  expect(rows).toEqual([{ recipient_name: "مريم حسن", cod_amount: 45_000 }]);
});

test("بعد المطابقة كل طلب شحنة، وإعادته لا تنشئ ثانية", async () => {
  const { body } = await post(link, foreign(2));
  expect(body.orders[0]).toMatchObject({ status: "created", number: expect.any(String) });
  expect((await post(link, foreign(2))).body).toEqual(body);
  expect(await countOf("2")).toBe(1);
  // والاثنان معاً
  await Promise.all([post(link, foreign(3)), post(link, foreign(3))]);
  expect(await countOf("3")).toBe(1);
});

test("الناقص يبقى بسببه، وتصحيحه في النظام يحل محله", async () => {
  const wrong = foreign(4, { shipping: { city: "قمر", address: "شارع" } });
  expect(await post(link, wrong)).toEqual({ status: 200, body: WAITS });
  await post(link, wrong);
  const { refused, problems } = await view();
  expect(refused).toBe(1);
  expect(problems[0]).toMatchObject({ reference: "4", text: "لا نعرف محافظة باسم «قمر»" });

  await post(link, foreign(4));
  expect(await view()).toMatchObject({ refused: 0, problems: [] });
  expect(await countOf("4")).toBe(1);
});

test("قائمة طلبات، ونموذج، وتجربة وصول", async () => {
  const many = await post(link, [foreign(5), foreign(6, { total: "مجاناً" })]);
  expect(many.body.orders.map(({ status }: { status: string }) => status)).toEqual([
    "created",
    "waiting",
  ]);
  const form = new URLSearchParams({
    "order[number]": "7",
    "order[total]": "30000",
    "order[customer][mobile]": "07706000007",
    "order[shipping][city]": "البصرة",
    "order[shipping][address]": "العشار",
  }).toString();
  const sent = await post(link, form, "application/x-www-form-urlencoded");
  expect(sent.body.orders[0].status).toBe("created");
  expect((await post(link, "")).body).toEqual({ orders: [] });
  expect((await post(link, "مرحبا")).status).toBe(400);
  expect(
    (
      await post(
        link,
        Array.from({ length: 101 }, () => ({ a: 1 })),
      )
    ).status,
  ).toBe(422);
});

test("الحقول اللازمة لا تُحفظ المطابقة بغيرها، ولا يُختار الحقل مرتين", async () => {
  const put = async (fields: object[]) =>
    (await a.owner.call("PUT", at(live), { fields, inThousands: false })).statusCode;
  expect(await put(FIELDS.filter(({ field }) => field !== "reference"))).toBe(422);
  expect(await put([...FIELDS, { field: "phone", path: "x" }])).toBe(422);
});

test("ما نرفضه لا يحجب ما بعده ولو كثر", async () => {
  const key = await a.newKey({ mode: "test" });
  const url = await open(key);
  const wrong = Array.from({ length: 100 }, (_, i) =>
    foreign(100 + i, { shipping: { city: "قمر", address: "شارع" } }),
  );
  await post(url, wrong);
  await post(url, [foreign(300), foreign(301), foreign(302)]);
  expect(await save(key)).toMatchObject({ created: 3, refused: 100, waiting: 0 });
});

test("نص ناقص يُحفظ، وحقل لم يصل لا يُختار", async () => {
  const broken = foreign(20, { note: "\ud800" });
  expect((await post(link, broken)).body.orders[0].status).toBe("created");
  for (const path of ["constructor", "__proto__", "order.nothing"]) {
    const fields = [...FIELDS, { field: "notes", path }];
    const res = await a.owner.call("PUT", at(live), { fields, inThousands: false });
    expect(res.statusCode).toBe(422);
  }
});

test("طلب أُعيد بمبلغ آخر: شحنته كما هي، وصاحبه يعرف", async () => {
  await post(link, foreign(21));
  const { body } = await post(link, foreign(21, { total: "50,000" }));
  expect(body.orders[0].status).toBe("created");
  const { changed } = await view();
  expect(changed).toMatchObject([{ reference: "21", text: expect.stringContaining("50,000") }]);
  await post(link, foreign(21));
  expect((await view()).changed).toEqual([]);
});

test("المبالغ بالألف: نسأله، ثم تُقرأ كما قصد", async () => {
  const key = await a.newKey({ mode: "test" });
  const url = await open(key);
  await post(url, foreign(8, { total: 45 }));
  expect(await view(key)).toMatchObject({ asksThousands: true, inThousands: false });
  await save(key, FIELDS, true);
  const { rows } = await a.b.owner.query(
    "select shipment->'cod_amount' as amount from test_shipments where reference = '8'",
  );
  expect(rows).toEqual([{ amount: 45_000 }]);
  expect(await countOf("8")).toBe(0);
});

test("الرابط لمن يحمله: القديم والمحذوف وما لمفتاح توقف لا تعمل", async () => {
  expect((await post("/v1/in/nothing", foreign(9))).status).toBe(401);
  const key = await a.newKey({ mode: "test" });
  const old = await open(key);
  const fresh = await open(key);
  expect((await post(old, foreign(9))).status).toBe(401);
  expect((await post(fresh, foreign(9))).status).toBe(200);

  await a.owner.must("POST", at(key, "/remove"));
  expect((await post(fresh, foreign(9))).status).toBe(401);
  expect(await a.owner.must("GET", at(key))).toBeNull();

  const last = await open(key);
  await a.owner.must("POST", `keys/${key.key.id}/stop`);
  expect((await post(last, foreign(9))).status).toBe(401);
});

test("مفتاح لا ينشئ شحنات لا رابط له، ومفاتيح غيره لا تُرى", async () => {
  const money = await a.newKey({ mode: "test", work: "view" });
  expect((await a.owner.call("POST", at(money))).statusCode).toBe(409);
  expect((await a.owner.call("GET", "keys/999999/intake")).statusCode).toBe(404);
});

test("السجل لا يحفظ الرابط، والطلبات تُحذف بعد أيام", async () => {
  const log = await a.owner.must<KeyLog>("GET", `keys/${live.key.id}/log`);
  const paths = JSON.stringify(log);
  expect(paths).toContain("/v1/in/");
  expect(paths).not.toContain(link.split("/").at(-1));

  await a.b.owner.query("update intake_orders set created_at = now() - interval '8 days'");
  await a.b.app.background.runNow("intake_orders");
  expect(await view()).toMatchObject({ created: 0, lastAt: null, isSaved: true });
});
