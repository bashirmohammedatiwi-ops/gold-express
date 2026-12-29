/** المطابقة كما تُقرأ: لموظفنا وللشركة من بوابتها. الاثنان يريان السطر نفسه */
import {
  isReconciled,
  type ReconcileReason,
  type ReconcileRow,
  type ReconcileView,
  type Reconciliation,
  type ReconciliationFile,
  type reconcileRowsQuery,
} from "@dahab/shared";
import { and, asc, desc, eq, gt, ilike, lt, ne, notInArray, or, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Tx } from "../../../db/client.ts";
import {
  carrierReconciliations,
  merchants,
  carrierReconciliationRows as rows,
} from "../../../db/schema/index.ts";
import { notFound } from "../../../lib/errors.ts";
import { PAGE, pageOf } from "../../../lib/page.ts";
import type { ReconciliationRow } from "./compare.ts";

const IS_WAITING = and(ne(rows.outcome, "matched"), notInArray(rows.step, ["ours", "theirs"]));
const VIEWS: Record<ReconcileView, SQL | undefined> = {
  waiting: IS_WAITING,
  different: eq(rows.outcome, "different"),
  missing_here: eq(rows.outcome, "missing_here"),
  missing_there: eq(rows.outcome, "missing_there"),
  matched: eq(rows.outcome, "matched"),
  all: undefined,
};

const SHOWN = {
  one: carrierReconciliations,
  carrierName: merchants.name,
  waiting: sql<number>`(select count(*)::int from ${rows}
    where ${rows.reconciliationId} = ${carrierReconciliations.id} and ${IS_WAITING})`,
};
interface Read {
  one: ReconciliationRow;
  carrierName: string;
  waiting: number;
}
const viewOf = ({ one, carrierName, waiting }: Read): Reconciliation => ({
  ...{ id: one.id, carrierId: one.carrierId, carrierName, waiting },
  ...{ from: one.fromDay, to: one.toDay, covers: one.covers, source: one.source },
  ...{ fileName: one.fileName, byName: one.byName, isTheirs: one.byId === null },
  ...{ at: one.createdAt.toISOString(), comparedAt: one.comparedAt.toISOString() },
  ...{ matched: one.matched, different: one.different },
  ...{ missingHere: one.missingHere, missingThere: one.missingThere },
  ours: { cash: one.ourCash, fee: one.ourFee },
  theirs: { cash: one.theirCash, fee: one.theirFee },
});

const readAll = (tx: Tx, where: SQL | undefined, size: number) =>
  tx
    .select(SHOWN)
    .from(carrierReconciliations)
    .innerJoin(merchants, eq(merchants.id, carrierReconciliations.carrierId))
    .where(where)
    .orderBy(desc(carrierReconciliations.id))
    .limit(size);

export async function listOf(tx: Tx, carrierId: number, cursor?: number, size = PAGE) {
  const found = await readAll(
    tx,
    and(
      eq(carrierReconciliations.carrierId, carrierId),
      cursor ? lt(carrierReconciliations.id, cursor) : undefined,
    ),
    size + 1,
  );
  const { items, nextCursor } = pageOf(found, ({ one }) => one.id, size);
  return { items: items.map(viewOf), nextCursor };
}

/** ما ينتظر الشركة وما أجابت عنه، في كل مطابقاتها. من الفهرس الذي لا يحمل إلا ما ينتظر */
export async function questionsOf(
  tx: Tx,
  carrierId: number,
): Promise<{ asked: number; answered: number }> {
  const at = (step: "asked" | "answered") =>
    sql<number>`count(*) filter (where ${rows.step} = ${step})::int`;
  const [counts] = await tx
    .select({ asked: at("asked"), answered: at("answered") })
    .from(rows)
    .innerJoin(carrierReconciliations, eq(carrierReconciliations.id, rows.reconciliationId))
    .where(and(eq(carrierReconciliations.carrierId, carrierId), IS_WAITING));
  return counts ?? { asked: 0, answered: 0 };
}

export async function fileOf(
  tx: Tx,
  id: number,
  follow: boolean,
  carrierId?: number,
): Promise<ReconciliationFile> {
  const [found] = await readAll(
    tx,
    and(
      eq(carrierReconciliations.id, id),
      carrierId === undefined ? undefined : eq(carrierReconciliations.carrierId, carrierId),
    ),
    1,
  );
  if (!found) throw notFound("المطابقة");
  const { rows: reasons } = await tx.execute<{ reason: ReconcileReason; rows: number }>(sql`
    select reason, count(*)::int as rows
    from carrier_reconciliation_rows r, unnest(r.reasons) reason
    where r.reconciliation_id = ${id} and r.outcome <> 'matched'
      and r.step not in ('ours', 'theirs')
    group by reason order by count(*) desc, reason`);
  return { ...viewOf(found), reasons, can: { follow } };
}

/** الرقم كما يُكتب في البحث: رقمنا أو رقمها، ولو جزء منه */
const isLike = (search: string) => {
  const part = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
  return or(ilike(rows.number, part), ilike(rows.theirNumber, part));
};

export async function rowsOf(
  tx: Tx,
  id: number,
  { view, reason, search, cursor }: z.output<typeof reconcileRowsQuery>,
  size = PAGE,
): Promise<{ items: ReconcileRow[]; nextCursor: number | null }> {
  const found = await tx
    .select()
    .from(rows)
    .where(
      and(
        eq(rows.reconciliationId, id),
        VIEWS[view],
        reason && sql`${reason} = any (${rows.reasons})`,
        search ? isLike(search) : undefined,
        cursor ? gt(rows.id, cursor) : undefined,
      ),
    )
    .orderBy(asc(rows.id))
    .limit(size + 1);
  const page = pageOf(found, (row) => row.id, size);
  return { items: page.items.map(rowView), nextCursor: page.nextCursor };
}

export function rowView(row: typeof rows.$inferSelect): ReconcileRow {
  const { ourState, ourCash, ourFee } = row;
  return {
    ...{ id: row.id, number: row.number, theirNumber: row.theirNumber, line: row.line },
    ...{ isOurs: row.isOurs, outcome: row.outcome, differs: row.differs, reasons: row.reasons },
    ours:
      ourState === null
        ? null
        : { state: ourState, cash: ourCash ?? 0, fee: ourFee ?? 0, day: row.ourDay },
    theirs:
      row.line === null
        ? null
        : { state: row.saidState, cash: row.saidCash, fee: row.saidFee, day: row.saidDay },
    ...{ step: row.step, note: row.note, noteByName: row.noteByName },
    noteAt: row.noteAt?.toISOString() ?? null,
    ...{ answer: row.answer, answerByName: row.answerByName },
    answerAt: row.answerAt?.toISOString() ?? null,
    canHold:
      row.reasons.includes("other_amount") && ourState === "delivered" && !isReconciled(row.step),
  };
}

export const onlyRowOf = async (tx: Tx, id: number) => {
  const [row] = await tx.select().from(rows).where(eq(rows.id, id)).for("update");
  if (!row) throw notFound("السطر");
  return row;
};
