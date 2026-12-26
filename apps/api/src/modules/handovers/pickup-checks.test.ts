import { randomUUID } from "node:crypto";
import type {
  BranchAlert,
  Handover,
  OwnHandoverWork,
  OwnShipment,
  ShipmentPickupCheck,
  ValueCheck,
} from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { createMerchantApp, type Device } from "../../../test/merchant-app.ts";
import { newPhoto } from "../../../test/photo.ts";

let b: BranchWork;
let owner: Device;
let stranger: Device;
let courier: string;
let manager: string;

const PRICE = 1_350_000;
const SEAL = "004512";

const order = (codAmount: number) => ({
  ...{ storeId: null, reference: null, recipientName: "رنا جبار" },
  ...{ recipientPhone: "07705550121", recipientPhone2: null, governorate: "basra" },
  ...{ areaId: b.areas.ashar, address: "قرب الجامع", codAmount },
  declaredValue: codAmount > 250_000 ? codAmount : null,
  ...{ pieces: 1, description: null, notes: null, allowOpen: false },
});
const create = async (codAmount = 45_000) =>
  (
    await owner.must<OwnShipment>("POST", "shipments", {
      ...{ requestId: randomUUID(), ...order(codAmount) },
    })
  ).number;
const reprice = (number: string, codAmount: number) =>
  owner.must("PUT", `shipments/${number}`, order(codAmount));
const start = async () =>
  (
    await b.must<{ id: number }>(courier, "POST", "/api/handovers", {
      ...{ merchantId: b.shop, storeId: null },
    })
  ).id;
const step = (id: number, name: string, payload: object = {}, cookie = courier) =>
  b.call(cookie, "POST", `/api/handovers/${id}/${name}`, payload);
const did = async (id: number, name: string, payload: object = {}): Promise<Handover> => {
  const answer = await step(id, name, payload);
  expect(answer.statusCode, answer.body).toBe(200);
  return answer.json();
};
const upload = async (id: string, number: string) => {
  const answer = await b.app.inject({
    method: "PUT",
    url: `/api/courier-app/photos/${id}?number=${number}&takenAt=${new Date().toISOString()}`,
    cookies: { dahab_session: courier },
    headers: { "content-type": "image/jpeg" },
    payload: await newPhoto(),
  });
  expect(answer.statusCode, answer.body).toBe(200);
};
const waiting = (cookie = manager) => b.must<ValueCheck[]>(cookie, "GET", "/api/pickup-checks");
const decide = (id: number, agrees: boolean, cookie = manager, value = PRICE) =>
  b.call(cookie, "POST", `/api/pickup-checks/${id}`, { agrees, value });
const packing = async (by = owner) =>
  (await by.must<OwnHandoverWork>("GET", "handover-work")).packing;
const history = (number: string) =>
  b.must<ShipmentPickupCheck[]>(manager, "GET", `/api/shipments/${number}/pickup-checks`);

/** مسحها ثم قال إن تغليفها ضعيف، ووصلت صورتها */
const weak = async (id: number, number: string) => {
  await did(id, "items", { code: number });
  const photoId = randomUUID();
  const after = await did(id, "packing", { number, photoId });
  await upload(photoId, number);
  return after;
};
/** مسحها، ثم صوّر ما فيها وكتب ختمها */
const sealed = async (id: number, number: string) => {
  await did(id, "items", { code: number });
  const photoId = randomUUID();
  await did(id, "value", { number, photoId, seal: SEAL });
  await upload(photoId, number);
  const [check] = await waiting();
  if (!check) throw new Error("nothing waits for the manager");
  return check;
};

