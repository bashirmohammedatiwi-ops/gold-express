import type { Cover } from "@dahab/shared";
import { Client } from "pg";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { type BranchWork, createBranchWork, inDays } from "../../../test/branch-work.ts";

let w: BranchWork;
beforeAll(async () => {
  w = await createBranchWork();
});
afterAll(() => w.close());
const person = () => w.addPerson("support", "branch", { branchId: w.najaf.id });
const give = (userId: string, branchIds: number[], starts = 0, ends = 6) =>
  w.call(w.cookies.admin, "POST", "/api/covers", {
    userId,
    branchIds,
    role: "accountant",
    startsOn: inDays(starts),
    endsOn: inDays(ends),
    reason: "تغطية المحاسبين",
  });
test("تُفحص الفروع دفعة واحدة مع حفظ الترتّيب وتسجيل كل فرع مرة واحدة", async () => {
  const { id } = await person();
  const ids = [w.mosul.id, w.najaf.id, w.basra.id];
  const spy = vi.spyOn(Client.prototype, "query");
  try {
    const res = await give(id, [...ids, w.mosul.id]);
    expect(res.statusCode, res.body).toBe(201);
    expect(res.json<Cover[]>().map((c) => c.branchId)).toEqual(ids);
    const queries = spy.mock.calls.map(([q]) =>
      typeof q === "string" ? q : ((q as { text?: string }).text ?? ""),
    );
    const branchReads = queries.filter((q) => /from "branches" where "branches"\."id"/i.test(q));
    const overlapReads = queries.filter((q) => /from "branch_covers" where/i.test(q));
    expect(branchReads).toHaveLength(1);
    expect(overlapReads).toHaveLength(1);
  } finally {
    spy.mockRestore();
  }
  const logged = await w.owner.query(
    "select branch_id from audit_log where entity_id=$1 and action='user.cover_given'",
    [id],
  );
  expect(logged.rows.map((r) => r.branch_id).sort()).toEqual([...ids].sort());
});
test("التداخل في آخر فرع يمنع الدفعة كلها بما فيها يوم النهاية", async () => {
  const { id } = await person();
  expect((await give(id, [w.basra.id], 3, 6)).statusCode).toBe(201);
  const res = await give(id, [w.mosul.id, w.basra.id], 6, 8);
  expect(res.statusCode).toBe(409);
  const records = await w.owner.query("select branch_id from branch_covers where user_id=$1", [id]);
  expect(records.rows).toEqual([{ branch_id: w.basra.id }]);
  expect((await give(id, [w.mosul.id, w.basra.id], 7, 9)).statusCode).toBe(201);
});
