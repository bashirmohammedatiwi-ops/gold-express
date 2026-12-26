import type {
  ApiBatch,
  ApiErrorBody,
  ApiShipment,
  ApiShipmentPage,
  NewKey,
  Shipment,
} from "@dahab/shared";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { createMerchantApp, type Device } from "../../../test/merchant-app.ts";

let b: BranchWork;
let app: ReturnType<typeof createMerchantApp>;
let owner: Device;
let live: string;
let next = 0;
const OWNER = "07801111111";

const newKey = async (over: object = {}) => {
  await owner.must("POST", "owner-code");
  await b.owner.query("delete from login_throttle where key like 'code:%'");
  return owner.must<NewKey>("POST", "keys", {
    ...{ name: "المتجر", mode: "live", work: "store", powers: [], storeIds: null, addresses: [] },
    ...{ code: app.codeOf(OWNER), ...over },
  });
};
const call = async <T>(
  method: "GET" | "POST" | "PATCH",
  path: string,
  payload?: object,
  key = live,
) => {
  const res = await b.app.inject({
    ...{ method, url: `/v1/${path}`, headers: { authorization: `Bearer ${key}` } },
    ...(payload && { payload }),
  });
  return { status: res.statusCode, headers: res.headers, body: res.json() as T, res };
};
const order = (over: object = {}) => ({
  reference: `ORDER-${next++}`,
  phone: `0770${String(5_000_000 + next)}`,
  province: "البصرة",
  address: "العشار، قرب جامع الرشيد",
  cod_amount: 45_000,
  ...over,
});
const make = async (over: object = {}) => {
  const { status, body } = await call<ApiShipment>("POST", "shipments", order(over));
  expect(status).toBe(201);
  return body;
};
const refusal = async (over: object, key = live) => {
  const { status, body } = await call<ApiErrorBody>("POST", "shipments", order(over), key);
  const [first] = body.error.fields;
  return { status, code: body.error.code, field: first?.field };
};
const codes = ({ warnings }: ApiShipment) => warnings.map(({ code }) => code);

beforeAll(async () => {
  b = await createBranchWork();
  app = createMerchantApp(b);
  owner = await app.join(OWNER);
  live = (await newKey()).secret;
});
afterAll(async () => {
  vi.restoreAllMocks();
  await b.close();
});

