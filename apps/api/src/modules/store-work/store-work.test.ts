import type { StoreWorkItem } from "@dahab/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type BranchWork, createBranchWork, inDays } from "../../../test/branch-work.ts";

let w: BranchWork;
beforeAll(async () => {
  w = await createBranchWork();
});
afterAll(() => w.close());

const work = async (cookie: string, branch: { id: number }) =>
  (await w.must<StoreWorkItem[]>(cookie, "GET", `/api/store-work?branchId=${branch.id}`)).map(
    ({ kind, subject, waiting, done, subjectId }) => ({
      kind,
      subject,
      waiting,
      done,
      opened: subjectId !== null,
    }),
  );

test("كل عمل يظهر عند من ينفذه، وينتقل مع الشحنة من فرع إلى فرع", async () => {
  const { najafStore, store, mosulManager, supervisor } = w.cookies;
  const number = await w.stored({}, w.najaf);
  const toBasra = { kind: "load", subject: "البصرة", waiting: 1, done: 0 };
  // باب المخزن مفتوح دائماً لمن يجلب شحنته بنفسه
  const intake = { kind: "receive", subject: null, waiting: 0, done: 0, opened: false };
  const stock = (waiting: number) => ({
    ...{ kind: "stocktake", subject: null, waiting, done: 0, opened: false },
  });
  expect(await work(najafStore, w.najaf)).toEqual([
    intake,
    { ...toBasra, opened: false },
    stock(1),
  ]);

  const trip = await w.must<{ id: number }>(najafStore, "POST", "/api/trips", {
    fromBranchId: w.najaf.id,
    toBranchId: w.basra.id,
    driverId: w.people.najafDriver.id,
    vehicle: null,
    expectedAt: `${inDays(1)}T10:00:00+03:00`,
    isRelay: false,
  });
  expect(await work(najafStore, w.najaf)).toEqual([intake, { ...toBasra, opened: true }, stock(1)]);
  await w.scanAll(najafStore, "load", [number], { tripId: trip.id }, w.najaf);
  expect(await work(najafStore, w.najaf)).toEqual([
    intake,
    { ...toBasra, waiting: 0, done: 1, opened: true },
  ]);

  await w.must(najafStore, "POST", `/api/trips/${trip.id}/leave`);
  const arrival = { kind: "arrive", subject: "النجف", opened: true };
  expect(await work(store, w.basra)).toEqual([{ ...arrival, waiting: 1, done: 0 }, intake]);
  await w.scanAll(store, "arrive", [number], { tripId: trip.id });
  await w.must(supervisor, "POST", "/api/dispatch/assign", {
    branchId: w.basra.id,
    day: inDays(0),
    areaId: w.areas.ashar,
    courierId: w.people.courier.id,
    fromCourierId: null,
  });
  expect((await work(store, w.basra)).map(({ kind }) => kind)).toEqual([
    "arrive",
    "receive",
    "go_out",
    "stocktake",
  ]);
  const other = await w.call(mosulManager, "GET", `/api/store-work?branchId=${w.basra.id}`);
  expect(other.statusCode).toBe(404);
});
