/** جرد الصندوق: صاحبه يعدّه ثم يظهر ما في الدفتر. بعده يساوي رصيده ما عُدّ فعلاً */
import {
  type Box,
  type BoxCheck,
  boxCheckEntries,
  type boxCheckListQuery,
  type CountInput,
  type NoteCounts,
  totalOf,
} from "@dahab/shared";
import { and, asc, desc, eq, inArray, isNull, lt, or, type SQL, sql } from "drizzle-orm";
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
import { type OldAnswer, oldSystemAnswer, viewCount } from "../cash/counting.ts";
import { UNDO_BLOCKER, undoWay } from "./box-undo-rules.ts";

export type CheckRow = typeof boxChecks.$inferSelect;
export interface BoxOwner {
  id: string;
  fullName: string;
  /** null صندوق في الإدارة العامة */
  branchId: number | null;
}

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
      const found = await selectChecks(tx, actor)
        .where(
          and(
            // or بلا شرط أول تحصر الإدارة العامة في صندوقها
            actor.scope === "company"
              ? undefined
              : or(inBranches(actor, boxChecks.branchId), eq(boxChecks.ownerId, actor.id)),
            query.id ? eq(boxChecks.id, query.id) : undefined,
            query.branchId ? eq(boxChecks.branchId, query.branchId) : undefined,
            query.cursor ? lt(boxChecks.id, query.cursor) : undefined,
          ),
        )
        .orderBy(desc(boxChecks.id))
        .limit(size + 1);
      const page = pageOf(found, ({ row }) => row.id, size);
      return { ...page, items: await viewAll(tx, actor, page.items) };
    });
  }

  /** العدّ الجديد يحل محل السابق، ويبقى السابق محفوظاً */
  count(actor: Actor, { notes, oldSystem }: CountInput, meta: RequestMeta): Promise<BoxCheck> {
    return this.#db.asActor(actor, async (tx) => {
      const old = await oldSystemAnswer(tx, actor.branchId, oldSystem);
      const row = await countBox(tx, actor, actor, notes, old);
      if (row.counted === row.expected) {
        await closeCheck(tx, row, null);
        await log(tx, actor, row, null, meta);
      }
      return viewCheck(tx, actor, row.id);
    });
  }

  /** بقي الفرق بعد إعادة العدّ. يُكتب في الدفتر وتُفتح له قضية */
  accept(actor: Actor, id: number, note: string, meta: RequestMeta): Promise<BoxCheck> {
    return this.#db.asActor(actor, async (tx) => {
      const [seen] = await elevated(tx, () =>
        tx
          .select({ branchId: boxChecks.branchId })
          .from(boxChecks)
          .where(and(eq(boxChecks.id, id), eq(boxChecks.ownerId, actor.id))),
      );
      if (!seen) throw notFound("الجرد");
      // قد يكون صندوقه في فرع غطّاه، فيُقفل هو لا صندوق عمله الآن
      const owner = { id: actor.id, fullName: actor.fullName, branchId: seen.branchId };
      await lockBox(tx, boxOf(owner));
      const row = await openCheck(tx, owner);
      if (row?.id !== id) throw notFound("الجرد");
      if ((await counterOf(tx, id)) !== actor.id) {
        throw new AppError(409, "counted_by_other", "عدّه المدير في غيابك. عدّه أنت أولاً");
      }
      await settleCheck(tx, actor, row, note);
      await log(tx, actor, row, note, meta);
      return viewCheck(tx, actor, id);
    });
  }
}

/** يقفل الصندوق ويكتب العدّ. العدّ الجديد يبدأ الجرد من جديد، أياً كان من عدّ قبله */
export async function countBox(
  tx: Tx,
  owner: BoxOwner,
  counter: Actor,
  notes: NoteCounts,
  old: OldAnswer,
): Promise<CheckRow> {
  const box = boxOf(owner);
  const expected = await lockBox(tx, box);
  const counted = totalOf(notes);
  const open = await openCheck(tx, owner);
  const now = {
    expected,
    counted,
    lastEntryId: await lastEntryOf(tx, box),
    checkedAt: new Date(),
    branchId: owner.branchId,
  };
  return elevated(tx, async () => {
    const row = onlyRow(
      open
        ? await tx.update(boxChecks).set(now).where(eq(boxChecks.id, open.id)).returning()
        : await tx
            .insert(boxChecks)
            .values({ ...now, ownerId: owner.id, ownerName: owner.fullName })
            .returning(),
    );
    await tx.insert(cashCounts).values({
      ...old,
      boxCheckId: row.id,
      position: (await tx.$count(cashCounts, eq(cashCounts.boxCheckId, row.id))) + 1,
      notes,
      total: counted,
      countedBy: counter.id,
      countedByName: counter.fullName,
    });
    return row;
  });
}

/** يصير الرصيد ما عُدّ، والفرق قضية باسم صاحب الصندوق. الصندوق مقفل قبلها */
export async function settleCheck(
  tx: Tx,
  actor: Actor,
  row: CheckRow,
  note: string,
): Promise<void> {
  const { id, branchId, ownerId, ownerName, expected, counted } = row;
  const box = { branchId, userId: ownerId };
  if ((await lastEntryOf(tx, box)) !== row.lastEntryId) {
    throw new AppError(409, "box_moved", "تحرك الصندوق بعد الجرد. يُعدّ مرة ثانية");
  }
  const about = { at: new Date(), branchId, actor, documentId: id, note };
  for (const entry of boxCheckEntries(box, expected, counted)) {
    await postEntry(tx, { ...entry, ...about });
  }
  await openCashCase(tx, {
    subject: { boxCheckId: id },
    branchId,
    difference: counted - expected,
    holder: { id: ownerId, name: ownerName },
    actor,
    note,
  });
  await closeCheck(tx, row, note);
}