beforeAll(async () => {
  b = await createBranchWork();
  const app = createMerchantApp(b);
  owner = await app.join("07801111111");
  stranger = await app.join("07802222222");
  courier = await b.signIn(await b.addPerson("courier", "branch", { branchId: b.najaf.id }));
  const place = { branchId: b.najaf.id };
  manager = await b.signIn(await b.addPerson("branch_manager", "branch", place));
});
beforeEach(async () => {
  await b.owner.query("truncate pickup_checks, handover_items, pickups, handovers cascade");
  await b.owner.query("update shipments set status = 'cancelled' where status <> 'cancelled'");
});
afterAll(() => b.close());

describe("تغليف ضعيف", () => {
  test("تخرج من العدد بصورتها، ويوافق التاجر من تطبيقه فتدخله، ويبقى قوله دليلاً", async () => {
    const [number, other] = [await create(), await create()];
    const id = await start();
    await did(id, "items", { code: other });
    expect(await weak(id, number)).toMatchObject({
      ...{ count: 1, left: [] },
      aside: [{ number, kind: "packing", needsPhoto: false, answer: null }],
    });

    const [asked] = await packing();
    expect(asked).toMatchObject({ number, recipientName: "رنا جبار" });
    const photo = await owner.call("GET", `photos/${asked?.photoId}`);
    expect(photo.statusCode).toBe(200);
    expect((await stranger.call("GET", `photos/${asked?.photoId}`)).statusCode).toBe(404);
    expect(await packing(stranger)).toEqual([]);
    const theirs = await stranger.call("POST", `pickup-checks/${asked?.id}`, { agrees: true });
    expect(theirs.statusCode).toBe(404);

    await owner.must("POST", `pickup-checks/${asked?.id}`, { agrees: true });
    expect(await b.must(courier, "GET", `/api/handovers/${id}`)).toMatchObject({
      ...{ count: 2, aside: [] },
    });
    expect(await history(number)).toMatchObject([
      { kind: "packing", answer: "agreed", byApp: true, answeredByName: expect.any(String) },
    ]);
  });

  test("يعيد تغليفها، فتبقى خارج العدد حتى تُمسح من جديد", async () => {
    const number = await create();
    const id = await start();
    await weak(id, number);
    const [asked] = await packing();
    await owner.must("POST", `pickup-checks/${asked?.id}`, { agrees: false });
    expect(await b.must(courier, "GET", `/api/handovers/${id}`)).toMatchObject({
      ...{ count: 0, aside: [{ answer: "repacks" }] },
    });
    expect(await did(id, "items", { code: number })).toMatchObject({ count: 1, aside: [] });
    expect(await history(number)).toMatchObject([{ answer: "repacked" }]);
  });

  test("التاجر بلا تطبيق: يُكتب اسمه، ويظهر أنه لم يجب من تطبيقه", async () => {
    const number = await create();
    const id = await start();
    await weak(id, number);
    const after = await did(id, "packing/agreed", { number, receiverName: "أبو ليث" });
    expect(after).toMatchObject({ count: 1, aside: [] });
    expect(await history(number)).toMatchObject([
      { answer: "agreed", byApp: false, answeredByName: "أبو ليث" },
    ]);
  });

  test("انتهى الكشف ولم يجب أحد: تبقى عند التاجر", async () => {
    const [number, other] = [await create(), await create()];
    const id = await start();
    await did(id, "items", { code: other });
    await weak(id, number);
    await did(id, "send");
    await did(id, "without-app", { receiverName: "أبو ليث" });
    expect((await b.get(number)).status).toBe("new");
    expect(await packing()).toEqual([]);
    expect(await history(number)).toMatchObject([{ answer: "left" }]);
  });
});