describe("الإنشاء", () => {
  test("خمسة حقول تكفي، وتُعرف المنطقة من أول العنوان", async () => {
    const made = await make();
    expect(made).toMatchObject({
      ...{ status: "new", province: "البصرة", province_code: "basra", fee: 5000, pieces: 1 },
      ...{ area: { id: b.areas.ashar, name: "العشار" }, warnings: [], pending_approval: false },
    });
    expect(made.tracking_url).toMatch(/\/t\/[\w-]{24}$/);
    const ours = await b.must<Shipment>(b.cookies.admin, "GET", `/api/shipments/${made.number}`);
    expect(ours.events[0]?.actorName).toBe("مفتاح المتجر");
  });

  test("إرسال الطلب مرتين يعيد الأولى، ولو معاً", async () => {
    const one = order();
    const sent = await Promise.all(
      [1, 2, 3].map(() => call<ApiShipment>("POST", "shipments", one)),
    );
    expect(new Set(sent.map(({ body }) => body.number)).size).toBe(1);
    expect(sent.map(({ status }) => status).sort()).toEqual([200, 200, 201]);
    const again = await call<ApiShipment>("POST", "shipments", { ...one, cod_amount: 9000 });
    expect(again.body.cod_amount).toBe(45_000);
    expect(codes(again.body)).toEqual(["already_exists"]);
  });

  test("كل خطأ برمز ثابت واسم الحقل، وبلغتين", async () => {
    const wrong: [object, string, string][] = [
      [{ reference: undefined }, "required", "reference"],
      [{ phone: "12345" }, "invalid_phone", "phone"],
      [{ phone: 7701234567 }, "wrong_type", "phone"],
      [{ province: "دمشق" }, "unknown_province", "province"],
      [{ area_id: b.areas.mosul }, "unknown_area", "area_id"],
      [{ cod_amount: "45000" }, "wrong_type", "cod_amount"],
      [{ cod_amount: 45 }, "invalid_amount", "cod_amount"],
      [{ cod_amount: 45_100 }, "invalid_amount", "cod_amount"],
      [{ cod_amount: 0 }, "declared_value_required", "declared_value"],
      [{ cod_amount: 300_000 }, "declared_value_required", "declared_value"],
      [{ cod_amount: 300_000, declared_value: 1000 }, "declared_value_too_low", "declared_value"],
      [{ address: "ب" }, "too_short", "address"],
      [{ pieces: 5000 }, "out_of_range", "pieces"],
      [{ store_id: 999 }, "unknown_store", "store_id"],
      [{ province: "كربلاء", address: "حي الحر", area_id: 1 }, "unknown_area", "area_id"],
    ];
    for (const [over, code, field] of wrong) {
      expect(await refusal(over)).toEqual({ status: 422, code, field });
    }
    const { body } = await call<ApiErrorBody>("POST", "shipments", { phone: "1", cod_amount: -5 });
    expect(body.error.fields.map(({ field }) => field)).toEqual(
      expect.arrayContaining(["reference", "phone", "province", "address", "cod_amount"]),
    );
    expect(body.error.message_en).toMatch(/[a-z]/i);
  });

  test("تُقبل وفيها تنبيه: مكررة، أو أقل من الأجرة، أو فيها حقل لا نعرفه", async () => {
    const first = await make({ phone: "07709990001" });
    expect(codes(first)).toEqual([]);
    expect(codes(await make({ phone: "07709990001" }))).toEqual(["possible_duplicate"]);
    expect(codes(await make({ cod_amount: 2000 }))).toEqual(["below_fee"]);
    expect(codes(await make({ colour: "أحمر" }))).toEqual(["unknown_fields"]);
  });

  test("القيمة العالية تنتظر مدير الفرع", async () => {
    const made = await make({ cod_amount: 1_500_000, declared_value: 1_500_000 });
    expect(made).toMatchObject({ status: "new", pending_approval: true });
  });

  test("العنوان غير الواضح يُقبل، ونتذكر ما اختاره موظفنا لهذا الاسم", async () => {
    const vague = { area: "منطقة السوق الكبير", address: "خلف الجامع" };
    const made = await make(vague);
    expect(made).toMatchObject({ area: null, fee: null });
    expect(codes(made)).toEqual(["area_unknown"]);
    await b.must(b.cookies.admin, "PATCH", `/api/shipments/${made.number}`, {
      areaId: b.areas.zubair,
    });
    expect(await make(vague)).toMatchObject({ area: { id: b.areas.zubair }, fee: 5000 });
  });

  test("اسم المحافظة في حقل المنطقة لا يمنع قراءة العنوان", async () => {
    expect((await make({ area: "البصرة" })).area?.id).toBe(b.areas.ashar);
  });

  test("الدفعة: تُحفظ الصحيحة ويعود سبب كل مرفوضة بترتيبها", async () => {
    const shipments = [order(), order({ phone: "1" }), order(), order({ province: "س" })];
    const { status, body } = await call<ApiBatch>("POST", "shipments", { shipments });
    expect(status).toBe(200);
    expect(body).toMatchObject({ created: 2, refused: 2 });
    expect(body.results.map(({ error }) => error?.code ?? null)).toEqual([
      ...[null, "invalid_phone", null, "unknown_province"],
    ]);
    expect(body.results.map(({ reference }) => reference)).toEqual(
      shipments.map(({ reference }) => reference),
    );
    const many = { shipments: Array.from({ length: 101 }, () => order()) };
    expect((await call<ApiErrorBody>("POST", "shipments", many)).body.error.code).toBe(
      "batch_size",
    );
  });
});

