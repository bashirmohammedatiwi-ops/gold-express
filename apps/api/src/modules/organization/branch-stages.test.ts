import type { ApiErrorBody, ApiShipment, OwnShipment, Upload } from "@dahab/shared";
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from "vitest";
import writeXlsxFile from "write-excel-file/node";
import { type ApiWorld, createApiWorld } from "../../../test/api-world.ts";
import type { BranchWork } from "../../../test/branch-work.ts";

let a: ApiWorld;
let b: BranchWork;
let live: string;

const change = (branchId: number, over: object) =>
  b.call(b.cookies.admin, "PATCH", `/api/branches/${branchId}`, over);
const areas = async () => (await a.owner.must<{ id: number }[]>("GET", "areas")).map((x) => x.id);
const viaApi = (over: object = {}) =>
  a.call<ApiShipment & ApiErrorBody>("POST", "shipments", a.order(over), live);
const PAUSED = { pausedReason: "فرق نقد غير مفسر" };

beforeAll(async () => {
  a = await createApiWorld();
  ({ b } = a);
  live = (await a.newKey()).secret;
});
afterEach(() =>
  b.owner.query("update branches set stage = 'working', paused_reason = null, is_active = true"),
);
afterAll(async () => {
  vi.restoreAllMocks();
  await b.close();
});

describe("منطقة لا يستقبل فرعها شحنات جديدة", () => {
  test.each([
    ["لم يبدأ", "stage = 'not_started'"],
    ["أوقف الجديد", "paused_reason = 'عطل'"],
    ["متوقف كله", "is_active = false"],
  ])("فرع %s: لا تظهر للتاجر، وتُرفض من الربط ومن الملف بسببها", async (_, set) => {
    expect(await areas()).toContain(b.areas.ashar);
    await b.owner.query(`update branches set ${set} where id = $1`, [b.basra.id]);

    expect(await areas()).not.toContain(b.areas.ashar);
    const listed = await a.call<{ items: { id: number }[] }>("GET", "fees", undefined, live);
    expect(listed.body.items.map(({ id }) => id)).not.toContain(b.areas.ashar);
    for (const over of [{}, { area: "العشار" }, { area_id: b.areas.ashar }]) {
      const { status, body } = await viaApi(over);
      expect([status, body.error.code]).toEqual([422, "area_not_served"]);
    }
    const file = await writeXlsxFile(
      [
        ["الاسم", "الهاتف", "المحافظة", "المنطقة", "العنوان", "المبلغ"],
        ["مريم", "07705550199", "البصرة", "العشار", "قرب جامع الرشيد", "45000"],
      ].map((cells) => cells.map((value) => ({ value, type: String }))),
    ).toBuffer();
    const { statusCode, body } = await b.app.inject({
      ...{ method: "POST", url: "/api/merchant-app/shipment-uploads?name=x.xlsx", payload: file },
      ...{ cookies: a.owner.cookies, headers: { "content-type": "application/octet-stream" } },
    });
    expect([statusCode, body]).toEqual([201, expect.stringContaining("لا نوصل إلى هذه المنطقة")]);
    expect(JSON.parse(body) as Upload).toMatchObject({ ready: 0, refused: 1 });
    await expect(b.create()).rejects.toThrow(/لا نوصل إلى هذه المنطقة/);
  });

  test("شحنة قبل الإيقاف تكتمل: يُصحح عنوانها في منطقتها، ولا تُنقل إلى فرع متوقف", async () => {
    const toBasra = await b.create();
    const toMosul = await b.create({ governorate: "nineveh", areaId: b.areas.mosul });
    expect((await change(b.basra.id, PAUSED)).statusCode).toBe(200);
    const edit = (number: string, over: object) =>
      b.call(b.cookies.najafStore, "PATCH", `/api/shipments/${number}`, over);
    expect((await edit(toBasra, { address: "خلف المدرسة" })).statusCode).toBe(200);
    const moved = await edit(toMosul, { governorate: "basra", areaId: b.areas.ashar });
    expect(moved.body).toMatch(/لا نوصل إلى هذه المنطقة/);
    await b.mustAct(b.cookies.najafStore, toBasra, "warehouse_in");
  });
});

