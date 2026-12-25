/** سطر «عند التسليم» كما يراه المستخدم، وما يستطيع فعله به */
import { can, type EarlyPay, type EarlyPayAction } from "@dahab/shared";
import { and, desc, eq, type SQL, sql } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { earlyPays, merchants } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { branchNameOf, inBranches } from "../../lib/scope.ts";

export type EarlyPayRow = typeof earlyPays.$inferSelect;

const iso = (moment: Date | null) => moment?.toISOString() ?? null;

/** السقف مال الشركة كلها، فقراره للإدارة العامة وحدها */
export const decides = (actor: Actor): boolean =>
  can(actor, "early_pay.decide") && actor.scope === "company";

export function actionsFor(actor: Actor, row: EarlyPayRow): EarlyPayAction[] {
  if (row.status === "requested") {
    // من أعدّ الطلب يسحبه، ولا يوافق عليه
    if (actor.id === row.requestedBy) return ["reject"];
    return decides(actor) ? ["approve", "reject"] : [];
  }
  if (row.status !== "active" || row.endsAt) return [];
  const actions: EarlyPayAction[] = [];
  if (row.pausedAt && decides(actor)) actions.push("resume");
  if (can(actor, "early_pay.request") || decides(actor)) actions.push("end");
  return actions;
}

export async function earlyPaysWhere(
  tx: Tx,
  actor: Actor,
  where: SQL | undefined,
  limit = 2,
): Promise<EarlyPay[]> {
  const rows = await tx
    .select({
      row: earlyPays,
      merchantId: merchants.id,
      merchantName: merchants.name,
      branchName: branchNameOf(merchants.branchId),
    })
    .from(earlyPays)
    .innerJoin(merchants, eq(merchants.id, earlyPays.merchantId))
    .where(and(inBranches(actor, merchants.branchId), where))
    .orderBy(desc(earlyPays.id))
    .limit(limit);
  const used = await usedBy(
    tx,
    rows.map(({ merchantId }) => merchantId),
  );
  return rows.map(({ row, merchantId, merchantName, branchName }) => ({
    id: row.id,
    merchantId,
    merchantName,
    branchName,
    status: row.status === "active" && isOver(row) ? "ended" : row.status,
    ceiling: row.ceiling,
    used: used.get(merchantId) ?? 0,
    requestedByName: row.requestedByName,
    requestedAt: row.createdAt.toISOString(),
    requestNote: row.requestNote,
    decidedByName: row.decidedByName,
    decidedAt: iso(row.decidedAt),
    decisionNote: row.decisionNote,
    pausedAt: iso(row.pausedAt),
    pauseReason: row.pauseReason,
    endsAt: iso(row.endsAt),
    endNote: row.endNote,
    actions: actionsFor(actor, row),
  }));
}

const isOver = ({ endsAt }: EarlyPayRow) => endsAt !== null && endsAt <= new Date();

const usedBy = (tx: Tx, merchantIds: number[]) =>
  elevated(tx, async () => {
    const { rows } = await tx.execute<{ id: number; used: string }>(
      sql`select id, early_pay_used(id) as used
        from unnest(${sql.param(merchantIds)}::int[]) as id`,
    );
    return new Map(rows.map(({ id, used }) => [id, Number(used)]));
  });
