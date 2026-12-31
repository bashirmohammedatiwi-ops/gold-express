import type { Bag } from "@dahab/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";

let w: BranchWork;
beforeAll(async () => {
  w = await createBranchWork();
});
afterAll(() => w.close());

test("يرى طرفا الكيس اتجاهه لكن مخزن الإرسال وحده يعبئه ويعيد فتحه", async () => {
  const { najafStore, store, admin, mosulManager } = w.cookies;
  const route = { fromBranchId: w.najaf.id, toBranchId: w.basra.id };
  const list = (cookie: string, branchId: number) =>
    w.must<Bag[]>(cookie, "GET", `/api/bags?branchId=${branchId}`);
  const opened = await w.must<Pick<Bag, "id" | "code">>(najafStore, "POST", "/api/bags", route);
  expect(opened).toEqual({ id: expect.any(Number), code: expect.any(String) });
  const expected = {
    ...opened,
    ...route,
    status: "open",
    fromBranchName: "النجف",
    toBranchName: "البصرة",
  };
  expect(await list(najafStore, w.najaf.id)).toMatchObject([expected]);
  expect(await list(store, w.basra.id)).toMatchObject([expected]);
  expect(await list(admin, w.basra.id)).toMatchObject([expected]);
  expect(await list(mosulManager, w.najaf.id)).toEqual([]);
  expect(await list(admin, w.mosul.id)).toEqual([]);
  expect((await w.call(store, "POST", "/api/bags", route)).statusCode).toBe(422);
  expect((await w.call(admin, "POST", "/api/bags", route)).statusCode).toBe(403);
  const bagId = opened.id;
  const denied = await w.call(store, "POST", "/api/scan-sessions", {
    kind: "bag",
    branchId: w.basra.id,
    bagId,
  });
  expect(denied.statusCode).toBe(422);
  expect(denied.json().fields).toHaveProperty("bagId");
  // شحنة قبلها خارج الكيس، فلا يتفق رقما الشحنة والكيس صدفة
  await w.stored({}, w.najaf);
  const number = await w.stored({}, w.najaf);
  const session = await w.openSession(najafStore, "bag", { bagId }, w.najaf);
  expect((await w.scan(najafStore, session, number)).scan.ok).toBe(true);
  await w.must(najafStore, "POST", `/api/scan-sessions/${session}/close`, {
    reportMissing: false,
    note: null,
  });
  const unseal = `/api/bags/${bagId}/unseal`;
  expect((await w.call(store, "POST", unseal)).statusCode).toBe(404);
  expect((await w.call(admin, "POST", unseal)).statusCode).toBe(403);
  expect(await list(najafStore, w.najaf.id)).toMatchObject([
    { ...expected, status: "sealed", count: 1 },
  ]);
  await w.must(najafStore, "POST", unseal);
  expect(await list(store, w.basra.id)).toMatchObject([expected]);
  expect((await w.call(najafStore, "POST", unseal)).statusCode).toBe(409);
});
