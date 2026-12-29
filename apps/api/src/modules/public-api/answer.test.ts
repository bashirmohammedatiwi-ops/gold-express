/** جواب نظام التاجر عن شحنة توقفت: بقواعد التغيير، وباسم مفتاحه */
import {
  type ApiAnswered,
  type ApiAnswerWays,
  type ApiErrorBody,
  type ApiEvents,
  type ApiShipment,
  addDays,
  isoDayOf,
  type NextFollowUp,
  type Shipment,
  type ShipmentChanges,
  shipmentEventLabel,
} from "@dahab/shared";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { type ApiWorld, createApiWorld } from "../../../test/api-world.ts";
import type { BranchWork } from "../../../test/branch-work.ts";

let a: ApiWorld;
let b: BranchWork;
let live: string;
beforeAll(async () => {
  a = await createApiWorld();
  ({ b } = a);
  live = (await a.newKey({ name: "نظام المتجر" })).secret;
});
afterAll(() => b.close());

const inDays = (days: number) => addDays(isoDayOf(new Date()), days);
const answer = (number: string, body: object, key = live) =>
  a.call<ApiAnswered & ApiErrorBody>("POST", `shipments/${number}/answer`, body, key);
const ways = (number: string, key = live) =>
  a.call<ApiAnswerWays & ApiErrorBody>("GET", `shipments/${number}/answer`, undefined, key);
const codeOf = async (sent: ReturnType<typeof answer> | ReturnType<typeof ways>) => {
  const { status, body } = await sent;
  return `${status} ${body.error.code} ${body.error.fields.map(({ field }) => field)}`.trim();
};
const page = (number: string) =>
  b.must<Shipment>(b.cookies.admin, "GET", `/api/shipments/${number}`);
const lastCall = async (number: string) => {
  const call = (await page(number)).events.find(({ type }) => type === "call");
  return call && [shipmentEventLabel(call), call.actorName, call.note];
};
const changes = async (number: string) =>
  (await b.must<ShipmentChanges>(b.cookies.admin, "GET", `/api/shipments/${number}/changes`)).items;

