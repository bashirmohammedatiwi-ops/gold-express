/**
 * ملف السلفة: ما يُكتب فيها وفي سجلها، وشروط التاجر، وحد الشركة. مال التاجر مقفل قبل كل كتابة.
 */
import { type AdvanceEventKind, type AuditAction, advanceRemaining } from "@dahab/shared";
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { advanceEvents, advances, advanceTerms } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { NO_REQUEST, writeAudit } from "../../lib/audit.ts";
import { CompanyLimitRule } from "../../lib/company-limits.ts";

export type AdvanceRow = typeof advances.$inferSelect;
export interface By {
  actor: Actor;
  meta: RequestMeta;
}

export const LEFT = sql<number>`${advances.amount} - ${advances.repaid} - ${advances.writtenOff}`;

export const LIMIT = new CompanyLimitRule({
  kind: "advances",
  action: "advance.limit_set",
  grantedOf: (tx, except) =>
    elevated(tx, async () => {
      const { granted } = onlyRow(
        await tx
          .select({ granted: sql<number>`coalesce(sum(${LEFT}), 0)`.mapWith(Number) })
          .from(advances)
          .where(
            and(
              inArray(advances.status, ["approved", "open"]),
              except === undefined ? undefined : ne(advances.merchantId, except),
            ),
          ),
      );
      return granted;
    }),
});

/** أعلى سلفة لهذا التاجر. null إذا لم تُفتح له */
export const termsOf = (tx: Tx, merchantId: number): Promise<number | null> =>
  elevated(tx, async () => {
    const [terms] = await tx
      .select({ ceiling: advanceTerms.ceiling })
      .from(advanceTerms)
      .where(eq(advanceTerms.merchantId, merchantId));
    return terms?.ceiling ?? null;
  });

export const saveAdvance = (tx: Tx, id: number, values: Partial<typeof advances.$inferInsert>) =>
  elevated(tx, () => tx.update(advances).set(values).where(eq(advances.id, id)));

export const readAdvance = (tx: Tx, id: number): Promise<AdvanceRow> =>
  elevated(tx, async () => onlyRow(await tx.select().from(advances).where(eq(advances.id, id))));

interface Step {
  event: AdvanceEventKind;
  /** ما يستحق سطراً في سجل التغييرات. تسديد كل شحنة لا يستحقه */
  action?: AuditAction;
  amount?: number;
  note?: string | null;
  details?: Record<string, unknown>;
}

/** لا تغيير في سلفة بلا سطر في سجلها */
export async function logAdvance(
  tx: Tx,
  row: AdvanceRow,
  /** null للنظام نفسه */
  by: By | null,
  { event, action, amount, note = null, details }: Step,
): Promise<void> {
  await elevated(tx, () =>
    tx.insert(advanceEvents).values({
      advanceId: row.id,
      kind: event,
      actorId: by?.actor.id ?? null,
      actorName: by?.actor.fullName ?? null,
      amount: amount ?? null,
      note,
    }),
  );
  if (!action) return;
  const change = {
    action,
    entity: { id: row.id, label: row.merchantName },
    branchId: row.branchId,
    after: { ...(amount !== undefined && { amount }), ...(note && { note }), ...details },
  };
  await (by
    ? writeAudit(tx, by.meta, { ...change, actor: by.actor })
    : elevated(tx, () => writeAudit(tx, NO_REQUEST, { ...change, actor: null })));
}

export const remainingOf = (row: AdvanceRow): number => advanceRemaining(row);