describe("بعد الإنشاء", () => {
  test("تُقرأ برقمها ومعها خطواتها، وبرقم الطلب", async () => {
    const made = await make();
    const { body } = await call<ApiShipmentPage>("GET", `shipments/${made.number}`);
    expect(body.timeline.map(({ text }) => text)).toEqual(["أُنشئت"]);
    const found = await call<{ items: ApiShipment[] }>(
      "GET",
      `shipments?reference=${made.reference}`,
    );
    expect(found.body.items.map(({ number }) => number)).toEqual([made.number]);
  });

  test("يُعدّل ما أُرسل وحده، وتتبعه الأجرة، وتُفحص المبالغ معاً", async () => {
    const { number } = await make({ notes: "اتصل قبل الوصول" });
    const edit = (body: object) => call<ApiShipment>("PATCH", `shipments/${number}`, body);
    expect((await edit({ cod_amount: 60_000 })).body).toMatchObject({
      ...{ cod_amount: 60_000, notes: "اتصل قبل الوصول", area: { id: b.areas.ashar } },
    });
    const moved = await edit({ province: "نينوى", address: "الزهور، شارع 5" });
    expect(moved.body).toMatchObject({ province_code: "nineveh", area: { id: b.areas.mosul } });
    expect((await edit({ province: "نينوى", area: "لا نعرفها" })).body).toMatchObject({
      ...{ area: null, fee: null },
    });
    const refused = await call<ApiErrorBody>("PATCH", `shipments/${number}`, {
      cod_amount: 400_000,
    });
    expect(refused.body.error.code).toBe("declared_value_required");
  });

  test("تُلغى قبل الاستلام فقط", async () => {
    const [first, second] = [await make(), await make()];
    const cancelled = await call<ApiShipment>("POST", `shipments/${first.number}/cancel`);
    expect(cancelled.body.status).toBe("cancelled");
    await b.owner.query("update shipments set status = 'picked_up' where number = $1", [
      second.number,
    ]);
    const { status, body } = await call<ApiErrorBody>("POST", `shipments/${second.number}/cancel`);
    expect([status, body.error.code]).toEqual([409, "already_picked_up"]);
  });

  test("ملصقها PDF", async () => {
    const { number } = await make();
    const res = await b.app.inject({
      ...{ method: "GET", url: `/v1/shipments/${number}/label` },
      headers: { authorization: `Bearer ${live}` },
    });
    expect(res.headers["content-type"]).toBe("application/pdf");
    expect(res.rawPayload.subarray(0, 5).toString()).toBe("%PDF-");
  });

  test("المناطق والأجرة قبل الإنشاء", async () => {
    const areas = await call<{ items: { name: string }[] }>("GET", "areas");
    expect(areas.body.items.map(({ name }) => name)).toContain("العشار");
    const quote = await call<{ fee: number }>("POST", "quotes", {
      province: "basra",
      area: "الزبير",
    });
    expect(quote.body).toMatchObject({ fee: 5000, area: { id: b.areas.zubair } });
    const vague = await call<ApiErrorBody>("POST", "quotes", { province: "basra", area: "؟؟" });
    expect(vague.body.error.code).toBe("unknown_area");
  });
});

