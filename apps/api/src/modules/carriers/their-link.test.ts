/** شركة نظامها يتصل بنا: تقرأ ما سلّمناها بمفتاحها، وترسل ما حدث له */
import { randomUUID } from "node:crypto";
import {
  type ApiCarrierParcels,
  type ApiCarrierResults,
  type ApiCarrierStatement,
  addDays,
  type CarrierStatuses,
  type ShipmentAmounts,
} from "@dahab/shared";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { type ApiWorld, createApiWorld } from "../../../test/api-world.ts";
import { startCarrier } from "../../../test/carrier.ts";

let a: ApiWorld;
let id: number;
let key: string;
let shopKey: string;
beforeAll(async () => {
  a = await createApiWorld();
  id = await startCarrier(a.b, "theirs");
  ({ secret: shopKey } = await a.newKey());
  const { rows } = await a.b.owner.query("select phone from merchants where id = $1", [id]);
  const phone: string = rows[0].phone;
  const company = await a.app.join(phone);
  await company.must("POST", "owner-code");
  ({ secret: key } = await company.must<{ secret: string }>("POST", "keys", {
    ...{ name: "نظام الشركة", mode: "live", work: "store", powers: [], storeIds: null },
    ...{ addresses: [], code: a.app.codeOf(phone) },
  }));
});
afterAll(() => a.b.close());

let last = 0;
const now = () => new Date().toISOString();
const say = async (number: string, status: string, over: object = {}) => {
  last += 1;
  const updates = [{ id: `U-${last}`, number, status, at: now(), ...over }];
  const { status: http, body } = await a.call<ApiCarrierResults>(
    ...(["POST", "carrier/updates", { updates }, key] as const),
  );
  expect(http).toBe(200);
  return body.items[0];
};
const parcels = async (state?: string) =>
  (
    await a.call<ApiCarrierParcels>(
      "GET",
      `carrier/parcels${state ? `?state=${state}` : ""}`,
      undefined,
      key,
    )
  ).body.items;
const scan = (code: string) =>
  a.b.must<{ batchId: number }>(a.b.cookies.store, "POST", `/api/carriers/${id}/scan`, {
    ...{ branchId: a.b.basra.id, code },
  });
async function given(): Promise<string> {
  const number = await a.b.stored();
  const { batchId } = await scan(number);
  await a.b.must(a.b.cookies.store, "POST", `/api/carrier-batches/${batchId}/give`, {
    receiverName: "كرار",
  });
  return number;
}
const rowOf = async (number: string) =>
  (await a.b.owner.query("select * from shipments where number = $1", [number])).rows[0];

