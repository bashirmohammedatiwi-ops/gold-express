/** ما يصل نظام التاجر عمن عند باب زبونه، وما يرسله هو ليعرف المندوب الباب */
import { randomUUID } from "node:crypto";
import type {
  ApiErrorBody,
  ApiEvents,
  ApiOrder,
  ApiShipment,
  ApiShipmentList,
  CourierAppDay,
  NewKey,
  Tracking,
} from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type ApiWorld, createApiWorld } from "../../../test/api-world.ts";
import type { BranchWork } from "../../../test/branch-work.ts";
import { newPhoto } from "../../../test/photo.ts";
import { cleanUp } from "../../cleanup.ts";

let a: ApiWorld;
let b: BranchWork;
let live: NewKey;
let trial: NewKey;
let courier: { name: string; phone: string };
beforeAll(async () => {
  a = await createApiWorld();
  ({ b } = a);
  live = await a.newKey();
  trial = await a.newKey({ mode: "test" });
  const { phone } = b.people.courier;
  courier = { name: `courier ${phone}`, phone };
});
beforeEach(() => b.owner.query("delete from work_rules"));
afterAll(() => b.close());

const make = async (over: object = {}, key = live) =>
  (await a.call<ApiShipment>("POST", "shipments", a.order(over), key.secret)).body;
const read = async (number: string, key = live) =>
  (await a.call<ApiShipment>("GET", `shipments/${number}`, undefined, key.secret)).body;
const photo = (number: string, key = live) =>
  a.call<ApiErrorBody>("GET", `shipments/${number}/photo`, undefined, key.secret);
const events = async (key = live) => {
  await a.settled();
  return (await a.call<ApiEvents>("GET", "events", undefined, key.secret)).body.items;
};
const rule = (rules: object, branchId: number | null = null) =>
  b.must(b.cookies.admin, "PUT", "/api/work-rules", { branchId, daysOff: null, rules });
/** وصلت المخزن، وخرج بها المندوب ووافق على قائمته */
async function out(...numbers: string[]) {
  await b.owner.query(
    `update shipments set status = 'at_warehouse', holder_type = 'branch', current_branch_id = $1
     where number = any($2)`,
    [b.basra.id, numbers],
  );
  await b.goOut(b.people.courier, ...numbers);
  await b.accept(b.people.courier);
}
const send = (number: string, id: string, bytes: Buffer) =>
  b.app.inject({
    ...{ method: "PUT", cookies: { dahab_session: b.cookies.courier }, payload: bytes },
    url: `/api/courier-app/photos/${id}?number=${number}&takenAt=${new Date().toISOString()}`,
    headers: { "content-type": "image/jpeg" },
  });
const result = (number: string, over: object) =>
  b.must(b.cookies.courier, "POST", "/api/courier-app/results", {
    sentAt: new Date().toISOString(),
    results: [
      {
        ...{ requestId: randomUUID(), number, at: new Date().toISOString() },
        ...{ knownAt: new Date().toISOString(), ...over },
      },
    ],
  });
const deliver = (number: string, photos: string[]) =>
  result(number, { result: "deliver", collected: 45_000, photos });

describe("المندوب", () => {
  test("اسمه وهاتفه ما دامت معه إلى الزبون، في الجواب والقائمة والإشعار", async () => {
    const { number, ...made } = await make();
    expect(made).toMatchObject({ courier: null, delivery_photo_url: null });
    await out(number);
    expect((await read(number)).courier).toEqual(courier);
    const { body: list } = await a.call<ApiShipmentList>(
      ...(["GET", "shipments", undefined, live.secret] as const),
    );
    expect(list.items.find((one) => one.number === number)?.courier).toEqual(courier);
    const told = (await events()).at(-1);
    expect(told).toMatchObject({ type: "shipment.out_for_delivery", data: { number, courier } });
    await deliver(number, []);
    expect((await read(number)).courier).toBeNull();
  });

  test("الفرع يمنع رقمه، فيبقى الاسم وحده", async () => {
    const { number } = await make();
    await rule({ courierToStore: 0 }, b.basra.id);
    await out(number);
    const named = { name: courier.name, phone: null };
    expect((await read(number)).courier).toEqual(named);
    expect((await events()).at(-1)?.data).toMatchObject({ number, courier: named });
    await b.mustAct(b.cookies.courier, number, "fail_attempt", { reason: "refused" });
    await b.confirmReturn(b.cookies.admin, number);
    // عائدة إلى متجرها: لا أحد عند باب الزبون
    expect((await read(number)).courier).toBeNull();
  });
});