test("فرع أوقف الجديد لا تخرج منه شحنة جديدة، ويعود بمسح السبب", async () => {
  await change(b.najaf.id, PAUSED);
  const send = () =>
    a.owner.call("POST", "quote", { storeId: null, areaId: b.areas.ashar }).then((r) => r.body);
  expect(await send()).toMatch(/لا يستقبل شحنات جديدة الآن/);
  expect(await send()).not.toContain(PAUSED.pausedReason);
  await change(b.najaf.id, { pausedReason: null });
  expect(JSON.parse(await send()) as OwnShipment).toHaveProperty("fee");
});

describe("فرع الانطلاق لا يستقبل، والمنطقة لم تُعرف", () => {
  const UNKNOWN = { area: "حي لا نعرفه" };
  test.each([
    ["لم يبدأ", "stage = 'not_started'"],
    ["أوقف الجديد", "paused_reason = 'عطل'"],
    ["يستلم ويسلّم فقط", "stage = 'handover'"],
    ["متوقف كله", "is_active = false"],
  ])("فرع %s: لا تدخل من الربط ولا من الموظف، والسبب فرعه لا منطقته", async (_, set) => {
    expect((await viaApi(UNKNOWN)).status).toBe(201);
    await b.owner.query(`update branches set ${set} where id = $1`, [b.najaf.id]);
    const { status, body } = await viaApi(UNKNOWN);
    expect([status, body.error]).toEqual([
      422,
      expect.objectContaining({ code: "origin_not_accepting", fields: [] }),
    ]);
    await expect(b.create({ areaId: null })).rejects.toThrow(
      /origin_not_accepting|unauthenticated/,
    );
  });

  test("استلمناها قبل أن تُعرف منطقتها، ثم أوقف فرع المنطقة الجديد: تُحدد وتكتمل", async () => {
    const fresh = await b.create({ areaId: null });
    const held = await b.stored({ areaId: null });
    await change(b.basra.id, PAUSED);
    const place = async (number: string) => {
      const over = { governorate: "basra", areaId: b.areas.ashar };
      const path = `/api/shipments/${number}`;
      return (await b.call(b.cookies.najafStore, "PATCH", path, over)).statusCode;
    };
    expect(await place(fresh)).toBe(422);
    await b.owner.query("update branches set stage = 'not_started' where id = $1", [b.basra.id]);
    expect(await place(held)).toBe(422);
    await b.owner.query("update branches set stage = 'working' where id = $1", [b.basra.id]);
    expect(await place(held)).toBe(200);
  });
});

describe("مراحل الفرع", () => {
  const stage = async (from: string, to: string) => {
    await b.owner.query("update branches set stage = $1 where id = $2", [from, b.basra.id]);
    const { statusCode, body } = await change(b.basra.id, { stage: to });
    return [statusCode, body] as const;
  };
  test("بعد أول شحنة تمشي إلى الأمام وحدها، والانتقال الكامل بدفعة نقل", async () => {
    await b.create();
    expect(await stage("not_started", "alongside")).toEqual([200, expect.anything()]);
    expect(await stage("handover", "alongside")).toEqual([200, expect.anything()]);
    for (const old of ["handover", "alongside"]) {
      expect(await stage(old, "working")).toEqual([422, expect.stringMatching(/بدفعة نقل/)]);
    }
    expect(await stage("alongside", "handover")).toEqual([
      422,
      expect.stringMatching(/بدأ العمل في هذا الفرع/),
    ]);
  });

  test("قبل أول شحنة يُصحح الاختيار الخاطئ", async () => {
    const { id } = await b.must<{ id: number }>(b.cookies.admin, "POST", "/api/branches", {
      ...{ code: "WST", name: "الكوت", governorate: "wasit", regionId: null },
      ...{ phone: null, address: null, stage: "working" },
    });
    expect((await change(id, { stage: "handover" })).statusCode).toBe(200);
    expect((await change(id, { stage: "not_started" })).statusCode).toBe(200);
  });
});