describe("قيمة عالية", () => {
  test("لا تدخل العدد قبل الصورة والختم وموافقة المدير", async () => {
    const number = await create(PRICE);
    const id = await start();
    expect(await did(id, "items", { code: number })).toMatchObject({
      count: 0,
      aside: [{ number, kind: "value", value: PRICE, needsPhoto: true }],
    });
    // لا ينتظر المدير شيئاً قبل الصورة
    expect(await waiting()).toEqual([]);

    const photoId = randomUUID();
    await did(id, "value", { number, photoId, seal: SEAL });
    const [asked] = await waiting();
    expect(asked).toMatchObject({ number, value: PRICE, seal: SEAL, photo: null });
    expect((await decide(asked?.id ?? 0, true)).json().code).toBe("photo_awaited");
    await upload(photoId, number);
    expect((await step(id, "items", { code: number })).json().code).toBe("waits_for_manager");
    const url = `/api/branch-alerts?branchId=${b.najaf.id}`;
    const alerts = await b.must<BranchAlert[]>(manager, "GET", url);
    expect(alerts.find(({ kind }) => kind === "value_checks")?.count).toBe(1);

    expect((await decide(asked?.id ?? 0, true)).statusCode).toBe(200);
    expect(await b.must(courier, "GET", `/api/handovers/${id}`)).toMatchObject({
      ...{ count: 1, aside: [] },
    });
    expect((await decide(asked?.id ?? 0, false)).json().code).toBe("already_answered");
  });

  test("رفضها المدير: لا تُمسح ثانية في هذا الكشف", async () => {
    const number = await create(PRICE);
    const id = await start();
    await decide((await sealed(id, number)).id, false);
    expect(await b.must(courier, "GET", `/api/handovers/${id}`)).toMatchObject({
      ...{ count: 0, aside: [{ answer: "refused" }] },
    });
    expect((await step(id, "items", { code: number })).json().code).toBe("manager_refused");
  });

  test("اكتفى المندوب بغيرها: لا يُسأل المدير عنها، وإذا عاد إليها تُسأل من جديد", async () => {
    const [number, other] = [await create(PRICE), await create()];
    const id = await start();
    await did(id, "items", { code: other });
    const { id: check } = await sealed(id, number);
    await did(id, "send");
    expect(await waiting()).toEqual([]);
    expect((await decide(check, true)).json().code).toBe("already_answered");
    await owner.must("POST", `handovers/${id}/answer`, { agrees: false, count: 1, flaws: [] });
    expect(await did(id, "items", { code: number })).toMatchObject({
      ...{ count: 1, aside: [{ number, needsPhoto: true }] },
    });
  });

  test("لا يقررها غير مدير فرعها، ولا يراها غيره", async () => {
    const number = await create(PRICE);
    const { id } = await sealed(await start(), number);
    expect(await waiting(b.cookies.manager)).toEqual([]);
    expect((await decide(id, true, b.cookies.manager)).statusCode).toBe(404);
    expect((await decide(id, true, b.cookies.najafStore)).statusCode).toBe(403);
    expect((await decide(id, true, courier)).statusCode).toBe(403);
  });

  test("صورة شحنة لا يقرر بها أحد عن شحنة أخرى", async () => {
    const [first, second, weakOne] = [await create(PRICE), await create(PRICE), await create()];
    const id = await start();
    const photoId = randomUUID();
    await did(id, "items", { code: first });
    await did(id, "value", { number: first, photoId, seal: SEAL });
    await did(id, "items", { code: second });
    const again = await step(id, "value", { number: second, photoId, seal: "004513" });
    expect(again.json().code).toBe("photo_used");
    await did(id, "items", { code: weakOne });
    const packed = await step(id, "packing", { number: weakOne, photoId });
    expect(packed.json().code).toBe("photo_used");
    expect((await waiting()).map(({ number }) => number)).toEqual([first]);
  });

  test("جلبها التاجر إلى المخزن: يُدخلها المدير نفسه", async () => {
    const number = await create(PRICE);
    const enter = (cookie: string) =>
      b.call(cookie, "POST", `/api/shipments/${number}/operations`, {
        ...{ requestId: randomUUID(), operation: "warehouse_in" },
      });
    expect((await enter(b.cookies.najafStore)).json().code).toBe("needs_manager");
    expect((await enter(manager)).statusCode).toBe(200);
  });
});

