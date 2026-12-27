/** هل يمكن أن تنتهي هذه القضية بتحميل موظف، وعلى كم */
import { can, isFeeReason } from "@dahab/shared";
import { and, desc, eq, gt, sql } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { charges, companyGoods, compensations, goodsDecisions } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import type { CaseRow } from "../cases/case-file.ts";

export interface Chargeable {
  /** null إذا كان عن نقص نقد */
  compensationId: number | null;
  /** null في الإدارة العامة */
  branchId: number | null;
  value: number;
}

const SOLD_FOR = sql`coalesce((
  select sum(${goodsDecisions.soldFor}) from ${goodsDecisions}
  join ${companyGoods} on ${companyGoods.id} = ${goodsDecisions.goodsId}
  where ${companyGoods.compensationId} = ${compensations.id}
    and ${goodsDecisions.status} = 'done'), 0)`;

/** مرة واحدة لكل قضية: نقص ما زال مفتوحاً، أو تعويض دخل مستحق التاجر */
export async function chargeableOf(
  tx: Tx,
  actor: Actor,
  about: CaseRow,
): Promise<Chargeable | null> {
  if (!can(actor, "differences.decide") || actor.id === about.heldById) return null;
  const isShortage = about.kind === "cash_shortage";
  if (isShortage && (about.closedAt || about.heldById === null)) return null;
  return elevated(tx, async () => {
    if ((await tx.$count(charges, eq(charges.caseId, about.id))) > 0) return null;
    if (isShortage) return { compensationId: null, branchId: about.branchId, value: about.value };
    const paid = await tx
      .select({
        id: compensations.id,
        branchId: compensations.branchId,
        reason: compensations.reason,
        // ما بيعت به البضاعة عاد إلينا، فلا يُحمّل
        value: sql<number>`${compensations.paidAmount} - ${SOLD_FOR}`.mapWith(Number),
      })
      .from(compensations)
      .where(
        and(
          eq(compensations.caseId, about.id),
          eq(compensations.status, "paid"),
          gt(compensations.paidAmount, 0),
        ),
      )
      .orderBy(desc(compensations.paidAmount));
    // الأجرة المُعادة نقص في الإيراد، وليست خسارة بضاعة يتحملها موظف
    const goods = paid.find(({ reason }) => !isFeeReason(reason));
    return goods && goods.value > 0
      ? { compensationId: goods.id, branchId: goods.branchId, value: goods.value }
      : null;
  });
}