describe("شحنة حقيقية", () => {
  test("التأجيل يُنفذ الآن باسم المفتاح، وإعادته لا تكرره", async () => {
    const number = await b.stored();
    const date = inDays(2);
    const [one, two] = await Promise.all(
      [1, 2].map(() => answer(number, { answer: "postpone", date })),
    );
    for (const { status, body } of [one, two].filter((sent) => sent !== undefined)) {
      expect([status, body.result, body.shipment.postponed_to]).toEqual([200, "done", date]);
    }
    expect(await changes(number)).toMatchObject([
      { kind: "date", after: date, askedByName: "مفتاح نظام المتجر", asker: "merchant" },
    ]);
  });

  test("موعد بعد آخر يوم يُرفض باسم حقله، وGET يقول الأيام", async () => {
    const number = await b.stored();
    const { body } = await ways(number);
    expect(body).toMatchObject({
      ...{ number, needs: null, new_address: { way: "now", why: null } },
      ...{ postpone: { way: "now", from: inDays(0) }, return: { way: "staff" } },
    });
    const late = addDays(body.postpone.until ?? "", 1);
    expect(await codeOf(answer(number, { answer: "postpone", date: late }))).toBe(
      "422 date_not_open date",
    );
    expect(await codeOf(answer(number, { answer: "postpone" }))).toBe("422 required date");
    expect(await codeOf(answer(number, { answer: "later" }))).toBe("422 invalid answer");
  });

  test("الإرجاع يقرره موظف، ويُرسل مرة، ويراه من يتابعها قبل أن يتصل", async () => {
    const number = await b.stored();
    await b.goOut(b.people.courier, number);
    await b.accept(b.people.courier);
    await b.mustAct(b.cookies.courier, number, "fail_attempt", { reason: "no_answer" });
    const back = { answer: "return", note: "الزبون ألغى" };
    expect((await answer(number, back)).body.result).toBe("waiting");
    expect((await answer(number, back)).body.result).toBe("waiting");
    expect(await changes(number)).toMatchObject([{ kind: "cancel", status: "asked" }]);
    expect(await lastCall(number)).toEqual([
      ...["أجاب التاجر من نظامه: يريدها راجعة", "مفتاح نظام المتجر", "الزبون ألغى"],
    ]);
    const agent = await b.signIn(await b.addPerson("support", "branch", { branchId: b.basra.id }));
    const { task } = await b.must<NextFollowUp>(agent, "POST", "/api/follow-ups/next");
    expect(task?.number).toBe(number);
    expect(task?.calls).toMatchObject([
      { party: "merchant", result: "merchant_return", isMerchants: true },
    ]);
  });

  test("مكالمة التاجر نفسه: تُسجل، وما أعطاه الزبون يُكتب في الشحنة", async () => {
    const number = await b.stored();
    const call = (result: string, over: object = {}) =>
      answer(number, { answer: "call", result, ...over });
    expect((await call("no_answer")).body.result).toBe("done");
    await call("no_answer");
    const { events } = await page(number);
    expect(events.filter(({ type }) => type === "call")).toHaveLength(1);
    expect(await lastCall(number)).toEqual([
      "اتصل التاجر بالزبون: لم يرد",
      "مفتاح نظام المتجر",
      null,
    ]);

    const address = "العشار، خلف المدرسة";
    expect((await call("new_address", { address })).body.shipment.address).toBe(address);
    const { body } = await call("new_phone", { phone: "07705550001" });
    expect([body.result, body.shipment.phone2]).toEqual(["done", "07705550001"]);
    // الثالث في يوم واحد يقرره موظف، كما في التطبيق
    expect((await call("new_date", { date: inDays(1) })).body.result).toBe("waiting");
    expect(await codeOf(call("new_phone", { phone: "1" }))).toBe("422 invalid_phone phone");
    // لا يُعدّ من اتصالات موظفينا
    expect((await b.owner.query("select from follow_up_calls")).rowCount).toBe(0);
  });

  test("ما لا يُجاب عنه: لم نستلمها، أو انتهت، أو ليست له", async () => {
    const fresh = (await a.call<ApiShipment>("POST", "shipments", a.order(), live)).body.number;
    expect(await codeOf(answer(fresh, { answer: "return" }))).toBe("409 still_yours");
    expect(await codeOf(ways(fresh))).toBe("409 still_yours");
    const number = await b.stored();
    await b.confirmReturn(b.cookies.manager, number);
    for (const body of [
      { answer: "return" },
      { answer: "postpone", date: inDays(1) },
      { answer: "call", result: "no_answer" },
    ]) {
      expect(await codeOf(answer(number, body))).toBe("409 cannot_change_now");
    }
    expect((await ways(number)).body.return.why).toContain("راجعة");
    const other = await b.stored({ merchantId: b.shop2 });
    expect(await codeOf(answer(other, { answer: "return" }))).toBe("404 not_found");
    const { secret } = await a.newKey({ work: "accounts" });
    expect(await codeOf(answer(number, { answer: "return" }, secret))).toBe("403 key_not_allowed");
  });
});

describe("شحنة تجريبية", () => {
  let key: string;
  beforeAll(async () => {
    key = (await a.newKey({ mode: "test" })).secret;
  });
  const at = async (...steps: string[]) => {
    const { body } = await a.call<ApiShipment>("POST", "shipments", a.order(), key);
    for (const step of steps) {
      await a.call("POST", `test/shipments/${body.number}/move`, { step }, key);
    }
    return body.number;
  };

  test("كالحقيقية: تأجيل بحدثه، ورجوع ينتظر، وما ليس دوره يُرفض", async () => {
    const number = await at("picked_up", "arrived", "out_for_delivery", "failed");
    const date = inDays(1);
    const { body } = await answer(number, { answer: "postpone", date }, key);
    expect(body).toMatchObject({
      ...{ result: "done", shipment: { postponed_to: date, status_text: "مؤجلة" } },
    });
    await answer(number, { answer: "postpone", date }, key);
    await a.settled();
    const { items } = (await a.call<ApiEvents>("GET", "events", undefined, key)).body;
    const postponed = items.filter(({ type }) => type === "shipment.postponed");
    expect(postponed.map(({ data }) => data.postponed_to)).toEqual([date]);

    expect((await answer(number, { answer: "return" }, key)).body.result).toBe("waiting");
    const far = { answer: "postpone", date: inDays(60) };
    expect(await codeOf(answer(number, far, key))).toBe("422 date_not_open date");
    expect(await codeOf(answer(await at(), { answer: "return" }, key))).toBe("409 still_yours");
    const done = await at("picked_up", "arrived", "out_for_delivery", "delivered");
    expect(await codeOf(answer(done, { answer: "return" }, key))).toBe("409 cannot_change_now");
    expect((await ways(done, key)).body.postpone).toMatchObject({ way: "no", until: null });
  });
});