/** من عدّه آخر مرة */
export const counterOf = (tx: Tx, checkId: number): Promise<string> =>
  elevated(tx, async () => {
    const [last] = await tx
      .select({ countedBy: cashCounts.countedBy })
      .from(cashCounts)
      .where(eq(cashCounts.boxCheckId, checkId))
      .orderBy(desc(cashCounts.position))
      .limit(1);
    if (!last) throw new Error(`box check ${checkId} was counted by no one`);
    return last.countedBy;
  });

/** بعد تحديد الجردات المسموحة، نقرأ آخر عدّ للجميع مرة واحدة داخل معاملة الدفتر. */
export async function countersOf(tx: Tx, ids: number[]) {
  const counters = new Map<number, string>();
  if (!ids.length) return counters;
  const latest = await tx
    .selectDistinctOn([cashCounts.boxCheckId], {
      id: cashCounts.boxCheckId,
      countedBy: cashCounts.countedBy,
    })
    .from(cashCounts)
    .where(inArray(cashCounts.boxCheckId, ids))
    .orderBy(cashCounts.boxCheckId, desc(cashCounts.position));
  for (const { id, countedBy } of latest) if (id !== null) counters.set(id, countedBy);
  for (const id of ids)
    if (!counters.has(id)) throw new Error(`box check ${id} was counted by no one`);
  return counters;
}

/** جرد هذا الصندوق وحده: من يغطي فرعاً له صندوق في كل فرع، وعدّ أحدهما لا يمحو فرق الآخر */
const openCheck = (
  tx: Tx,
  { id, branchId }: Pick<BoxOwner, "id" | "branchId">,
): Promise<CheckRow | undefined> =>
  elevated(tx, async () => {
    const [row] = await tx
      .select()
      .from(boxChecks)
      .where(
        and(
          eq(boxChecks.ownerId, id),
          branchId === null ? isNull(boxChecks.branchId) : eq(boxChecks.branchId, branchId),
          isNull(boxChecks.closedAt),
        ),
      );
    return row;
  });

const lastEntryOf = (tx: Tx, { branchId, userId }: Box): Promise<number> =>
  elevated(tx, async () => {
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

async function closeCheck(tx: Tx, row: CheckRow, note: string | null): Promise<void> {
  const lastEntryId = await lastEntryOf(tx, { branchId: row.branchId, userId: row.ownerId });
  await elevated(tx, () =>
    tx
      .update(boxChecks)
      .set({ closedAt: new Date(), lastEntryId, note })
      .where(eq(boxChecks.id, row.id)),
  );
}

const log = (tx: Tx, actor: Actor, row: CheckRow, note: string | null, meta: RequestMeta) =>
  writeAudit(tx, meta, {
    actor,
    action: "cash.box_checked",
    entity: { id: row.id, label: row.ownerName },
    branchId: row.branchId,
    after: { counted: row.counted, difference: row.counted - row.expected, note },
  });

/** من يناديها فحص حق المستخدم في الجرد نفسه */
export const viewCheck = (tx: Tx, actor: Actor, id: number): Promise<BoxCheck> =>
  elevated(tx, async () => onlyRow(await checksWhere(tx, actor, eq(boxChecks.id, id))));

export const checksWhere = async (
  tx: Tx,
  actor: Actor,
  where: SQL | undefined,
): Promise<BoxCheck[]> =>
  viewAll(tx, actor, await selectChecks(tx, actor).where(where).orderBy(asc(boxChecks.id)));

const selectChecks = (tx: Tx, actor: Actor) =>
  tx
    .select({
      row: boxChecks,
      branchName: branchNameOf(boxChecks.branchId),
      isInScope: sql<boolean>`${inBranches(actor, boxChecks.branchId) ?? sql`true`}`,
      blocker: UNDO_BLOCKER,
    })
    .from(boxChecks)
    .$dynamic();
type Found = Awaited<ReturnType<typeof selectChecks>>[number];

async function viewAll(tx: Tx, actor: Actor, found: readonly Found[]): Promise<BoxCheck[]> {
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
  const byCheck = Map.groupBy(counts, (count) => count.boxCheckId);
  const casesByCheck = Map.groupBy(opened, (row) => row.boxCheckId);
  const waitsFor = ({ id, ownerId, closedAt }: CheckRow): BoxCheck["waitsFor"] => {
    if (closedAt) return null;
    const last = byCheck.get(id)?.at(-1);
    return last?.countedBy === ownerId ? "owner" : "witness";
  };
  return found.map(({ row, branchName, isInScope, blocker }) => ({
    id: row.id,
    branchId: row.branchId,
    waitsFor: waitsFor(row),
    ownerId: row.ownerId,
    ownerName: row.ownerName,
    branchName,
    counts: (byCheck.get(row.id) ?? []).map(viewCount),
    expected: row.expected,
    counted: row.counted,
    difference: row.counted - row.expected,
    checkedAt: row.checkedAt.toISOString(),
    closedAt: row.closedAt?.toISOString() ?? null,
    note: row.note,
    caseId: casesByCheck.get(row.id)?.[0]?.id ?? null,
    undone: row.undoneAt && {
      at: row.undoneAt.toISOString(),
      byName: row.undoneByName ?? "",
      note: row.undoneNote ?? "",
    },
    undo: blocker
      ? null
      : undoWay(actor, row, {
          counterId: byCheck.get(row.id)?.at(-1)?.countedBy,
          isInScope,
        }),
  }));
}
