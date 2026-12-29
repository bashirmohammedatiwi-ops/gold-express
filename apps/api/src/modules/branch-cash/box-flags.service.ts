/** المدير يؤشر على حركة في صندوق فرعه، والمحاسب يوضّحها. مالها يبقى في الفرع حتى تُغلق */
import {
  type AuditAction,
  type BoxFlag,
  type boxFlagListQuery,
  type boxMoveListQuery,
  can,
} from "@dahab/shared";
import { and, desc, eq, inArray, isNotNull, isNull, lt, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import {
  accounts,
  boxFlags,
  cashTransfers,
  ledgerEntries,
  ledgerLines,
  users,
} from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, notFound } from "../../lib/errors.ts";
import { receivesCash } from "../../lib/hidden-cash.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { branchNameOf, inBranches } from "../../lib/scope.ts";

/** movers: من كتب الحركة ومن خرجت من صندوقه أو دخلته */
type FlagRow = typeof boxFlags.$inferSelect & { movers: readonly string[] };

export class BoxFlagsService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  /** حركات صناديق الفرع حتى هذه اللحظة، الأحدث أولاً. مجموعها ما في الصندوق، فلا يفتحها من سيعدّه */
  moves(actor: Actor, { branchId, cursor }: z.output<typeof boxMoveListQuery>, size = PAGE) {
    return this.#db.asActor(actor, async (tx) => {
      if (receivesCash(actor)) throw forbidden("من يعدّ النقد يقرأ كشف الصندوق حتى آخر جرد له");
      const rows = await selectMoves(
        tx,
        and(
          inBranches(actor, accounts.branchId),
          eq(accounts.branchId, branchId),
          cursor ? lt(ledgerLines.entryId, cursor) : undefined,
        ),
      ).limit(size + 1);
      const page = pageOf(rows, ({ entryId }) => entryId, size);
      return {
        ...page,
        items: page.items.map(({ at, branchId: _, ...move }) => ({
          ...move,
          at: at.toISOString(),
        })),
      };
    });
  }

  list(actor: Actor, query: z.output<typeof boxFlagListQuery>, size = PAGE) {
    return this.#db.asActor(actor, async (tx) => {
      const found = await tx
        .select({ row: boxFlags, branchName: branchNameOf(boxFlags.branchId) })
        .from(boxFlags)
        .where(
          and(
            inBranches(actor, boxFlags.branchId),
            query.branchId ? eq(boxFlags.branchId, query.branchId) : undefined,
            query.open === undefined
              ? undefined
              : query.open
                ? isNull(boxFlags.clearedAt)
                : isNotNull(boxFlags.clearedAt),
            query.cursor ? lt(boxFlags.id, query.cursor) : undefined,
          ),
        )
        .orderBy(desc(boxFlags.id))
        .limit(size + 1);
      const page = pageOf(found, ({ row }) => row.id, size);
      const movers = await moversOf(
        tx,
        page.items.map(({ row }) => row.entryId),
      );
      return {
        ...page,
        items: page.items.map(({ row, branchName }) =>
          toFlag(actor, { ...row, movers: movers.get(row.entryId) ?? [] }, branchName),
        ),
      };
    });
  }

  flag(
    actor: Actor,
    { entryId, reason }: { entryId: number; reason: string },
    meta: RequestMeta,
  ): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const [move] = await selectMoves(
        tx,
        and(inBranches(actor, accounts.branchId), eq(ledgerLines.entryId, entryId)),
      );
      if (!move || move.branchId === null) throw notFound("الحركة");
      const { branchId, amount } = move;
      if (await isRemitted(tx, branchId, move.at)) {
        throw new AppError(409, "already_sent", "وُرّد مالها. راجعها مع الإدارة");
      }
      const [row] = await elevated(tx, () =>
        tx
          .insert(boxFlags)
          .values({
            branchId,
            entryId,
            amount,
            reason,
            flaggedBy: actor.id,
            flaggedByName: actor.fullName,
          })
          .onConflictDoNothing()
          .returning(),
      );
      if (!row) throw new AppError(409, "already_flagged", "مؤشر عليها من قبل");
      await log(tx, actor, meta, "cash.flagged", row, { amount, reason });
    });
  }

  explain(actor: Actor, id: number, explanation: string, meta: RequestMeta): Promise<void> {
    return this.#change(actor, id, async (tx, row) => {
      if (!mayExplain(actor, row)) throw forbidden("يوضّحها موظف النقد، قبل أن تُغلق");
      await save(tx, id, {
        explanation,
        explainedBy: actor.id,
        explainedByName: actor.fullName,
      });
      await log(tx, actor, meta, "cash.flag_explained", row, { note: explanation });
    });
  }

  clear(actor: Actor, id: number, meta: RequestMeta): Promise<void> {
    return this.#change(actor, id, async (tx, row) => {
      if (!mayClear(actor, row))
        throw forbidden("يغلقها غير من وضّحها وغير صاحب الحركة، بعد التوضيح");
      await save(tx, id, {
        clearedAt: new Date(),
        clearedBy: actor.id,
        clearedByName: actor.fullName,
      });
      await log(tx, actor, meta, "cash.flag_cleared", row, { amount: row.amount });
    });
  }

  #change(actor: Actor, id: number, run: (tx: Tx, row: FlagRow) => Promise<void>): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const here = and(eq(boxFlags.id, id), inBranches(actor, boxFlags.branchId));
      const [seen] = await tx.select({ id: boxFlags.id }).from(boxFlags).where(here);
      if (!seen) throw notFound("الملاحظة");
      const row = await elevated(tx, async () =>
        onlyRow(await tx.select().from(boxFlags).where(eq(boxFlags.id, id)).for("update")),
      );
      const movers = (await moversOf(tx, [row.entryId])).get(row.entryId) ?? [];
      await run(tx, { ...row, movers });
    });
  }
}

