/** قيمة البضاعة وصورتها عند إضافة الشحنة، كما يطلبها فرع المصدر من كل من يضيف */
import { randomUUID } from "node:crypto";
import type { GoodsAsked, OwnShipment, Photo, Shipment, StaffUpload } from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { createMerchantApp, type Device } from "../../../test/merchant-app.ts";
import { newPhoto } from "../../../test/photo.ts";

let w: BranchWork;
let owner: Device;
beforeAll(async () => {
  w = await createBranchWork();
  owner = await createMerchantApp(w).join("07801111111");
});
beforeEach(async () => {
  await rules({});
  await w.owner.query("truncate photos restart identity cascade");
});
afterAll(async () => {
  vi.restoreAllMocks();
  await w.close();
});

const rules = (own: object, branchId: number | null = w.najaf.id) =>
  w.must(w.cookies.admin, "PUT", "/api/work-rules", { branchId, rules: own, daysOff: null });
const body = (over: object = {}) => ({
  ...{ requestId: randomUUID(), storeId: null, reference: null, recipientName: "أم حسين" },
  ...{ recipientPhone: "07701234567", recipientPhone2: null, governorate: "basra" },
  ...{ areaId: w.areas.ashar, address: "قرب الجسر", codAmount: 50_000, declaredValue: null },
  ...{ pieces: 1, description: null, notes: null, allowOpen: false, ...over },
});
const add = (over: object = {}, cookie = w.cookies.najafStore) =>
  w.call(cookie, "POST", "/api/shipments", { ...body(), merchantId: w.shop, ...over });
const addOwn = (over: object = {}) => owner.call("POST", "shipments", body(over));
const shoot = async (cookie = w.cookies.najafStore, merchantId = w.shop, bytes?: Buffer) =>
  w.app.inject({
    ...{ method: "POST", url: `/api/shipments/photos?merchantId=${merchantId}` },
    ...{ cookies: { dahab_session: cookie }, payload: bytes ?? (await newPhoto()) },
    headers: { "content-type": "image/jpeg" },
  });
const photo = async (bytes?: Buffer): Promise<number> =>
  (await shoot(undefined, undefined, bytes)).json<Photo>().id;
const REQUIRED = 2;
const RANGE = 3;

describe("ما يُسأل عنه", () => {
  test("بلا تغيير القيمة اختيارية ولا تُطلب صورة، كما كان", async () => {
    const asked = `/api/shipments/asked?merchantId=${w.shop}`;
    expect(await w.must<GoodsAsked>(w.cookies.najafStore, "GET", asked)).toEqual({
      ...{ value: "optional", photo: "off", from: 250_000, to: 1_000_000_000 },
    });
    expect((await add()).statusCode).toBe(201);
    await rules({ goodsPhoto: REQUIRED });
    expect((await w.must<GoodsAsked>(w.cookies.najafStore, "GET", asked)).photo).toBe("required");
    expect(await owner.must<GoodsAsked>("GET", "goods-asked")).toMatchObject({ photo: "required" });
    // فرع التوصيل لا يغيّر ما يطلبه فرع المصدر
    await rules({});
    await rules({ goodsPhoto: REQUIRED }, w.basra.id);
    expect((await add()).statusCode).toBe(201);
    await rules({}, w.basra.id);
  });

  test("لا يعرفه من لا يضيف شحنات هذا التاجر", async () => {
    const asked = `/api/shipments/asked?merchantId=${w.shop}`;
    expect((await w.call(w.cookies.witness, "GET", asked)).statusCode).toBe(403);
    expect((await w.call(w.cookies.mosulManager, "GET", asked)).statusCode).toBe(422);
  });

  test("في السجل والملف بكلماته لا برقمه", async () => {
    await rules({ goodsPhoto: REQUIRED, labelSecondPhone: 1 });
    const { rows } = await w.owner.query(
      "select after from audit_log where action = 'work_rules.updated' order by id desc limit 1",
    );
    expect(rows[0].after).toMatchObject({
      "صورة البضاعة عند إضافة الشحنة": "لازمة",
      "هاتف الزبون الثاني على الملصق": "يُطبع",
    });
  });
});

describe("القيمة", () => {
  test("لازمة: تُرفض بلا قيمة من اللوحة والتطبيق، وتُقبل بها", async () => {
    await rules({ goodsValue: REQUIRED });
    expect((await add()).json().fields.declaredValue).toContain("يطلبها فرعنا");
    expect((await addOwn()).json().fields.declaredValue).toContain("يطلبها فرعنا");
    expect((await add({ declaredValue: 60_000 })).statusCode).toBe(201);
    expect((await addOwn({ declaredValue: 60_000 })).statusCode).toBe(201);
  });

  test("لازمة ضمن مبلغ: الحدّان منها، وما قبلهما وبعدهما بلا سؤال", async () => {
    await rules({ goodsValue: RANGE, goodsFrom: 100_000, goodsTo: 200_000 });
    for (const [codAmount, status] of [
      [99_750, 201],
      [100_000, 422],
      [200_000, 422],
      [200_250, 201],
    ]) {
      expect((await add({ codAmount })).statusCode, String(codAmount)).toBe(status);
    }
  });
});

