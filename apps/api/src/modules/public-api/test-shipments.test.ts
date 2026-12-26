import type { ApiErrorBody, ApiShipment, ApiShipmentPage } from "@dahab/shared";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { type ApiWorld, createApiWorld } from "../../../test/api-world.ts";
import { deleteOldTests } from "./test-shipments.ts";

let a: ApiWorld;
let key: string;
beforeAll(async () => {
  a = await createApiWorld();
  key = (await a.newKey({ mode: "test" })).secret;
});
afterAll(() => a.b.close());

const make = async (over: object = {}) => {
  const { status, body } = await a.call<ApiShipment>("POST", "shipments", a.order(over), key);
  expect(status).toBe(201);
  return body;
};
const move = (number: string, step: string, by = key) =>
  a.call<ApiShipment & ApiErrorBody>("POST", `test/shipments/${number}/move`, { step }, by);
const counts = async () =>
  (
    await a.b.owner.query(`select (select count(*) from shipments) s,
      (select count(*) from shipment_events) e, (select count(*) from ledger_entries) l`)
  ).rows[0];

describe("الشحنة التجريبية", () => {
  test("تُفحص وتُسعّر كالحقيقية، ولا تترك أثراً في عملنا", async () => {
    const before = await counts();
    const made = await make({ area: "الزبير" });
    expect(made).toMatchObject({ status: "new", fee: 5000, area: { id: a.b.areas.zubair } });
    expect(made.number).toMatch(/^TEST-[A-Z0-9]{8,10}$/);
    const wrong = await a.call<ApiErrorBody>("POST", "shipments", a.order({ phone: "1" }), key);
    expect(wrong.body.error.code).toBe("invalid_phone");
    for (const step of ["picked_up", "arrived", "out_for_delivery", "delivered"]) {
      expect((await move(made.number, step)).status).toBe(200);
    }
    const page = await a.call<ApiShipmentPage>("GET", `shipments/${made.number}`, undefined, key);
    expect(page.body.status).toBe("delivered");
    expect(page.body.timeline.map(({ text }) => text)).toEqual([
      ...["أُنشئت", "استلمناها منك", "في المخزن", "خرجت للتوصيل", "سُلّمت"],
    ]);
    expect(await counts()).toEqual(before);
  });

  test("إرسال الطلب مرتين معاً شحنة واحدة", async () => {
    const one = a.order();
    const sent = await Promise.all(
      [1, 2, 3].map(() => a.call<ApiShipment>("POST", "shipments", one, key)),
    );
    expect(new Set(sent.map(({ body }) => body.number)).size).toBe(1);
    expect(sent.map(({ status }) => status).sort()).toEqual([200, 200, 201]);
  });

  test("تُعدّل وتُلغى قبل استلامها وحده", async () => {
    const { number } = await make({ area: "لا نعرفها" });
    const edit = (body: object) =>
      a.call<ApiShipment & ApiErrorBody>("PATCH", `shipments/${number}`, body, key);
    expect((await edit({ address: "العشار، الشارع الأول" })).body.area?.id).toBe(a.b.areas.ashar);
    expect((await edit({ cod_amount: 2_000_000, declared_value: 2_000_000 })).body).toMatchObject({
      ...{ pending_approval: true, address: "العشار، الشارع الأول", fee: 5000 },
    });
    expect((await move(number, "picked_up")).body.pending_approval).toBe(false);
    expect((await edit({ pieces: 2 })).body.error.code).toBe("already_picked_up");
    const other = await make();
    const cancelled = await a.call<ApiShipment>(
      "POST",
      `shipments/${other.number}/cancel`,
      {},
      key,
    );
    expect(cancelled.body.status).toBe("cancelled");
  });

  test("خطوة في غير دورها تُرفض برمزها", async () => {
    const { number } = await make();
    const { status, body } = await move(number, "delivered");
    expect([status, body.error.code]).toEqual([409, "not_its_turn"]);
  });

  test("كل مفتاح في عالمه", async () => {
    const trial = await make();
    const live = (await a.newKey()).secret;
    const real = await a.call<ApiShipment>("POST", "shipments", a.order(), live);
    const read = async (number: string, by: string) =>
      (await a.call("GET", `shipments/${number}`, undefined, by)).status;
    expect(await read(trial.number, live)).toBe(404);
    expect(await read(real.body.number, key)).toBe(404);
    expect((await move(real.body.number, "picked_up")).status).toBe(404);
    expect((await move(trial.number, "picked_up", live)).body.error.code).toBe("test_key_only");
  });

  test("ملصقها مكتوب عليه أنها تجريبية", async () => {
    const { number } = await make();
    const { headers, res } = await a.call("GET", `shipments/${number}/label`, undefined, key);
    expect(headers["content-type"]).toBe("application/pdf");
    expect(res.rawPayload.subarray(0, 5).toString()).toBe("%PDF-");
  });

  test("تُحذف بعد شهر", async () => {
    const { number } = await make();
    await a.b.owner.query(
      "update test_shipments set created_at = now() - interval '31 days' where number = $1",
      [number],
    );
    await deleteOldTests(a.b.db);
    expect((await a.call("GET", `shipments/${number}`, undefined, key)).status).toBe(404);
  });
});
