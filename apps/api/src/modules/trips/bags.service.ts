/** الأكياس: تجمع شحنات فرع واحد، فتُحمَّل كلها بمسحة واحدة */
import { type Bag, bagCode, type bagCreateBody, type bagListQuery } from "@dahab/shared";
import { and, desc, eq, or, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow } from "../../db/client.ts";
import { bags, branches, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError, invalidField, notFound } from "../../lib/errors.ts";
import {
  branchesInScope,
  branchNameOf,
  inBranches,
  openBranchName,
  qualified,
} from "../../lib/scope.ts";

const LAST = 200;

export class BagsService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  /** آخر أكياس الفرع، الخارجة منه والواصلة إليه */
  list(actor: Actor, { branchId }: z.output<typeof bagListQuery>): Promise<Bag[]> {
    return this.#db.asActor(actor, async (tx) => {
      const rows = await tx
        .select({
          id: bags.id,
          code: bags.code,
          fromBranchId: bags.fromBranchId,
          toBranchId: bags.toBranchId,
          fromBranchName: branchNameOf(bags.fromBranchId),
          toBranchName: branchNameOf(bags.toBranchId),
          status: bags.status,
          tripId: bags.tripId,
          count: sql<number>`(select count(*)::int from ${shipments}
            where ${qualified(shipments.bagId)} = ${qualified(bags.id)})`,
          createdAt: bags.createdAt,
        })
        .from(bags)
        .where(
          and(
            actor.scope === "company"
              ? undefined
              : or(inBranches(actor, bags.fromBranchId), inBranches(actor, bags.toBranchId)),
            branchId
              ? or(eq(bags.fromBranchId, branchId), eq(bags.toBranchId, branchId))
              : undefined,
          ),
        )
        .orderBy(desc(bags.id))
        .limit(LAST);
      return rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }));
    });
  }

  open(actor: Actor, { fromBranchId, toBranchId }: z.output<typeof bagCreateBody>) {
    return this.#db.asActor(actor, async (tx) => {
      const [from] = await tx
        .select({ id: branches.id })
        .from(branches)
        .where(and(eq(branches.id, fromBranchId), branches.isActive, branchesInScope(actor)));
      if (!from) throw invalidField("fromBranchId", "اختر فرعاً تعمل فيه");
      if (fromBranchId === toBranchId) throw invalidField("toBranchId", "اختر فرعاً آخر");
      if ((await openBranchName(tx, toBranchId)) === null) {
        throw invalidField("toBranchId", "الفرع غير موجود أو مغلق");
      }
      const { rows } = await tx.execute<{ next: string }>(
        sql`select nextval('bag_code_seq') as next`,
      );
      return onlyRow(
        await tx
          .insert(bags)
          .values({
            code: bagCode(Number(onlyRow(rows).next)),
            fromBranchId,
            toBranchId,
            openedBy: actor.id,
          })
          .returning({ id: bags.id, code: bags.code }),
      );
    });
  }

  /** يُغلق عند إنهاء تعبئته في محطة المسح، ويُعاد فتحه ما دام في المخزن */
  unseal(actor: Actor, id: number): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const [bag] = await tx
        .select()
        .from(bags)
        .where(
          and(
            eq(bags.id, id),
            actor.scope === "company" ? undefined : inBranches(actor, bags.fromBranchId),
          ),
        )
        .for("update");
      if (!bag) throw notFound("الكيس");
      if (bag.status !== "sealed") throw new AppError(409, "bag_not_sealed", "الكيس ليس مغلقاً هنا");
      await tx.update(bags).set({ status: "open" }).where(eq(bags.id, id));
    });
  }
}
