/** تنبيهات نقد الفرع، لمن يعمل بالنقد أو يعتمده فقط. لا يظهر فيها مبلغ ما لم يُعدّ */
import {
  type BranchAlertKind,
  can,
  formatDate,
  type Permission,
  type WorkRules,
} from "@dahab/shared";
import { and, asc, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { accounts, boxFlags, cases, cashTransfers, payouts } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { dayStart } from "../branch-cash/working-day.ts";
import { counted, type Finding, hoursAgo, SHOWN, TOTAL } from "./finding.ts";

const SEES_CASH: readonly Permission[] = ["cash.receive", "cash.approve", "money.read"];

export type CashAlertKind = Extract<
  BranchAlertKind,
  | "branch_day_open"
  | "cash_over_limit"
  | "late_transfers"
  | "late_payouts"
  | "cash_cases"
  | "box_flags"
>;

export function cashAlerts(
  tx: Tx,
  actor: Actor,
  branchId: number,
  rules: WorkRules,
): Promise<Partial<Record<CashAlertKind, Finding>>> {
  if (!SEES_CASH.some((permission) => can(actor, permission))) return Promise.resolve({});
  // الأرصدة لا يقرؤها المحاسب مباشرة. هنا يعرف أن الحد فات، لا كم في الصناديق
  return elevated(tx, async () => ({
    branch_day_open: await dayLeftOpen(tx, branchId),
    cash_over_limit: await overLimit(tx, branchId, rules.branchCashLimit),
    late_transfers: counted(
      await tx
        .select({
          id: sql<string>`${cashTransfers.id}::text`,
          label: sql<string>`'رقم ' || ${cashTransfers.id} || ' مع ' || ${cashTransfers.carrierName}`,
          total: TOTAL,
        })
        .from(cashTransfers)
        .where(
          and(
            eq(cashTransfers.branchId, branchId),
            eq(cashTransfers.status, "sent"),
            lt(cashTransfers.sentAt, hoursAgo(rules.transferHours)),
          ),
        )
        .orderBy(asc(cashTransfers.sentAt))
        .limit(SHOWN),
    ),
    late_payouts: counted(
      await tx
        .select({
          id: sql<string>`${payouts.id}::text`,
          label: sql<string>`'الدفعة ' || ${payouts.id} || ' مع ' || ${payouts.carrierName}`,
          total: TOTAL,
        })
        .from(payouts)
        .where(
          and(
            eq(payouts.branchId, branchId),
            eq(payouts.status, "out"),
            lt(payouts.outAt, hoursAgo(rules.transferHours)),
          ),
        )
        .orderBy(asc(payouts.outAt))
        .limit(SHOWN),
    ),
    cash_cases: counted(
      await tx
        .select({
          id: sql<string>`${cases.id}::text`,
          label: sql<string>`'قضية ' || ${cases.id} || '، ' || ${cases.heldByName}`,
          total: TOTAL,
        })
        .from(cases)
        .where(
          and(
            eq(cases.branchId, branchId),
            inArray(cases.kind, ["cash_shortage", "cash_surplus", "courier_absent"]),
            isNull(cases.closedAt),
          ),
        )
        .orderBy(asc(cases.openedAt))
        .limit(SHOWN),
    ),
    box_flags: counted(
      await tx
        .select({
          id: sql<string>`${boxFlags.id}::text`,
          label: boxFlags.reason,
          total: TOTAL,
        })
        .from(boxFlags)
        .where(and(eq(boxFlags.branchId, branchId), isNull(boxFlags.clearedAt)))
        .orderBy(asc(boxFlags.id))
        .limit(SHOWN),
    ),
  }));
}

/** حركة في صندوق قبل بداية هذا اليوم لم يشملها إقفال */
async function dayLeftOpen(tx: Tx, branchId: number): Promise<Finding> {
  const { rows } = await tx.execute<{ day: string | null }>(sql`
    select to_char(min(l.at) at time zone 'Asia/Baghdad', 'YYYY-MM-DD') as day
    from accounts a join ledger_lines l on l.account_id = a.id
    where a.kind = 'cash_box' and a.branch_id = ${branchId}
      and l.at < ${dayStart().toISOString()}
      and l.entry_id > coalesce((select max(last_entry_id) from branch_closings
        where branch_id = ${branchId}), 0)`);
  const { day } = onlyRow(rows);
  return { count: day ? 1 : 0, first: day ? [{ id: day, label: `منذ ${formatDate(day)}` }] : [] };
}

async function overLimit(tx: Tx, branchId: number, limit: number): Promise<Finding> {
  const { total } = onlyRow(
    await tx
      .select({ total: sql<number>`coalesce(sum(${accounts.balance}), 0)`.mapWith(Number) })
      .from(accounts)
      .where(and(eq(accounts.kind, "cash_box"), eq(accounts.branchId, branchId))),
  );
  const isOver = total > limit;
  const label = `الحد ${limit.toLocaleString("en")} د.ع`;
  return { count: isOver ? 1 : 0, first: isOver ? [{ id: String(branchId), label }] : [] };
}
