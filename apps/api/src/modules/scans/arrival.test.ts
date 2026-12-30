import { randomUUID } from "node:crypto";
import type { ScanSession, TripDetail } from "@dahab/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";

let w: BranchWork;
let store: string;
let najafStore: string;
beforeAll(async () => {
  w = await createBranchWork();
  ({ store, najafStore } = w.cookies);
});
afterAll(() => w.close());

/** رحلة فيها هذه الشحنات، انطلقت إلى فرع */
async function sent(numbers: string[], to = w.basra, codes = numbers): Promise<number> {
  const { id } = await w.must<{ id: number }>(najafStore, "POST", "/api/trips", {
    fromBranchId: w.najaf.id,
    toBranchId: to.id,
    driverId: w.people.najafDriver.id,
    vehicle: null,
    expectedAt: new Date(Date.now() + 3_600_000).toISOString(),
    isRelay: true,
  });
  const loaded = await w.scanAll(najafStore, "load", codes, { tripId: id }, w.najaf);
  expect(loaded.ok).toBe(true);
  await w.must(najafStore, "POST", `/api/trips/${id}/leave`);
  return id;
}
const trip = (id: number) => w.must<TripDetail>(store, "GET", `/api/trips/${id}`);
const countersOf = async (id: number) =>
  (await w.must<ScanSession>(store, "GET", `/api/scan-sessions/${id}`)).counters;

test("ما وصل في رحلة أخرى إلى الفرع نفسه سؤال، ولا يُستلم إلا بعد نعم", async () => {
  const [mine, other] = [await w.stored({}, w.najaf), await w.stored({}, w.najaf)];
  const [first, second] = [await sent([mine]), await sent([other])];
  const arriving = await w.openSession(store, "arrive", { tripId: first });

  const requestId = randomUUID();
  const asked = await w.scan(store, arriving, other, { requestId });
  expect.soft(await w.scan(store, arriving, other, { requestId })).toEqual(asked);
  expect(asked.scan).toMatchObject({ ok: false, reason: "other_trip" });
  expect(asked.otherTrip).toMatchObject({
    id: second,
    fromBranchName: expect.stringContaining("النجف"),
  });
  expect((await w.get(other)).status).toBe("in_transit");
  // قال نعم عن رحلة غير التي هي فيها: يُسأل من جديد
  const wrong = await w.scan(store, arriving, other, { otherTripId: first });
  expect(wrong.scan.reason).toBe("other_trip");

  const taken = await w.scan(store, arriving, other, { otherTripId: second });
  expect(taken.scan).toMatchObject({ ok: true, count: 0 });
  expect(taken.scan.message).toContain(`رحلة ${second}`);
  expect(await w.get(other)).toMatchObject({ status: "at_warehouse", holderType: "branch" });
  // تُحسب على رحلتها، وهذه ما زالت تنتظر شحنتها
  expect(await trip(second)).toMatchObject({ status: "arrived", arrived: 1 });
  expect(await trip(first)).toMatchObject({ status: "on_road", arrived: 0 });
  expect(taken.counters).toEqual({ expected: 1, scanned: 0, missing: 1, extra: 0 });
  expect((await w.scan(store, arriving, other)).scan.reason).toBe("already_scanned");

  expect((await w.scan(store, arriving, mine)).scan.ok).toBe(true);
  expect(await countersOf(arriving)).toEqual({ expected: 1, scanned: 1, missing: 0, extra: 0 });
});

