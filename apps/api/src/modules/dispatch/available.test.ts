import { expect, test } from "vitest";
import { createBranchWork, inDays } from "../../../test/branch-work.ts";

test("اختيار المندوب حسب إجازة يوم الإسناد وفي فرع المشرف وحده", async () => {
  const w = await createBranchWork();
  try {
    const { supervisor, store, admin } = w.cookies;
    const courierId = w.people.courier2.id;
    const path = (offset: number, id = w.basra.id) =>
      `/api/dispatch/available?branchId=${id}&day=${inDays(offset)}`;
    const read = (offset: number) =>
      w.must<{ courierId: string }[]>(supervisor, "GET", path(offset));
    await w.must(supervisor, "POST", `/api/couriers/${courierId}/leaves`, {
      from: inDays(0),
      to: inDays(0),
      note: null,
    });
    expect((await read(0)).some((c) => c.courierId === courierId)).toBe(false);
    const tomorrow = (await read(1)).find((c) => c.courierId === courierId);
    expect(Object.keys(tomorrow ?? {}).sort()).toEqual([
      "assigned",
      "courierId",
      "courierName",
      "load",
    ]);
    expect((await w.call(supervisor, "GET", path(-1))).statusCode).toBe(422);
    expect((await w.call(supervisor, "GET", path(0, w.mosul.id))).statusCode).toBe(404);
    for (const cookie of [store, admin])
      expect((await w.call(cookie, "GET", path(0))).statusCode).toBe(403);
  } finally {
    await w.close();
  }
});
