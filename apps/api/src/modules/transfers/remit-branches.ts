/** المطلوب توريده من كل فرع في جدول واحد، فتُعرف الفروع التي تأخرت بلا فتحها واحداً واحداً */
import { INITIAL_WORK_RULES, type RemitBranch, requiredOf, type WorkRules } from "@dahab/shared";
import { and, asc, eq, gt, inArray, isNull, type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import {
  accounts,
  boxFlags,
  branches,
  cashTransfers,
  payouts,
  workRules,
} from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { receivesCash } from "../../lib/hidden-cash.ts";
import { branchesInScope } from "../../lib/scope.ts";
import { OPEN_TRANSFERS } from "./transfer-view.ts";

/** بلا جدول قبل الاسم في الاستعلام الخارجي، فلكل مجموع اسمه */
const sumOf = (column: PgColumn) => sql<number>`sum(${column})`.mapWith(Number);

export const remitBranches = (db: Db, actor: Actor): Promise<RemitBranch[]> =>
  db.asActor(actor, async (tx) => {
    const rows = await elevated(tx, () => readBranches(tx, actor));
    const rulesOf = await workRulesOf(tx);
    // من يعدّ التوريد لا يعرف مبلغه قبل عدّه
    const isHidden = receivesCash(actor);
    return rows
      .map(({ id, name, boxes, payouts, flagged, open, lastSentAt }) => {
        const { operatingFloat: float, branchCashLimit } = rulesOf(id);
        return {
          row: {
            branchId: id,
            branchName: name,
            boxes: isHidden ? null : boxes,
            kept: float + payouts + flagged,
            required: isHidden ? null : requiredOf({ boxes, own: boxes, float, payouts, flagged }),
            isOverLimit: boxes > branchCashLimit,
            open,
            lastSentAt,
          },
          over: boxes - branchCashLimit,
        };
      })
      .sort((a, b) => b.over - a.over)
      .map(({ row }) => row);
  });

async function readBranches(tx: Tx, actor: Actor) {
  const boxes = tx
    .select({ branchId: accounts.branchId, sum: sumOf(accounts.balance).as("in_boxes") })
    .from(accounts)
    .where(eq(accounts.kind, "cash_box"))
    .groupBy(accounts.branchId)
    .as("boxes");
  const coming = tx
    .select({ branchId: payouts.branchId, sum: sumOf(payouts.amount).as("in_payouts") })
    .from(payouts)
    .where(inArray(payouts.status, ["reviewed", "approved"]))
    .groupBy(payouts.branchId)
    .as("coming");
  const flags = tx
    .select({ branchId: boxFlags.branchId, sum: sumOf(boxFlags.amount).as("in_flags") })
    .from(boxFlags)
    .where(and(isNull(boxFlags.clearedAt), gt(boxFlags.amount, 0)))
    .groupBy(boxFlags.branchId)
    .as("flags");
  const remits = tx
    .select({
      branchId: cashTransfers.branchId,
      openId: sql<number | null>`max(${cashTransfers.id})
        filter (where ${inArray(cashTransfers.status, [...OPEN_TRANSFERS])})`.as("open_id"),
      lastSentAt: sql<Date | null>`max(${cashTransfers.sentAt})`
        .mapWith(cashTransfers.sentAt)
        .as("last_sent_at"),
    })
    .from(cashTransfers)
    .where(eq(cashTransfers.kind, "remit"))
    .groupBy(cashTransfers.branchId)
    .as("remits");
  const zeroIfNone = (column: SQL.Aliased<number>) =>
    sql<number>`coalesce(${column}, 0)`.mapWith(Number);
  const rows = await tx
    .select({
      id: branches.id,
      name: branches.name,
      boxes: zeroIfNone(boxes.sum),
      payouts: zeroIfNone(coming.sum),
      flagged: zeroIfNone(flags.sum),
      openId: cashTransfers.id,
      openStatus: cashTransfers.status,
      lastSentAt: remits.lastSentAt,
    })
    .from(branches)
    .leftJoin(boxes, eq(boxes.branchId, branches.id))
    .leftJoin(coming, eq(coming.branchId, branches.id))
    .leftJoin(flags, eq(flags.branchId, branches.id))
    .leftJoin(remits, eq(remits.branchId, branches.id))
    .leftJoin(cashTransfers, eq(cashTransfers.id, remits.openId))
    .where(branchesInScope(actor))
    .orderBy(asc(branches.name));
  return rows.map(({ openId, openStatus, lastSentAt, ...row }) => ({
    ...row,
    open: openId === null || openStatus === null ? null : { id: openId, status: openStatus },
    lastSentAt: lastSentAt?.toISOString() ?? null,
  }));
}

/** أرقام الفرع ثم الشركة ثم الأولية، مثل workplaceOf لكن لكل الفروع بقراءة واحدة */
async function workRulesOf(tx: Tx): Promise<(branchId: number) => WorkRules> {
  const rows = await tx
    .select({ branchId: workRules.branchId, rules: workRules.rules })
    .from(workRules);
  const saved = new Map(rows.map(({ branchId, rules }) => [branchId, rules]));
  const company = { ...INITIAL_WORK_RULES, ...saved.get(null) };
  return (branchId) => ({ ...company, ...saved.get(branchId) });
}