describe("تؤكد العدد من نظامها", () => {
  test("ما خرج إليها يظهر لها، وبتأكيدها يصير بعهدتها وبرقمها", async () => {
    const number = await a.b.stored();
    const { batchId } = await scan(number);
    expect(await parcels()).toEqual([]);
    expect(await say(number, "received")).toMatchObject({ result: "not_found" });
    await a.b.must(a.b.cookies.store, "POST", `/api/carrier-batches/${batchId}/give`, {
      receiverName: "كرار",
    });
    expect(await parcels("waiting")).toMatchObject([
      { number, state: "waiting", province: "البصرة", cod_amount: 50_000, return_it: false },
    ]);
    expect((await rowOf(number)).holder_type).toBe("branch");

    expect(await say(number, "received", { your_number: "KR-77" })).toMatchObject({
      result: "applied",
    });
    expect(await rowOf(number)).toMatchObject({ holder_type: "carrier", carrier_number: "KR-77" });
    expect(await parcels("waiting")).toEqual([]);
    expect(await parcels("with_you")).toMatchObject([{ number, your_number: "KR-77" }]);
  });

  test("سلّمتها بمبلغ آخر: تُسلَّم ويقف سطرها، والخبر نفسه لا يتكرر", async () => {
    const number = await given();
    await say(number, "out");
    const done = { id: "SAME", amount: 45_000 };
    expect(await say(number, "delivered", done)).toMatchObject({ result: "applied" });
    expect(await say(number, "delivered", done)).toMatchObject({ result: "repeated" });
    expect((await rowOf(number)).status).toBe("delivered");
    const { rows } = await a.b.owner.query(
      "select said_cash, is_disputed from carrier_lines where carrier_id = $1",
      [id],
    );
    expect(rows).toEqual([{ said_cash: "45000", is_disputed: true }]);
  });

  test("كشفها قبل التسوية: ما لا يتطابق يعود بسببه، وإرساله مرتين كشف واحد", async () => {
    const [same, less] = [await given(), await given()];
    for (const number of [same, less]) await say(number, "delivered", { amount: 50_000 });
    const today = new Date().toISOString().slice(0, 10);
    const from = addDays(today, -3);
    const statement = {
      ...{ id: randomUUID(), from, to: addDays(today, 1) },
      items: [
        { number: same, status: "delivered", amount: 50_000, fee: 4000 },
        { number: less, status: "delivered", amount: 40_000, fee: 4000 },
      ],
    };
    const send = () => a.call<ApiCarrierStatement>("POST", "carrier/statements", statement, key);
    const [first, second] = await Promise.all([send(), send()]);
    expect(first.status).toBe(200);
    expect(second.body.id).toBe(first.body.id);
    expect(first.body.matched).toBe(1);
    expect(first.body.differences).toContainEqual({
      ...{ number: less, outcome: "different", reasons: ["قبضتم غير المبلغ المكتوب عليها"] },
    });
    // مفتاح تاجر عادي ليس لشركة توصيل
    const other = await a.call("POST", "carrier/statements", statement, shopKey);
    expect(other.status).toBe(403);
  });

  test("تعذر بسبب من الدليل، ثم خبر مستحيل، ثم حالة لا نعرفها", async () => {
    const number = await given();
    expect(await say(number, "failed.no_answer")).toMatchObject({ result: "applied" });
    expect((await rowOf(number)).failure_reason).toBe("no_answer");
    await say(number, "returned");
    expect(await say(number, "delivered")).toMatchObject({
      result: "refused",
      message: expect.any(String),
    });
    expect(await say(number, "بالجمارك")).toMatchObject({ result: "unknown" });
    const { statuses } = await a.b.must<CarrierStatuses>(
      ...([a.b.cookies.admin, "GET", `/api/carriers/${id}/statuses`] as const),
    );
    expect(statuses.filter(({ meaning }) => meaning === null)).toMatchObject([
      { code: "بالجمارك" },
    ]);
  });

  test("سُلّم قسم منها، ثم أعادت الباقي برقم الأصل: الخبر لما رجع", async () => {
    const number = await given();
    await say(number, "out");
    const owner = await a.app.join("07801111111");
    await owner.must("PUT", "rules", { allowOpen: false, allowPartial: true, minPercent: null });
    const support = await a.b.signIn(
      await a.b.addPerson("support", "branch", { branchId: a.b.basra.id }),
    );
    const amounts = `/api/shipments/${number}/amounts`;
    await a.b.must(support, "POST", amounts, {
      ...{ requestId: randomUUID(), amount: 30_000, note: null },
      back: { kind: "partial", pieces: 1, what: "قميص" },
    });
    const { items } = await a.b.must<ShipmentAmounts>(support, "GET", amounts);
    await owner.must("POST", `amounts/${items[0]?.id}/answer`, { answer: "approve" });
    expect(await say(number, "partial", { amount: 30_000 })).toMatchObject({
      result: "applied",
    });
    expect((await say(number, "returned"))?.result).not.toBe("refused");
    const { rows } = await a.b.owner.query(
      "select said_returned_at from carrier_parcels where shipment_id = $1",
      [(await rowOf(`${number}-R1`))?.id],
    );
    expect(rows[0]?.said_returned_at).not.toBeNull();
  });

  test("يؤكد موظفنا ونظامها العدد معاً: لا يتعطل أحدهما", async () => {
    const numbers = [];
    for (let i = 0; i < 10; i++) numbers.push(await a.b.stored({ codAmount: 1000 }));
    let batchId = 0;
    for (const number of numbers) ({ batchId } = await scan(number));
    const { store } = a.b.cookies;
    const path = `/api/carrier-batches/${batchId}`;
    await a.b.must(store, "POST", `${path}/give`, { receiverName: "كرار" });
    const updates = numbers
      .toReversed()
      .map((number) => ({ id: `R-${number}`, number, status: "received", at: now() }));
    const [theirs, ours] = await Promise.all([
      a.call<ApiCarrierResults>("POST", "carrier/updates", { updates }, key),
      a.b.call(store, "POST", `${path}/confirm`, { numbers: null, confirmedBy: "كرار" }),
    ]);
    expect(theirs.status).toBe(200);
    // إذا سبقها نظامها إلى الأخيرة تكون القائمة قد انتهت
    expect([200, 409]).toContain(ours.statusCode);
    for (const number of numbers) expect((await rowOf(number)).holder_type).toBe("carrier");
  });

  test("خبر خطأ لا يوقف ما بعده في الدفعة", async () => {
    const number = await given();
    const updates = [
      { id: "B-1", number: "9999999990", status: "received", at: now() },
      { id: "B-2", number, status: "received", at: now() },
    ];
    const { body } = await a.call<ApiCarrierResults>("POST", "carrier/updates", { updates }, key);
    expect(body.items.map(({ result }) => result)).toEqual(["not_found", "applied"]);
  });
});

describe("من يفتح هذا الباب", () => {
  test("تاجر عادي ومفتاح بلا شركة: لا. وخبر بحقل خطأ يُرد باسم حقله", async () => {
    const said = await a.call("GET", "carrier/parcels", undefined, shopKey);
    expect([said.status, said.body]).toMatchObject([403, { error: { code: "key_not_allowed" } }]);
    const wrong = { updates: [{ id: "x", number: "1", status: "out", at: "اليوم" }] };
    const { status, body } = await a.call("POST", "carrier/updates", wrong, key);
    expect([status, body]).toMatchObject([422, { error: { fields: [{ field: "updates.0.at" }] } }]);
    expect((await a.call("GET", "carrier/parcels", undefined, "no-key")).status).toBe(401);
  });

  test("شركة أخرى لا تقرأ ما ليس لها ولا تغيره، والقسم المطفأ مغلق", async () => {
    const number = await given();
    await a.b.owner.query("update carriers set link = 'manual' where merchant_id = $1", [id]);
    expect((await a.call("GET", "carrier/parcels", undefined, key)).status).toBe(403);
    await a.b.owner.query("update carriers set link = 'theirs' where merchant_id = $1", [id]);
    await a.b.owner.query("update carrier_parcels set status = 'removed' where status = 'given'");
    expect(await say(number, "received")).toMatchObject({ result: "not_found" });
    await a.b.must(a.b.cookies.admin, "PUT", "/api/modules/carriers/switch", {
      ...{ enabled: false, branchId: null, isReady: true },
    });
    expect((await a.call("GET", "carrier/parcels", undefined, key)).status).toBe(404);
  });
});
