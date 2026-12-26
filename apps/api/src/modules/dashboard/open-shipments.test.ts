/** الدالة تعمل بصلاحية المالك، فهي وحدها من يحصر ما تعدّه */
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createBranchWork } from "../../../test/branch-work.ts";
import { actorOf } from "../../../test/world.ts";
import type { Actor } from "../../lib/actor.ts";

let b: Awaited<ReturnType<typeof createBranchWork>>;
beforeAll(async () => {
  b = await createBranchWork();
  await b.create();
  await b.stored();
  await b.stored();
});
afterAll(() => b.close());

const counted = async (as: Actor) =>
  (
    await b.db.asActor(as, (tx) =>
      tx.execute(sql`select branch_id as id, fresh, at_warehouse as stored, late
        from open_shipments_of(array(select id from generate_series(1, 100) id), 24)`),
    )
  ).rows;

test("كل فرع يعدّ ما عنده وحده، والإدارة تعدّ الكل، ومن لا دور له لا يعدّ شيئاً", async () => {
  const { najaf, basra } = b;
  const there = { id: basra.id, fresh: 0, stored: 2, late: 0 };
  const here = { id: najaf.id, fresh: 1, stored: 0, late: 0 };
  const manager = actorOf("branch_manager", b.people.courier.id, { branchId: basra.id });
  const company = { scope: "company", branchId: null } as const;
  expect(await counted(manager)).toEqual([there]);
  const all = await counted(actorOf("hq_admin", b.people.courier.id, company));
  expect(all).toHaveLength(2);
  expect(all).toEqual(expect.arrayContaining([here, there]));
  const boss = actorOf("hq_admin", b.people.courier.id, company);
  expect(await counted({ ...boss, role: "removed" })).toEqual([]);
});
