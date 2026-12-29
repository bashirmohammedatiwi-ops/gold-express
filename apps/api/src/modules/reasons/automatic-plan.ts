/**
 * ما يحدث وحده بعد زيارة فشلت: تُعاد المحاولة بعد مدة، أو يتأكد راجعها بعد آخر زيارة.
 * يُكتب موعده في جدول، وتنفذه مهمة كل دقيقة (automatic-run.ts).
 */
import type { AutomaticStep, FollowUpKind } from "@dahab/shared";
import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { automaticSteps, merchants, reasons } from "../../db/schema/index.ts";
import { dueAt } from "../../lib/workplace.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";

export type Step = typeof automaticSteps.$inferSelect;

/** ما زالت تنتظر من يقرر فيها: لم تُسلَّم ولم تُؤجَّل ولم يتأكد راجعها */
export const isStuck = (row: ShipmentRow): boolean =>
  (row.status === "out_for_delivery" || row.status === "at_warehouse") &&
  row.direction === "forward" &&
  row.failureReason !== null &&
  row.returnDecidedAt === null &&
  row.carrierId === null;

/** السبب الرئيسي وما يحدث بعده. التفصيل يتبع سببه */
async function ruleOf(tx: Tx, reasonId: number) {
  const [own] = await tx.select().from(reasons).where(eq(reasons.id, reasonId));
  if (!own?.parentId) return own;
  const [main] = await tx.select().from(reasons).where(eq(reasons.id, own.parentId));
  return main;
}

export const triedAgain = (tx: Tx, shipmentId: number, reasonId: number): Promise<number> =>
  elevated(tx, () =>
    tx.$count(
      automaticSteps,
      and(
        eq(automaticSteps.shipmentId, shipmentId),
        eq(automaticSteps.reasonId, reasonId),
        eq(automaticSteps.outcome, "done"),
      ),
    ),
  );

/**
 * true إذا لا يُسأل عنها أحد، فلا تُفتح مهمة متابعة. kind ما كانت المتابعة ستفتحه.
 * الغالية وما عند شركة توصيل يتابعهما موظف دائماً.
 */
export async function planStep(tx: Tx, row: ShipmentRow, kind: FollowUpKind): Promise<boolean> {
  await dropStep(tx, row.id);
  if (row.carrierId !== null || kind === "high_value") return false;
  if (await planByReason(tx, row, kind)) return true;
  if (!(await isExempt(tx, row.merchantId))) return false;
  // تخرج في زياراتها كغيرها، وبعد آخرها يتأكد راجعها بلا اتصال
  if (kind === "confirm_return") {
    await openStep(tx, { shipmentId: row.id, action: "return", dueAt: new Date() });
  }
  return true;
}

/** طلب التاجر ألا نتصل بأحد عن شحناته. من يسجل الفشل مندوب لا يرى التجار */
const isExempt = (tx: Tx, merchantId: number): Promise<boolean> =>
  elevated(tx, async () => {
    const exempt = and(eq(merchants.id, merchantId), isNotNull(merchants.noFollowUpReason));
    return (await tx.$count(merchants, exempt)) > 0;
  });

async function planByReason(tx: Tx, row: ShipmentRow, kind: FollowUpKind): Promise<boolean> {
  if (row.reasonId === null) return false;
  const rule = await ruleOf(tx, row.reasonId);
  if (!rule || rule.action === "none") return false;
  const isLast = kind === "confirm_return";
  // الإعادة لما بقيت له زيارات، والتأكيد لما انتهت زياراته
  if ((rule.action === "return") !== isLast) return false;
  if (rule.action === "retry" && (await triedAgain(tx, row.id, rule.id)) >= rule.times) {
    return false;
  }
  const at = await dueAt(tx, row.currentBranchId, { clock: "work", minutes: rule.waitHours * 60 });
  await openStep(tx, { shipmentId: row.id, reasonId: rule.id, action: rule.action, dueAt: at });
  return true;
}

export const openStep = (tx: Tx, values: typeof automaticSteps.$inferInsert) =>
  elevated(tx, () => tx.insert(automaticSteps).values(values));

/** نتيجة أحدث تلغي ما كان ينتظر */
export const dropStep = (tx: Tx, shipmentId: number) =>
  elevated(tx, () =>
    tx
      .update(automaticSteps)
      .set({ closedAt: new Date(), outcome: "dropped" })
      .where(and(eq(automaticSteps.shipmentId, shipmentId), isNull(automaticSteps.closedAt))),
  );

/** ما ينتظر وقته الآن، لصفحة الشحنة */
export async function waitingStep(tx: Tx, row: ShipmentRow): Promise<AutomaticStep | null> {
  if (!isStuck(row)) return null;
  const [step] = await tx
    .select({ action: automaticSteps.action, dueAt: automaticSteps.dueAt })
    .from(automaticSteps)
    .where(and(eq(automaticSteps.shipmentId, row.id), isNull(automaticSteps.closedAt)));
  return step ? { action: step.action, dueAt: step.dueAt.toISOString() } : null;
}
