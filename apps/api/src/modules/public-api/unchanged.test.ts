/**
 * نسخة v1 كما يعرفها من ارتبط بها: كل حقل كان في الجواب باقٍ باسمه وقيمته، وما زاد زيادة وحدها.
 * القوائم هنا مكتوبة باليد كما نُشرت. لا تُصلح لتوافق الكود: يُصلح الكود ليوافقها.
 */
import type { ApiEvents, ApiShipment, ApiShipmentList, NewKey } from "@dahab/shared";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { type ApiWorld, createApiWorld } from "../../../test/api-world.ts";

let a: ApiWorld;
let live: NewKey;
let trial: NewKey;
beforeAll(async () => {
  a = await createApiWorld();
  live = await a.newKey();
  trial = await a.newKey({ mode: "test" });
});
afterAll(() => a.b.close());

const SENT = {
  ...{ reference: "OLD-1", name: "مريم حسن", phone: "07709990011", phone2: null },
  ...{ province: "البصرة", area: "العشار", address: "العشار، قرب الجامع", cod_amount: 45_000 },
  ...{ declared_value: 60_000, pieces: 2, description: "عباية", notes: "بعد العصر" },
  allow_open: true,
};
const PUBLISHED = () => ({
  ...{ reference: "OLD-1", store_id: null, status: "new", status_text: "جاهزة للاستلام" },
  ...{ is_returning: false, needs: null, pending_approval: false },
  ...{ name: "مريم حسن", phone: "07709990011", phone2: null },
  ...{ province: "البصرة", province_code: "basra", area: { id: a.b.areas.ashar, name: "العشار" } },
  ...{ address: "العشار، قرب الجامع", cod_amount: 45_000, declared_value: 60_000, fee: 5000 },
  ...{ pieces: 2, description: "عباية", notes: "بعد العصر", allow_open: true },
  ...{ failure_reason: null, failure_text: null, postponed_to: null, warnings: [] },
});
const MADE = ["number", "tracking_url", "label_url", "created_at", "status_changed_at"];
/** ما أُضيف بعد النشر. الحقل الجديد يُكتب هنا، ولا يخرج منه شيء */
const ADDED = { order: null, courier: null, delivery_photo_url: null };

describe.each(["live", "test"] as const)("بالمفتاح %s", (mode) => {
  const call = <T>(method: "GET" | "POST" | "PATCH", path: string, body?: object) =>
    a.call<T>(method, path, body, (mode === "live" ? live : trial).secret);

  test("الإنشاء والقراءة والقائمة والدفعة بالحقول نفسها", async () => {
    const { status, body: made } = await call<ApiShipment>("POST", "shipments", SENT);
    expect(status).toBe(201);
    const { number, tracking_url, label_url, created_at, status_changed_at, ...rest } = made;
    expect(rest).toEqual({ ...PUBLISHED(), ...ADDED });
    for (const one of [number, tracking_url, label_url, created_at, status_changed_at]) {
      expect(one).toEqual(expect.any(String));
    }
    const { body: page } = await call<Record<string, unknown>>("GET", `shipments/${number}`);
    expect(page).toEqual({ ...made, timeline: [{ at: expect.any(String), text: "أُنشئت" }] });
    const { body: list } = await call<ApiShipmentList>("GET", "shipments?reference=OLD-1");
    expect(list).toEqual({ items: [made], next: null });

    const again = await call("POST", "shipments", { shipments: [SENT, { reference: "X" }] });
    expect(again.body).toMatchObject({
      ...{ created: 0, refused: 1 },
      results: [
        { reference: "OLD-1", shipment: { number }, error: null },
        { reference: "X", shipment: null, error: { code: "required" } },
      ],
    });
    const edited = await call<ApiShipment>("PATCH", `shipments/${number}`, { notes: "صباحاً" });
    expect(edited.body).toEqual({ ...made, notes: "صباحاً" });
    const cancelled = await call<ApiShipment>("POST", `shipments/${number}/cancel`, {});
    expect(Object.keys(cancelled.body).sort()).toEqual(
      [...MADE, ...Object.keys(PUBLISHED()), ...Object.keys(ADDED)].sort(),
    );
  });
});

test("من كان يرسل موقعاً لا نعرفه تُقبل شحنته كما كانت", async () => {
  const { status, body } = await a.call<ApiShipment>(
    ...(["POST", "shipments", a.order({ location: "العشار" }), live.secret] as const),
  );
  expect([status, body.warnings.length]).toEqual([201, 1]);
});

test("الإشعار بحقوله نفسها، وما زاد زيادة", async () => {
  const { body: made } = await a.call<ApiShipment>("POST", "shipments", a.order(), trial.secret);
  await a.call("POST", `test/shipments/${made.number}/move`, { step: "picked_up" }, trial.secret);
  await a.settled();
  const { body } = await a.call<ApiEvents>("GET", "events", undefined, trial.secret);
  const { data, ...event } = body.items.at(-1) ?? {};
  expect(event).toEqual({
    ...{ id: expect.any(Number), type: "shipment.picked_up", created_at: expect.any(String) },
    merchant_id: a.b.shop,
  });
  expect(data).toEqual({
    ...{ number: made.number, reference: made.reference, store_id: null, status: "picked_up" },
    ...{ status_text: "استلمناها منك", is_returning: false, cod_amount: 45_000, part_of: null },
    ...{ failure_reason: null, failure_text: null, postponed_to: null, ...ADDED },
  });
});