describe("صورة التسليم", () => {
  test("رابطها في الإشعار والجواب، وتُفتح بالمفتاح عندما يصل ملفها", async () => {
    const { number } = await make();
    await out(number);
    const id = randomUUID();
    await deliver(number, [id]);
    const { delivery_photo_url: url } = await read(number);
    expect(url).toMatch(new RegExp(`/v1/shipments/${number}/photo$`));
    expect((await events()).at(-1)).toMatchObject({
      ...{ type: "shipment.delivered", data: { number, delivery_photo_url: url } },
    });
    const early = await photo(number);
    expect([early.status, early.body.error.code]).toEqual([404, "no_photo"]);
    expect((await send(number, id, await newPhoto())).statusCode).toBe(200);
    const { status, headers, res } = await photo(number);
    expect([status, headers["content-type"]]).toEqual([200, "image/webp"]);
    expect(res.rawPayload.subarray(8, 12).toString()).toBe("WEBP");
    // بيانات هاتف المندوب وموقعه لا تخرج معها
    expect(res.rawPayload.includes("SECRET-PHONE")).toBe(false);
  });

  test("بلا صورة، أو قبل التسليم، أو من زيارة سابقة: لا رابط", async () => {
    const { number } = await make();
    await out(number);
    await result(number, { result: "fail_attempt", reason: "no_answer", photos: [randomUUID()] });
    expect((await read(number)).delivery_photo_url).toBeNull();
    await b.owner.query(
      "update shipment_photos set created_at = now() - interval '1 day' where shipment_id = (select id from shipments where number = $1)",
      [number],
    );
    await deliver(number, []);
    expect((await read(number)).delivery_photo_url).toBeNull();
    expect((await photo(number)).status).toBe(404);
  });

  test("الفرع يمنعها، والمفتاح الآخر لا يفتحها", async () => {
    const { number } = await make();
    await out(number);
    const id = randomUUID();
    await deliver(number, [id]);
    await send(number, id, await newPhoto());
    expect((await photo(number)).status).toBe(200);
    expect((await photo(number, trial)).status).toBe(404);
    await rule({ photoToStore: 0 });
    expect((await read(number)).delivery_photo_url).toBeNull();
    expect((await photo(number)).body.error.code).toBe("no_photo");
  });

  test("التجريبي يمر بها كلها، ويسري عليه إعداد الفرع", async () => {
    const { number } = await make({}, trial);
    const move = async (step: string) =>
      (await a.call<ApiShipment>("POST", `test/shipments/${number}/move`, { step }, trial.secret))
        .body;
    for (const step of ["picked_up", "arrived"]) await move(step);
    expect(await move("out_for_delivery")).toMatchObject({
      ...{ courier: { name: "مندوب للتجربة", phone: "07700000000" }, delivery_photo_url: null },
    });
    expect((await photo(number, trial)).status).toBe(404);
    const { delivery_photo_url: url, courier: gone } = await move("delivered");
    expect([url?.endsWith(`${number}/photo`), gone]).toEqual([true, null]);
    expect((await events(trial)).at(-1)?.data).toMatchObject({ delivery_photo_url: url });
    expect((await photo(number, trial)).headers["content-type"]).toBe("image/webp");
    await rule({ photoToStore: 0 });
    expect((await read(number, trial)).delivery_photo_url).toBeNull();
  });
});