const mayExplain = (actor: Actor, row: FlagRow): boolean =>
  row.clearedAt === null && can(actor, "cash.receive");
const mayClear = (actor: Actor, row: FlagRow): boolean =>
  row.clearedAt === null &&
  row.explanation !== null &&
  can(actor, "cash.approve") &&
  actor.id !== row.explainedBy &&
  !row.movers.includes(actor.id);

/** يغطي المحاسب مدير الفرع، فلا يغلق الملاحظة على حركة فعلها هو */
async function moversOf(tx: Tx, entryIds: number[]): Promise<Map<number, string[]>> {
  if (entryIds.length === 0) return new Map();
  const rows = await elevated(tx, () =>
    tx
      .select({
        entryId: ledgerEntries.id,
        actorId: ledgerEntries.actorId,
        owners: sql<string[]>`array_remove(array_agg(${accounts.userId}::text)
          filter (where ${accounts.kind} = 'cash_box'), null)`,
      })
      .from(ledgerEntries)
      .innerJoin(ledgerLines, eq(ledgerLines.entryId, ledgerEntries.id))
      .innerJoin(accounts, eq(accounts.id, ledgerLines.accountId))
      .where(inArray(ledgerEntries.id, entryIds))
      .groupBy(ledgerEntries.id, ledgerEntries.actorId),
  );
  return new Map(
    rows.map(({ entryId, actorId, owners }) => [
      entryId,
      [...(owners ?? []), ...(actorId ? [actorId] : [])],
    ]),
  );
}

const selectMoves = (tx: Tx, where: SQL | undefined) =>
  tx
    .select({
      entryId: ledgerEntries.id,
      at: ledgerEntries.at,
      kind: ledgerEntries.kind,
      branchId: accounts.branchId,
      boxOwnerName: users.fullName,
      amount: ledgerLines.amount,
      actorName: ledgerEntries.actorName,
      note: ledgerEntries.note,
      flagId: sql<number | null>`(select max(${boxFlags.id}) from ${boxFlags}
        where ${boxFlags.entryId} = ${ledgerEntries.id})`,
    })
    .from(accounts)
    .innerJoin(ledgerLines, eq(ledgerLines.accountId, accounts.id))
    .innerJoin(
      ledgerEntries,
      and(eq(ledgerEntries.id, ledgerLines.entryId), eq(ledgerEntries.at, ledgerLines.at)),
    )
    .leftJoin(users, eq(users.id, accounts.userId))
    .where(and(eq(accounts.kind, "cash_box"), where))
    .orderBy(desc(ledgerLines.entryId));

async function isRemitted(tx: Tx, branchId: number, at: Date): Promise<boolean> {
  const [last] = await tx
    .select({ sentAt: cashTransfers.sentAt })
    .from(cashTransfers)
    .where(
      and(
        eq(cashTransfers.branchId, branchId),
        eq(cashTransfers.kind, "remit"),
        isNotNull(cashTransfers.sentAt),
      ),
    )
    .orderBy(desc(cashTransfers.id))
    .limit(1);
  return last?.sentAt ? last.sentAt >= at : false;
}

const toFlag = (actor: Actor, row: FlagRow, branchName: string): BoxFlag => ({
  id: row.id,
  entryId: row.entryId,
  branchName,
  amount: row.amount,
  reason: row.reason,
  flaggedByName: row.flaggedByName,
  flaggedAt: row.flaggedAt.toISOString(),
  explanation: row.explanation,
  explainedByName: row.explainedByName,
  clearedByName: row.clearedByName,
  clearedAt: row.clearedAt?.toISOString() ?? null,
  canExplain: mayExplain(actor, row),
  canClear: mayClear(actor, row),
});

const save = (tx: Tx, id: number, values: Partial<typeof boxFlags.$inferInsert>) =>
  elevated(tx, () => tx.update(boxFlags).set(values).where(eq(boxFlags.id, id)));

const log = (
  tx: Tx,
  actor: Actor,
  meta: RequestMeta,
  action: AuditAction,
  row: Pick<FlagRow, "id" | "entryId" | "branchId">,
  after: Record<string, unknown>,
) =>
  writeAudit(tx, meta, {
    actor,
    action,
    entity: { id: row.id, label: `حركة ${row.entryId}` },
    branchId: row.branchId,
    after,
  });
