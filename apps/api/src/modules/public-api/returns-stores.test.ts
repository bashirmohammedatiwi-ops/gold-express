/** ما يعود إلى التاجر وكشوفه، ومتاجره من نظامه أو منصته */
import type {
  ApiErrorBody,
  ApiReturnStatementPage,
  ApiReturnStatements,
  ApiReturns,
  ApiShipment,
  ApiStore,
  ApiStoreAdded,
  HandoverList,
  NewKey,
} from "@dahab/shared";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { type ApiWorld, createApiWorld } from "../../../test/api-world.ts";
import type { BranchWork } from "../../../test/branch-work.ts";
import { deleteOldTests } from "./test-shipments.ts";

let a: ApiWorld;
let b: BranchWork;
let live: NewKey;
let trial: NewKey;
beforeAll(async () => {
  a = await createApiWorld();
  ({ b } = a);
  live = await a.newKey();
  trial = await a.newKey({ mode: "test" });
});
afterAll(() => b.close());

const get = async <T>(path: string, key = live) =>
  (await a.call<T & ApiErrorBody>("GET", path, undefined, key.secret)).body;
const make = async (over: object = {}, key = live) =>
  (await a.call<ApiShipment>("POST", "shipments", a.order(over), key.secret)).body;
const move = async (number: string, ...steps: string[]) => {
  for (const step of steps) {
    await a.call("POST", `test/shipments/${number}/move`, { step }, trial.secret);
  }
};
const numbers = ({ items }: { items: { number: string }[] }) => items.map(({ number }) => number);

/** عادت إلى مخزن فرعها */
const back = async (number: string, at = b.najaf) => {
  await b.owner.query(
    `update shipments set status = 'at_warehouse', direction = 'return', holder_type = 'branch',
       current_branch_id = $1, failure_reason = 'refused' where number = $2`,
    [at.id, number],
  );
  return number;
};
/** المخزن مسحها إلى تاجرها وأنهى المسح */
async function sendBack(...codes: string[]): Promise<number> {
  const { najafStore } = b.cookies;
  const session = await b.openSession(najafStore, "to_merchant", { merchantId: b.shop }, b.najaf);
  for (const code of codes) await b.scan(najafStore, session, code);
  const end = { reportMissing: false, note: null };
  await b.must(najafStore, "POST", `/api/scan-sessions/${session}/close`, end);
  const url = `/api/handovers?kind=return&branchId=${b.najaf.id}`;
  const { items } = await b.must<HandoverList>(najafStore, "GET", url);
  return items[0]?.id ?? 0;
}

