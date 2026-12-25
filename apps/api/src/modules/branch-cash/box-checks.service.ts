/** جرد الصندوق: صاحبه يعدّه ثم يظهر ما في الدفتر. بعده يساوي رصيده ما عُدّ فعلاً */
import {
  type BoxCheck,
  boxCheckEntries,
  type boxCheckListQuery,
  type NoteCounts,
  totalOf,
} from "@dahab/shared";
import { and, asc, desc, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { accounts, boxChecks, cases, cashCounts, ledgerLines } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, notFound } from "../../lib/errors.ts";
import { boxOf, lockBox, postEntry } from "../../lib/ledger.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { branchNameOf, inBranches, qualified } from "../../lib/scope.ts";
import { openCashCase } from "../cases/cash-cases.ts";

type CheckRow = typeof boxChecks.$inferSelect;

/** آخر قيد دخل حساباً. لاستعلام فيه جدول الحسابات */
export const LAST_ENTRY = sql<number>`coalesce((select max(${ledgerLines.entryId})
  from ${ledgerLines} where ${ledgerLines.accountId} = ${qualified(accounts.id)}), 0)`.mapWith(
  Number,
);

export class BoxChecksService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(actor: Actor, query: z.output<typeof boxCheckListQuery>, size = PAGE) {
    return this.#db.asActor(actor, async (tx) => {
      const found = await tx
        .select({ row: boxChecks, branchName: branchNameOf(boxChecks.branchId) })
        .from(boxChecks)
        .where(
          and(
            or(inBranches(actor, boxChecks.branchId), eq(boxChecks.ownerId, actor.id)),
            query.branchId ? eq(boxChecks.branchId, query.branchId) : undefined,
            query.cursor ? lt(boxChecks.id, query.cursor) : undefined,
          ),
        )
        .orderBy(desc(boxChecks.id))
        .limit(size + 1);
      const page = pageOf(found, ({ row }) => row.id, size);
      return { ...page, items: await viewAll(tx, page.items) };
    });
  }

  /** العدّ الجديد يحل محل السابق، ويبقى السابق محفوظاً */
  count(actor: Actor, notes: NoteCounts, meta: RequestMeta): Promise<BoxCheck> {
    return this.#db.asActor(actor, async (tx) => {
      const expected = await lockBox(tx, boxOf(actor));
      const counted = totalOf(notes);
      const open = await openCheck(tx, actor);
      const now = {
        expected,
        counted,
        lastEntryId: await lastEntryOf(tx, actor),
        checkedAt: new Date(),
      };
      const row = await elevated(tx, async () =>
        onlyRow(
          open
            ? await tx.update(boxChecks).set(now).where(eq(boxChecks.id, open.id)).returning()
            : await tx
                .insert(boxChecks)
                .values({
                  ...now,
                  branchId: actor.branchId,
                  ownerId: actor.id,
                  ownerName: actor.fullName,
                })
                .returning(),
        ),
      );
      await tx.insert(cashCounts).values({
        boxCheckId: row.id,
        position: (await tx.$count(cashCounts, eq(cashCounts.boxCheckId, row.id))) + 1,
        notes,
        total: counted,
        countedBy: actor.id,
        countedByName: actor.fullName,
      });
      if (counted === expected) await close(tx, actor, row, null, meta);
      return viewOne(tx, row.id);
    });
  }

  /** بقي الفرق بعد إعادة العدّ. يُكتب في الدفتر وتُفتح له قضية */
  accept(actor: Actor, id: number, note: string, meta: RequestMeta): Promise<BoxCheck> {
    return this.#db.asActor(actor, async (tx) => {
      await lockBox(tx, boxOf(actor));
      const row = await openCheck(tx, actor);
      if (row?.id !== id) throw notFound("الجرد");
      if ((await lastEntryOf(tx, actor)) !== row.lastEntryId) {
        throw new AppError(409, "box_moved", "تحرك صندوقك بعد الجرد. عدّه مرة ثانية");
      }
      const about = { at: new Date(), branchId: row.branchId, actor, documentId: id, note };
      for (const entry of boxCheckEntries(boxOf(actor), row.expected, row.counted)) {
        await postEntry(tx, { ...entry, ...about });
      }
      await openCashCase(tx, {
        subject: { boxCheckId: id },
        branchId: row.branchId,
        difference: row.counted - row.expected,
        holder: { id: actor.id, name: actor.fullName },
        actor,
        note,
      });
      await close(tx, actor, row, note, meta);
      return viewOne(tx, id);
    });
  }
}

async function openCheck(tx: Tx, actor: Actor): Promise<CheckRow | undefined> {
  const [row] = await tx
    .select()
    .from(boxChecks)
    .where(and(eq(boxChecks.ownerId, actor.id), isNull(boxChecks.closedAt)));
  return row;
}

const lastEntryOf = (tx: Tx, actor: Actor): Promise<number> =>
  elevated(tx, async () => {
    const { branchId, userId } = boxOf(actor);
    const [row] = await tx
      .select({ last: LAST_ENTRY })
      .from(accounts)
      .where(
        and(
          eq(accounts.kind, "cash_box"),
          eq(accounts.userId, userId),
          branchId === null ? isNull(accounts.branchId) : eq(accounts.branchId, branchId),
        ),
      );
    return row?.last ?? 0;
  });

async function close(
  tx: Tx,
  actor: Actor,
  { id, branchId, counted, expected }: CheckRow,
  note: string | null,
  meta: RequestMeta,
): Promise<void> {
  const lastEntryId = await lastEntryOf(tx, actor);
  await elevated(tx, () =>
    tx
      .update(boxChecks)
      .set({ closedAt: new Date(), lastEntryId, note })
      .where(eq(boxChecks.id, id)),
  );
  await writeAudit(tx, meta, {
    actor,
    action: "cash.box_checked",
    entity: { id, label: actor.fullName },
    branchId,
    after: { counted, difference: counted - expected, note },
  });
}

async function viewOne(tx: Tx, id: number): Promise<BoxCheck> {
  const found = await tx
    .select({ row: boxChecks, branchName: branchNameOf(boxChecks.branchId) })
    .from(boxChecks)
    .where(eq(boxChecks.id, id));
  return onlyRow(await viewAll(tx, found));
}

async function viewAll(
  tx: Tx,
  found: readonly { row: CheckRow; branchName: string | null }[],
): Promise<BoxCheck[]> {
  const ids = found.map(({ row }) => row.id);
  if (ids.length === 0) return [];
  const counts = await tx
    .select()
    .from(cashCounts)
    .where(inArray(cashCounts.boxCheckId, ids))
    .orderBy(asc(cashCounts.position));
  const opened = await tx
    .select({ id: cases.id, boxCheckId: cases.boxCheckId })
    .from(cases)
    .where(inArray(cases.boxCheckId, ids));
  return found.map(({ row, branchName }) => ({
    id: row.id,
    ownerId: row.ownerId,
    ownerName: row.ownerName,
    branchName,
    counts: counts
      .filter(({ boxCheckId }) => boxCheckId === row.id)
      .map(({ notes, total, countedByName, at }) => ({
        notes,
        total,
        countedByName,
        at: at.toISOString(),
      })),
    expected: row.expected,
    counted: row.counted,
    difference: row.counted - row.expected,
    checkedAt: row.checkedAt.toISOString(),
    closedAt: row.closedAt?.toISOString() ?? null,
    note: row.note,
    caseId: opened.find(({ boxCheckId }) => boxCheckId === row.id)?.id ?? null,
  }));
}