describe("الصورة", () => {
  test("لازمة: لا تُحفظ بلا صورة، وتظهر مع الشحنة لنا وللتاجر", async () => {
    await rules({ goodsPhoto: REQUIRED });
    expect((await add()).json().fields.photoIds).toContain("صوّر البضاعة");
    const id = await photo();
    const res = await add({ photoIds: [id] });
    expect(res.statusCode).toBe(201);
    const { number } = res.json<Shipment>();
    const seen = await owner.must<OwnShipment>("GET", `shipments/${number}`);
    expect(seen.photos.map((one) => one.id)).toEqual([id]);
    expect((await w.call(w.cookies.najafStore, "GET", `/api/photos/${id}`)).statusCode).toBe(200);
    expect((await w.call(w.cookies.mosulManager, "GET", `/api/photos/${id}`)).statusCode).toBe(404);
  });

  test("ضمن مبلغ: المدفوعة مسبقاً تُعرف بقيمتها المعلنة", async () => {
    await rules({ goodsPhoto: RANGE, goodsFrom: 300_000, goodsTo: 900_000 });
    expect((await add({ codAmount: 0, declaredValue: 100_000 })).statusCode).toBe(201);
    expect((await add({ codAmount: 0, declaredValue: 400_000 })).statusCode).toBe(422);
  });

  test("صورة شحنة أخرى أو تاجر آخر أو موظف آخر لا تُقبل", async () => {
    const id = await photo();
    expect((await add({ photoIds: [id] })).statusCode).toBe(201);
    expect((await add({ photoIds: [id] })).json().fields.photoIds).toContain("شحنة أخرى");
    const his = await photo();
    expect((await add({ photoIds: [his], merchantId: w.shop2 })).statusCode).toBe(422);
    expect((await add({ photoIds: [his] }, w.cookies.admin)).statusCode).toBe(422);
    expect((await addOwn({ photoIds: [his] })).statusCode).toBe(422);
    expect((await add({ photoIds: [999_999] })).statusCode).toBe(422);
  });

  test("شحنتان معاً من صورة واحدة: واحدة فقط تأخذها", async () => {
    const id = await photo();
    const both = await Promise.all([add({ photoIds: [id] }), add({ photoIds: [id] })]);
    expect(both.map(({ statusCode }) => statusCode).sort()).toEqual([201, 422]);
  });

  test("إرسال الصورة مرتين لا يكررها، ولا يرفعها من لا يضيف له", async () => {
    const bytes = await newPhoto();
    expect(await photo(bytes)).toBe(await photo(bytes));
    expect((await shoot(w.cookies.mosulManager)).statusCode).toBe(422);
    expect((await shoot(w.cookies.witness)).statusCode).toBe(403);
    expect((await shoot(undefined, undefined, Buffer.from("ليست صورة"))).statusCode).toBe(422);
  });

  test("التاجر من تطبيقه: نسخة قديمة تُقبل بلا صورة، والجديدة تُسأل عنها", async () => {
    await rules({ goodsPhoto: REQUIRED });
    expect((await addOwn()).statusCode).toBe(201);
    expect((await addOwn({ photoIds: [] })).json().fields.photoIds).toContain("صوّر البضاعة");
    const id = await owner.photo();
    const made = await addOwn({ photoIds: [id] });
    expect(made.json<OwnShipment>().photos.map((one) => one.id)).toEqual([id]);
  });
});

test("ملف إكسل: السطر بلا قيمة يُوقف وقت المعاينة، ولا تُطلب له صورة", async () => {
  await rules({ goodsValue: REQUIRED, goodsPhoto: REQUIRED });
  const csv = [
    "الاسم,الهاتف,المحافظة,المنطقة,العنوان,المبلغ,قيمة البضاعة",
    "سعاد,07701110001,البصرة,العشار,قرب السوق,45000,",
    "ليلى,07701110002,البصرة,العشار,قرب السوق,45000,50000",
  ].join("\n");
  const url = `/api/shipment-uploads?name=a.csv&merchantId=${w.shop}`;
  const res = await w.app.inject({
    ...{ method: "POST", url, payload: Buffer.from(csv) },
    ...{ cookies: { dahab_session: w.cookies.najafStore } },
    headers: { "content-type": "application/octet-stream" },
  });
  const upload = res.json<StaffUpload>();
  expect(upload).toMatchObject({ ready: 1, refused: 1 });
  const url2 = `/api/shipment-uploads/${upload.id}/create`;
  const made = await w.must(w.cookies.najafStore, "POST", url2, { withDoubtful: false });
  expect(made).toMatchObject({ created: 1, left: 0 });
});