describe("ما يعود", () => {
  test("أين كل راجع، وعدد كل مكان، ثم كشفه بشحناته وما كُتب عليها", async () => {
    const [far, first, second] = [await make(), await make(), await make()];
    await make();
    await back(far.number, b.basra);
    for (const { number } of [first, second]) await back(number);

    const waiting = await get<ApiReturns>("returns");
    expect(waiting.counts).toEqual({ on_the_way: 1, ready: 2, handing_over: 0 });
    expect(numbers(waiting)).toEqual([second.number, first.number, far.number]);
    expect(waiting.items[0]).toMatchObject({
      ...{ reference: second.reference, state: "ready", state_text: "جاهز في مخزن فرعك" },
      ...{ reason_text: "رفض الطلب", cod_amount: 45_000, order: null, store_id: null },
    });
    const ready = await get<ApiReturns>("returns?state=ready&limit=1");
    expect([numbers(ready), ready.next !== null]).toEqual([[second.number], true]);
    const rest = await get<ApiReturns>(`returns?state=ready&limit=1&cursor=${ready.next}`);
    expect([numbers(rest), rest.next]).toEqual([[first.number], null]);

    const id = await sendBack(first.number, second.number);
    expect((await get<ApiReturns>("returns")).counts).toEqual({
      ...{ on_the_way: 1, ready: 0, handing_over: 2 },
    });
    const { items: open } = await get<ApiReturnStatements>("return-statements");
    expect(open).toMatchObject([{ id, status: "confirming", count: 2, objection_until: null }]);
    await a.owner.must("POST", `handovers/${id}/answer`, {
      ...{ agrees: true, count: 2 },
      flaws: [{ number: second.number, flaw: "damaged", note: "مكسورة" }],
    });

    const file = await get<ApiReturnStatementPage>(`return-statements/${id}`);
    expect(file).toMatchObject({ id, status: "done", status_text: "سُلّم إليك", count: 2 });
    expect(file.shipments).toMatchObject([
      { number: first.number, reference: first.reference, flaw: null, note: null },
      { number: second.number, flaw: "damaged", flaw_text: "تالفة", note: "مكسورة" },
    ]);
    expect(numbers(await get<ApiReturns>("returns"))).toEqual([far.number]);
  });

  test("ما بلا موافقة أو لغيره لا يظهر، وكل خطأ برمزه", async () => {
    const other = await b.create({ merchantId: b.shop2 });
    await back(other);
    expect(numbers(await get<ApiReturns>("returns"))).not.toContain(other);
    expect((await get("returns?state=lost")).error.code).toBe("invalid");
    expect((await get("returns?store_id=77")).error.code).toBe("unknown_store");
    expect((await get("return-statements?store_id=77")).error.code).toBe("unknown_store");
    expect((await get("return-statements/999999")).error.code).toBe("not_found");
    const money = await a.newKey({ work: "accounts" });
    expect((await get("returns", money)).error.code).toBe("key_not_allowed");
  });

  test("كشف المندوب بلا تطبيق التاجر: من أكده، وحتى متى يعترض", async () => {
    const { number } = await make();
    await back(number);
    const id = await sendBack(number);
    const supervisor = await b.signIn(
      await b.addPerson("supervisor", "branch", { branchId: b.najaf.id }),
    );
    await b.must(supervisor, "POST", `/api/handovers/${id}/without-app`, {
      receiverName: "سعد كريم",
    });
    const [last] = (await get<ApiReturnStatements>("return-statements?limit=1")).items;
    expect(last).toMatchObject({ id, status: "done", confirmed_by: "سعد كريم" });
    expect(last?.objection_until).not.toBeNull();
  });

  test("التجريبي يمر بها كلها: ينتظر، ثم كشف يجمع ما رجع في يومه", async () => {
    const [first, second] = [await make({}, trial), await make({}, trial)];
    for (const { number } of [first, second]) await move(number, "picked_up", "arrived");
    expect(numbers(await get<ApiReturns>("returns", trial))).toEqual([]);
    for (const { number } of [first, second]) await move(number, "returning");
    const waiting = await get<ApiReturns>("returns?state=ready", trial);
    expect(waiting.counts.ready).toBe(2);
    expect(numbers(waiting)).toEqual([second.number, first.number]);
    expect(numbers(await get<ApiReturns>("returns?state=on_the_way", trial))).toEqual([]);
    for (const { number } of [first, second]) await move(number, "returned");
    const { items } = await get<ApiReturnStatements>("return-statements", trial);
    expect(items).toMatchObject([{ status: "done", count: 2 }]);
    const file = await get<ApiReturnStatementPage>(`return-statements/${items[0]?.id}`, trial);
    expect(file.shipments.map(({ number }) => number).sort()).toEqual(
      [first.number, second.number].sort(),
    );
    // رقم كشف التجربة لا يفتحه الحقيقي
    expect((await get(`return-statements/${items[0]?.id}000`)).error.code).toBe("not_found");
  });
});

