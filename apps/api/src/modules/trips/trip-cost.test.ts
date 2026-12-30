import type { TripDetail } from "@dahab/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type BranchWork, createBranchWork, inDays } from "../../../test/branch-work.ts";

let w: BranchWork;
beforeAll(async () => {
  w = await createBranchWork();
});
afterAll(() => w.close());

test("تطابق إتاحة تغيير الكلفة مع قرار الخادم للفرع والإقليم وجهة الانطلاق", async () => {
  const { admin, najafStore, mosulManager } = w.cookies;
  const south = await w.signIn(
    await w.addPerson("region_manager", "region", { regionId: w.south.id }),
  );
  const north = await w.signIn(
    await w.addPerson("region_manager", "region", { regionId: w.north.id }),
  );
  const origin = await w.signIn(
    await w.addPerson("branch_manager", "branch", { branchId: w.najaf.id }),
  );
  const { id } = await w.must<{ id: number }>(najafStore, "POST", "/api/trips", {
    fromBranchId: w.najaf.id,
    toBranchId: w.mosul.id,
    driverId: w.people.najafDriver.id,
    vehicle: null,
    isRelay: false,
    expectedAt: `${inDays(1)}T10:00:00+03:00`,
  });
  const path = `/api/trips/${id}`;
  const detail = (cookie: string) => w.must<TripDetail>(cookie, "GET", path);
  const change = async (cookie: string, cost: number) =>
    (await w.call(cookie, "PUT", `${path}/cost`, { cost, note: "أجرة الناقل الفعلية" })).statusCode;
  expect((await detail(admin)).canChangeCost).toBe(false);
  expect(await change(admin, 1000)).toBe(409);
  const number = await w.stored({ governorate: "nineveh", areaId: w.areas.mosul }, w.najaf);
  expect((await w.scanAll(najafStore, "load", [number], { tripId: id }, w.najaf)).ok).toBe(true);
  await w.must(najafStore, "POST", `${path}/leave`);
  expect(await detail(najafStore)).toMatchObject({ canChangeCost: false, cost: null });
  expect(await change(najafStore, 1000)).toBe(403);
  for (const viewer of [north, mosulManager]) {
    expect((await detail(viewer)).canChangeCost).toBe(false);
    expect(await change(viewer, 1000)).toBe(404);
  }
  for (const [i, editor] of [origin, south, admin].entries()) {
    expect((await detail(editor)).canChangeCost).toBe(true);
    expect(await change(editor, 1000 + i)).toBe(200);
  }
});
