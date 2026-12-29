/**
 * نقد القديم في فرع يعمل بالنظامين: درج مستقل باسم صاحب الصندوق، حتى لا يختلط بنقد الجديد
 * ما دام الرجوع عن النقل ممكناً. بعد أول إقفال ليوم الفرع يُضم إلى صندوقه.
 */
import { can, type OldCash } from "@dahab/shared";
import { and, asc, eq, inArray, ne, type SQL, sql } from "drizzle-orm";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { accounts, users } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, notFound } from "../../lib/errors.ts";
import { postEntry } from "../../lib/ledger.ts";
import { inBranches } from "../../lib/scope.ts";

/** أُقفل يوم الفرع بعد النقل، فلا رجوع عنه */
const IS_SETTLED = sql<boolean>`exists (
  select 1 from branch_closings c join openings o on o.branch_id = c.branch_id
  where c.branch_id = accounts.branch_id and o.status = 'approved' and c.closed_at > o.approved_at)`;

export class OldCashService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  /** درجه هو، وأدراج فرعه كلها لمن يعتمد إقفاله */
  list(actor: Actor): Promise<OldCash[]> {
    return this.#db.asActor(actor, async (tx) => {
      const rows = await elevated(tx, () => drawers(tx, drawersFor(actor)));
      return rows.map(({ ownerId, ownerName, isSettled }) => ({
        ...{ ownerId, ownerName, canMerge: isSettled },
      }));
    });
  }

  merge(actor: Actor, ownerId: string, meta: RequestMeta): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const where = and(drawersFor(actor), eq(accounts.userId, ownerId));
      const [drawer] = await elevated(tx, async () => {
        const locked = await tx
          .select({ id: accounts.id })
          .from(accounts)
          .where(where)
          .for("update");
        const ids = locked.map(({ id }) => id);
        return drawers(tx, inArray(accounts.id, ids));
      });
      if (!drawer || drawer.branchId === null) throw notFound("نقد القديم");
      if (!drawer.isSettled) {
        throw new AppError(409, "not_settled", "يُضم بعد أن ينتهي أول يوم للفرع. قبله يبقى وحده");
      }
      const { branchId, amount, ownerName } = drawer;
      await postEntry(tx, {
        ...{ kind: "old_cash_merged", at: new Date(), branchId, actor },
        lines: [
          { account: "cash_box", branchId, userId: ownerId, change: amount },
          { account: "old_cash", branchId, userId: ownerId, change: -amount },
        ],
      });
      await writeAudit(tx, meta, {
        ...{ actor, action: "cash.old_merged", branchId },
        ...{ entity: { id: ownerId, label: ownerName }, after: { amount } },
      });
    });
  }
}

const drawersFor = (actor: Actor): SQL | undefined =>
  and(
    eq(accounts.kind, "old_cash"),
    ne(accounts.balance, 0),
    inBranches(actor, accounts.branchId),
    can(actor, "cash.approve") ? undefined : eq(accounts.userId, actor.id),
  );

const drawers = (tx: Tx, where: SQL | undefined) =>
  tx
    .select({
      ownerId: users.id,
      ownerName: users.fullName,
      branchId: accounts.branchId,
      amount: accounts.balance,
      isSettled: IS_SETTLED,
    })
    .from(accounts)
    .innerJoin(users, eq(users.id, accounts.userId))
    .where(where)
    .orderBy(asc(users.fullName));
