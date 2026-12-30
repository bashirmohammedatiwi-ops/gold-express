import type { BranchAlert, ShipmentList, ShipmentTotals } from "@dahab/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";

let w: BranchWork;
beforeAll(async () => {
  w = await createBranchWork();
});
afterAll(() => w.close());

test("تنبيه الوقوف يفتح الشحنات نفسها بالساعات الفعلية للفرع وفي مخزنه الحالي فقط", async () => {
  const branchId = w.basra.id;
  const { admin, manager, mosulManager } = w.cookies;
  await w.must(admin, "PATCH", "/api/work-rules", {
    branchId,
    code: "idleHours",
    value: 29,
    was: null,
  });
  const idle = await w.stored();
  const recent = await w.stored();
  const outside = await w.stored();
  const notStored = await w.create();
  await w.owner.query(
    "update shipments set status_changed_at = now() - interval '30 hours' where number in ($1,$2,$3)",
    [idle, outside, notStored],
  );
  await w.owner.query(
    "update shipments set status_changed_at = now() - interval '28 hours' where number = $1",
    [recent],
  );
  await w.owner.query("update shipments set current_branch_id = $1 where number = $2", [
    w.najaf.id,
    outside,
  ]);
  const alerts = await w.must<BranchAlert[]>(
    manager,
    "GET",
    `/api/branch-alerts?branchId=${branchId}`,
  );
  const alert = alerts.find(({ kind }) => kind === "idle");
  expect(alert).toMatchObject({ count: 1, idleHours: 29, first: [{ id: idle }] });
  const query = `atBranchId=${branchId}&idleHours=${alert?.idleHours}`;
  const listed = async (cookie: string, filters: string) =>
    (await w.must<ShipmentList>(cookie, "GET", `/api/shipments?${filters}`)).items.map(
      ({ number }) => number,
    );
  expect(await listed(manager, query)).toEqual([idle]);
  expect(await listed(admin, query)).toEqual([idle]);
  expect(await listed(mosulManager, query)).toEqual([]);
  expect(await listed(admin, `atBranchId=${w.najaf.id}&idleHours=29`)).toEqual([outside]);
  expect(await listed(manager, `${query}&status=new`)).toEqual([]);
  const totals = await w.must<ShipmentTotals>(manager, "GET", `/api/shipments/totals?${query}`);
  expect(totals.count).toBe(alert?.count);
});

test("فلتر ساعات الوقوف يقبل أعداداً صحيحة من ساعة إلى 720 ساعة", async () => {
  for (const value of ["0", "1.5", "721", "1", "720"]) {
    const response = await w.call(w.cookies.manager, "GET", `/api/shipments?idleHours=${value}`);
    expect(response.statusCode, value).toBe(["1", "720"].includes(value) ? 200 : 422);
  }
});