describe("رفع التاجر قيمتها والمندوب عنده", () => {
  const RAISED = 5_000_000;
  const get = (id: number) => b.must<Handover>(courier, "GET", `/api/handovers/${id}`);
  /** وقفت خارج العدد تنتظر صورتها بالقيمة الجديدة */
  const aside = (number: string) => [
    { number, kind: "value", value: RAISED, needsPhoto: true, answer: null },
  ];

  test("بعد مسحها: لا يُرسل العدد، وتخرج منه حتى يراها المدير", async () => {
    const [number, other] = [await create(), await create()];
    const id = await start();
    await did(id, "items", { code: other });
    await did(id, "items", { code: number });
    await reprice(number, RAISED);
    expect(await did(id, "send")).toMatchObject({
      ...{ status: "counting", count: 1, aside: aside(number) },
      note: expect.stringContaining(number),
    });
    expect(await did(id, "send")).toMatchObject({ status: "confirming", count: 1 });
  });

  test("بعد إرسال العدد: لا يؤكده التاجر، ولا من يؤكد عنه بلا تطبيق", async () => {
    const [number, other] = [await create(), await create()];
    const id = await start();
    await did(id, "items", { code: other });
    await did(id, "items", { code: number });
    await did(id, "send");
    await reprice(number, RAISED);
    const answer = { agrees: true, count: 2, flaws: [] };
    expect(await owner.must("POST", `handovers/${id}/answer`, answer)).toMatchObject({
      status: "counting",
    });
    expect(await get(id)).toMatchObject({ count: 1, aside: aside(number) });
    await reprice(other, RAISED);
    expect(await did(id, "without-app", { receiverName: "أبو ليث" })).toMatchObject({
      ...{ status: "counting", count: 0 },
    });
    expect((await b.get(number)).status).toBe("new");
    expect((await b.get(other)).status).toBe("new");
  });

  test("وهي تنتظر جواب التغليف: يوافق التاجر، فتنتظر المدير", async () => {
    const number = await create();
    const id = await start();
    await weak(id, number);
    await reprice(number, RAISED);
    const [asked] = await packing();
    await owner.must("POST", `pickup-checks/${asked?.id}`, { agrees: true });
    expect(await get(id)).toMatchObject({ count: 0, aside: aside(number) });
  });

  test("والمدير ينظر: جوابه عن القيمة التي رآها لا يُقبل، ثم يوافق على الجديدة", async () => {
    const number = await create(PRICE);
    const id = await start();
    const { id: check } = await sealed(id, number);
    await reprice(number, RAISED);
    expect((await decide(check, true)).json().code).toBe("value_changed");
    expect(await waiting()).toMatchObject([{ id: check, value: RAISED }]);
    expect((await decide(check, true, manager, RAISED)).statusCode).toBe(200);
    expect(await did(id, "send")).toMatchObject({ status: "confirming", count: 1 });
    expect(await history(number)).toMatchObject([{ answer: "agreed", value: RAISED }]);
  });

  test("بعد موافقة المدير، والتغليف ينتظر: يُسأل من جديد", async () => {
    const number = await create(PRICE);
    const id = await start();
    await decide((await sealed(id, number)).id, true);
    const photoId = randomUUID();
    await did(id, "packing", { number, photoId });
    await upload(photoId, number);
    await reprice(number, RAISED);
    const [asked] = await packing();
    await owner.must("POST", `pickup-checks/${asked?.id}`, { agrees: true });
    expect(await get(id)).toMatchObject({ count: 0, aside: aside(number) });
  });

  test("خفّضها وهي تنتظر المدير: تدخل العدد بمسحة، ولا يبقى سؤال", async () => {
    const number = await create(PRICE);
    const id = await start();
    await sealed(id, number);
    await reprice(number, 90_000);
    expect(await did(id, "items", { code: number })).toMatchObject({ count: 1, aside: [] });
    expect(await waiting()).toEqual([]);
    expect(await history(number)).toMatchObject([{ answer: "lowered" }]);
  });
});