describe("موقع الزبون عند الإنشاء", () => {
  const HOME = { lat: 30.51, lng: 47.81 };
  const placeAt = async (number: string) => {
    const day = await b.must<CourierAppDay>(b.cookies.courier, "GET", "/api/courier-app/day");
    return day.stops.find((stop) => stop.number === number)?.customerPlace;
  };
  const codes = ({ warnings }: Pick<ApiShipment, "warnings">) => warnings.map(({ code }) => code);

  test("يراه المندوب وحده: لا في الجواب ولا الإشعار ولا شاشة الموظف ولا صفحة الزبون", async () => {
    const made = await make({ location: HOME });
    expect(codes(made)).toEqual([]);
    await out(made.number);
    expect(await placeAt(made.number)).toEqual({ ...HOME, accuracy: 0 });
    const seen = [
      ...[await read(made.number), await events(), await b.get(made.number)],
      await b.must(b.cookies.admin, "GET", `/api/shipments?search=${made.number}`),
    ];
    for (const said of seen) expect(JSON.stringify(said)).not.toContain("47.81");
    const token = made.tracking_url.split("/t/")[1];
    const page = await b.app.inject({ method: "GET", url: `/api/track/${token}` });
    expect(page.body).not.toContain("47.81");
    // يبقى له أن يرسل موقعه، وهو الأدق
    expect(page.json<Tracking>().place).toBe("ask");
    const own = { lat: 30.52, lng: 47.82, accuracy: 9 };
    await b.app.inject({ method: "PUT", url: `/api/track/${token}/place`, payload: own });
    expect(await placeAt(made.number)).toEqual(own);
  });

  test("خارج العراق أو بغير شكله: تُقبل الشحنة ويُنبَّه إليه", async () => {
    const wrong = [
      ...[{ lat: 47.81, lng: 30.51 }, { lat: 0, lng: 0 }, "30.51,47.81", { latitude: 30.51 }, 5],
    ];
    for (const location of wrong) {
      expect(codes(await make({ location }))).toEqual(["location_ignored"]);
      expect(codes(await make({ location }, trial))).toEqual(["location_ignored"]);
    }
    expect(codes(await make({ location: null }))).toEqual([]);
    expect(codes(await make({ location: { lat: "30.51", lng: "47.81" } }))).toEqual([]);
    const { rows } = await b.owner.query(
      "select count(*)::int n from tracking_links where lng = 0",
    );
    expect(rows[0].n).toBe(0);
  });

  test("عنوان جديد ليس في الموقع القديم، وتحديد المنطقة ليس عنواناً جديداً", async () => {
    const { number } = await make({ location: HOME });
    const vague = await make({ location: HOME, address: "خلف الجامع", area: "سوق لا نعرفه" });
    await a.call("PATCH", `shipments/${number}`, { address: "العشار، شارع آخر" }, live.secret);
    await b.must(b.cookies.admin, "PATCH", `/api/shipments/${vague.number}`, {
      areaId: b.areas.zubair,
    });
    await out(number, vague.number);
    expect(await placeAt(number)).toBeNull();
    expect(await placeAt(vague.number)).toEqual({ ...HOME, accuracy: 0 });
  });

  test("مع كل طرد من الطلب، ويُمحى بعد ثلاثين يوماً", async () => {
    const { cod_amount: _, ...shared } = a.order({ location: HOME });
    const parcels = [{ cod_amount: 45_000 }, { cod_amount: 10_000 }];
    const { body: order } = await a.call<ApiOrder>(
      ...(["POST", "orders", { ...shared, parcels }, live.secret] as const),
    );
    const numbers = order.parcels.map(({ number }) => number);
    await out(...numbers);
    for (const number of numbers) expect(await placeAt(number)).toMatchObject(HOME);
    await b.owner.query(
      "update tracking_links set placed_at = now() - interval '31 days' where placed_at is not null",
    );
    await cleanUp(b.db);
    for (const number of numbers) expect(await placeAt(number)).toBeNull();
  });
});