test("عند الإنهاء يُعرف ما يوضع جانباً ولماذا، وليس منه ما قُبل بعد السؤال", async () => {
  const [mine, other, stranger] = [
    await w.stored({}, w.najaf),
    await w.stored({}, w.najaf),
    await w.stored({}, w.najaf),
  ];
  const [first, second] = [await sent([mine]), await sent([other])];
  const arriving = await w.openSession(store, "arrive", { tripId: first });
  await w.scan(store, arriving, stranger);
  await w.scan(store, arriving, stranger);
  await w.scan(store, arriving, other);
  await w.scan(store, arriving, other, { otherTripId: second });
  const session = await w.must<ScanSession>(store, "GET", `/api/scan-sessions/${arriving}`);
  expect(session).toMatchObject({ tripId: first, counters: { missing: 1, extra: 1 } });
  expect(session.aside).toEqual([
    { code: stranger, message: expect.stringContaining("لم تُحمَّل في رحلة") },
  ]);
});

test("كيس من رحلة أخرى سؤال أيضاً، ولا يُفتح قبل الجواب", async () => {
  const [mine, bagged] = [await w.stored({}, w.najaf), await w.stored({}, w.najaf)];
  const bag = await w.must<{ id: number; code: string }>(najafStore, "POST", "/api/bags", {
    fromBranchId: w.najaf.id,
    toBranchId: w.basra.id,
  });
  const filling = await w.openSession(najafStore, "bag", { bagId: bag.id }, w.najaf);
  await w.scan(najafStore, filling, bagged);
  await w.must(najafStore, "POST", `/api/scan-sessions/${filling}/close`, {
    ...{ reportMissing: false, note: null },
  });
  const [first, second] = [await sent([mine]), await sent([bagged], w.basra, [bag.code])];
  const arriving = await w.openSession(store, "arrive", { tripId: first });
  const requestId = randomUUID();
  const before = await w.scan(store, arriving, bag.code, { requestId });
  expect(before.scan.reason).toBe("other_trip");
  expect.soft(await w.scan(store, arriving, bag.code, { requestId })).toEqual(before);
  const opened = await w.scan(store, arriving, bag.code, { otherTripId: second });
  expect(opened.scan).toMatchObject({ ok: true, count: 0 });
  const after = await w.scan(store, arriving, bag.code, { requestId });
  expect(after.otherTrip).toBeUndefined();
  expect(after.counters).toEqual(opened.counters);
});

test("ما ليس منها تنبيه يقول أين هو، ولا يغيّر حالته", async () => {
  const [mine, here, left, away] = [
    await w.stored({}, w.najaf),
    await w.stored(),
    await w.stored({}, w.najaf),
    await w.stored({}, w.najaf),
  ];
  const tripId = await sent([mine]);
  const toMosul = await sent([away], w.mosul);
  const arriving = await w.openSession(store, "arrive", { tripId });
  const refused = async (number: string, over: object = {}) => {
    const { status } = await w.get(number);
    const { scan, otherTrip } = await w.scan(store, arriving, number, over);
    expect(scan.reason).toBe("not_on_trip");
    expect(otherTrip).toBeUndefined();
    expect((await w.get(number)).status).toBe(status);
    return scan.message;
  };
  expect(await refused(here)).toContain("في مخزنك أصلاً");
  expect(await refused(left)).toContain("مخزن النجف");
  expect(await refused(away)).toContain("الموصل");
  // ولو قال نعم: رحلتها إلى فرع آخر
  expect(await refused(away, { otherTripId: toMosul })).toContain("بالخطأ");
  expect(await countersOf(arriving)).toMatchObject({ missing: 1, extra: 3 });
});

test("موظفان يمسحان الشحنة نفسها من رحلتها ومن غيرها: تُستلم مرة واحدة", async () => {
  const [mine, other] = [await w.stored({}, w.najaf), await w.stored({}, w.najaf)];
  const [first, second] = [await sent([mine]), await sent([other])];
  const [here, there] = [
    await w.openSession(store, "arrive", { tripId: first }),
    await w.openSession(store, "arrive", { tripId: second }),
  ];
  const both = await Promise.all([
    w.scan(store, here, other, { otherTripId: second }),
    w.scan(store, there, other),
  ]);
  expect(both.filter(({ scan }) => scan.ok)).toHaveLength(1);
  expect((await trip(second)).arrived).toBe(1);
});