describe("المتاجر", () => {
  const add = (body: object, key = live) =>
    a.call<ApiStoreAdded & ApiErrorBody>("POST", "stores", body, key.secret);
  const listed = async (key = live) => (await get<{ items: ApiStore[] }>("stores", key)).items;

  test("المفتاح التجريبي: متجر يعمل مع شحناته وحدها، ولا أثر له في الحساب", async () => {
    const before = await b.owner.query("select count(*) from stores");
    const { status, body } = await add({ name: "فرع المنصور", address: "شارع 14" }, trial);
    expect(status).toBe(201);
    expect(body.stores.map(({ name }) => name)).toEqual(["متجر ليان", "فرع المنصور"]);
    const again = await add({ name: "فرع المنصور" }, trial);
    expect([again.status, again.body.store.id]).toEqual([200, body.store.id]);
    expect(await b.owner.query("select count(*) from stores").then(({ rows }) => rows)).toEqual(
      before.rows,
    );
    expect(await listed()).toEqual([]);
    expect(await listed(trial)).toHaveLength(2);

    const asked = await a.call<ApiErrorBody>("POST", "shipments", a.order(), trial.secret);
    expect(asked.body.error.code).toBe("store_required");
    const sent = await make({ store_id: body.store.id }, trial);
    expect(sent).toMatchObject({ store_id: body.store.id, fee: 5000 });
    await move(sent.number, "picked_up");
    const found = await get<{ items: ApiShipment[] }>(`shipments?store_id=${sent.store_id}`, trial);
    expect(found.items.map(({ number }) => number)).toEqual([sent.number]);
    const place = { store_id: body.store.id, province: "البصرة", area: "العشار" };
    const quote = await a.call<{ fee: number }>("POST", "quotes", place, trial.secret);
    expect(quote.body.fee).toBe(5000);
    const real = await a.call<ApiErrorBody>(
      ...(["POST", "shipments", a.order({ store_id: body.store.id }), live.secret] as const),
    );
    expect(real.body.error.code).toBe("unknown_store");

    await b.owner.query("update test_stores set created_at = now() - interval '31 days'");
    await deleteOldTests(b.db);
    expect(await listed(trial)).toEqual([]);
  });

  test("الحقيقي: يفتح المتجر، ويبقى مفتاحه للحساب كله، وغيره على متجره الأول", async () => {
    const other = await a.newKey({ name: "نظام قديم" });
    const books = await a.newKey({ name: "حسابات", powers: ["money.use"] });
    const old = await make();
    const { status, body } = await add({ name: "فرع الكرادة", address: "قرب الجسر" });
    expect(status).toBe(201);
    expect(body.store).toMatchObject({ name: "فرع الكرادة", address: "قرب الجسر" });
    expect(body.stores.map(({ name }) => name)).toEqual(["متجر ليان", "فرع الكرادة"]);
    expect(body.keys_to_fix).toEqual(["حسابات"]);
    expect(await listed()).toEqual(body.stores);

    const main = body.stores[0]?.id;
    expect((await get<ApiShipment>(`shipments/${old.number}`)).store_id).toBe(main);
    // النظام القديم لا يعرف المتاجر، ويبقى يعمل كما كان
    expect((await make({}, other)).store_id).toBe(main);
    expect((await make({ store_id: body.store.id })).store_id).toBe(body.store.id);
    const asked = await a.call<ApiErrorBody>("POST", "shipments", a.order(), books.secret);
    expect(asked.body.error.code).toBe("store_required");

    const log = await b.owner.query(
      "select action, entity_label from audit_log where action = 'store.created' order by id",
    );
    expect(log.rows.map(({ entity_label }) => entity_label)).toEqual(["متجر ليان", "فرع الكرادة"]);
  });

  test("منصة تفتح متجراً لتاجر من تجارها، ومفتاح لغيره لا يفتح شيئاً", async () => {
    const wrong = await a.call<ApiErrorBody>(
      ...(["POST", "stores", { name: "ليس لي" }, live.secret, b.shop2] as const),
    );
    expect(wrong.body.error.code).toBe("unknown_merchant");
    const { rows } = await b.owner.query(
      "select count(*)::int n from stores where merchant_id = $1",
      [b.shop2],
    );
    expect(rows[0].n).toBe(0);
  });

  test("إرساله مرتين، ولو معاً، متجر واحد", async () => {
    const sent = await Promise.all([1, 2, 3].map(() => add({ name: "فرع زيونة" })));
    expect(sent.map(({ status }) => status).sort()).toEqual([200, 200, 201]);
    expect(new Set(sent.map(({ body }) => body.store.id)).size).toBe(1);
  });

  test("ما يُرفض، برمزه", async () => {
    const code = async (body: object, key = live) => {
      const { status, body: said } = await add(body, key);
      return [status, said.error.code];
    };
    expect(await code({})).toEqual([422, "required"]);
    const viewer = await a.newKey({ work: "view" });
    expect(await code({ name: "آخر" }, viewer)).toEqual([403, "key_not_allowed"]);
    const stores = await listed();
    const one = await a.newKey({ storeIds: [stores[1]?.id] });
    expect(await code({ name: "آخر" }, one)).toEqual([403, "key_not_allowed"]);
    expect(await listed(one)).toEqual([stores[1]]);
    await b.owner.query("update stores set is_active = false where name = 'فرع زيونة'");
    expect(await code({ name: "فرع زيونة" })).toEqual([409, "store_closed"]);
    await b.owner.query(
      `insert into stores (merchant_id, branch_id, name)
       select $1, $2, 'متجر ' || n from generate_series(1, 20) n`,
      [b.shop, b.najaf.id],
    );
    expect(await code({ name: "فوق الحد" })).toEqual([409, "stores_full"]);
  });
});