describe("العزل والصلاحيات", () => {
  test("بلا مفتاح أو بمفتاح خطأ أو بكوكي التاجر: 401", async () => {
    const urls = [{}, { authorization: "Bearer dahab_live_x" }, { authorization: `Basic ${live}` }];
    for (const headers of urls) {
      const res = await b.app.inject({ method: "GET", url: "/v1/areas", headers });
      expect(res.statusCode).toBe(401);
      expect(res.json().error.code).toBe("bad_key");
    }
    const res = await b.app.inject({
      ...{ method: "GET", url: "/v1/areas", cookies: owner.cookies },
    });
    expect(res.statusCode).toBe(401);
  });

  test("المفتاح لا يفتح تطبيق التاجر ولا لوحتنا", async () => {
    for (const url of ["/api/merchant-app/me", "/api/shipments"]) {
      const res = await b.app.inject({ url, headers: { authorization: `Bearer ${live}` } });
      expect(res.statusCode).toBe(401);
    }
  });

  test("لا يُستعمل من صفحة في متصفح", async () => {
    const res = await b.app.inject({
      ...{ method: "POST", url: "/v1/shipments", payload: order() },
      headers: { authorization: `Bearer ${live}`, origin: "https://shop.example" },
    });
    expect([res.statusCode, res.json().error.code]).toEqual([403, "forbidden"]);
  });

  test("شحنة تاجر آخر كأنها غير موجودة", async () => {
    const other = await b.create({ merchantId: b.shop2 });
    for (const [method, path] of [
      ["GET", ""],
      ["GET", "/label"],
      ["POST", "/cancel"],
      ["PATCH", ""],
    ] as const) {
      const body = method === "PATCH" ? { pieces: 2 } : undefined;
      const res = await call<ApiErrorBody>(method, `shipments/${other}${path}`, body);
      expect([res.status, res.body.error.code]).toEqual([404, "not_found"]);
    }
  });

  test("مفتاح المتابعة يقرأ ولا ينشئ ولا يرى الأجرة، ومفتاح المحاسبة لا يرى الشحنات", async () => {
    const { number } = await make();
    const view = (await newKey({ work: "view", name: "شاشة" })).secret;
    expect((await call<ApiShipment>("GET", `shipments/${number}`, undefined, view)).body.fee).toBe(
      null,
    );
    expect(await refusal({}, view)).toMatchObject({ status: 403, code: "key_not_allowed" });
    const books = (await newKey({ work: "accounts", name: "محاسبة" })).secret;
    expect((await call("GET", `shipments/${number}`, undefined, books)).status).toBe(403);
  });

  test("التاجر الموقوف يقرأ ولا ينشئ", async () => {
    const { number } = await make();
    await b.owner.query("update merchants set is_active = false where id = $1", [b.shop]);
    expect(await refusal({})).toMatchObject({ status: 403, code: "merchant_stopped" });
    expect((await call("GET", `shipments/${number}`)).status).toBe(200);
    await b.owner.query("update merchants set is_active = true where id = $1", [b.shop]);
  });

  test("مفتاح متجر لا يرى غيره، والرقم نفسه في متجرين طلبان", async () => {
    const store = async (name: string) =>
      (
        await b.must<{ id: number }>(b.cookies.admin, "POST", `/api/merchants/${b.shop}/stores`, {
          ...{ name, branchId: b.najaf.id, address: null },
        })
      ).id;
    const [one, two] = [await store("الكرادة"), await store("المنصور")];
    expect(await refusal({})).toMatchObject({ code: "store_required" });
    const first = await make({ store_id: one, reference: "1001" });
    const second = await make({ store_id: two, reference: "1001" });
    expect(second.number).not.toBe(first.number);

    const key = (await newKey({ storeIds: [two], name: "المنصور" })).secret;
    const his = await call<ApiShipment>("POST", "shipments", order(), key);
    expect(his.body.store_id).toBe(two);
    expect((await call("GET", `shipments/${first.number}`, undefined, key)).status).toBe(404);
    expect(await refusal({ store_id: one }, key)).toMatchObject({ code: "unknown_store" });
  });
});

describe("السجل والاستعمال الغريب", () => {
  test("يُكتب ما غيّر وما رُفض، بلا هاتف كامل", async () => {
    const phone = "07709998887";
    await call("GET", "areas");
    await call("POST", "shipments", order({ phone, store_id: 999, reference: "LOG-1" }));
    await vi.waitFor(async () => {
      const { rows } = await b.owner.query(
        "select method, status, code, note from api_requests order by id desc limit 1",
      );
      expect(rows).toEqual([
        { method: "POST", status: 422, code: "unknown_store", note: "LOG-1 · 0770•••8887" },
      ]);
    });
    const reads = await b.owner.query("select from api_requests where method='GET' and status=200");
    expect(reads.rowCount).toBe(0);
  });

  test("قفزة مفاجئة توقف المفتاح، وبعد أن يعيده صاحبه لا يتوقف في يومه", async () => {
    const { key, secret } = await newKey({ name: "قفزة", storeIds: null });
    const count = (n: number) =>
      b.owner.query(
        `update merchant_keys set created_that_day = $1,
           counted_day = (now() at time zone 'Asia/Baghdad')::date where member_id = $2`,
        [n, key.id],
      );
    const [store] = (await b.owner.query("select id from stores limit 1")).rows;
    const send = () =>
      call<ApiErrorBody>("POST", "shipments", order({ store_id: store.id }), secret);
    await count(999);
    expect((await send()).status).toBe(201);
    expect((await send()).body.error.code).toBe("key_paused");
    await owner.must("POST", `keys/${key.id}/resume`);
    await count(1499);
    expect((await send()).status).toBe(201);
    expect((await send()).status).toBe(201);
  });
});
