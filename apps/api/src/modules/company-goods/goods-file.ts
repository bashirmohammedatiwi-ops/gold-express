/** صف البضاعة وقرارها الحي وسجلها: قراءتها مقفلة، وتعديلها، وما يُكتب فيها */
import type { GoodsStep } from "@dahab/shared";
import { and, asc, eq, inArray, or, type SQL } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import {
  cases,
  companyGoods,
  compensations,
  goodsDecisions,
  goodsEvents,
} from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { notFound } from "../../lib/errors.ts";
import { inBranches } from "../../lib/scope.ts";
import { closeCase, lockCase, type Who } from "../cases/case-file.ts";
import type { CompensationRow } from "../compensations/compensation-rules.ts";
import { lockMerchantMoney } from "../payouts/dues.ts";
import { holdShipment, type ShipmentRow } from "../shipments/shipment-row.ts";

export type GoodsRow = typeof companyGoods.$inferSelect;
export type DecisionRow = typeof goodsDecisions.$inferSelect;
export type EventRow = typeof goodsEvents.$inferSelect;
type Values = typeof companyGoods.$inferInsert;

/** من فتح قضيتها ومن كانت بعهدته لا يقرران فيها */
export interface GoodsPeople {
  openedBy: string | null;
  heldById: string | null;
}
export interface GoodsFile {
  row: GoodsRow;
  /** ينتظر موافقة أو تنفيذاً */
  decision: DecisionRow | null;
  /** من وافق على هذا القرار */
  approvals: readonly EventRow[];
  about: GoodsPeople;
}
export interface LockedGoods extends GoodsFile {
  shipment: ShipmentRow;
  /** null للقطع الباقية */
  claim: CompensationRow | null;
}

export const LIVE_DECISION = ["waiting", "approved"] as const;

/** فرع مصروفها، والفرع الذي هي في مخزنه */
export const goodsInScope = (actor: Actor): SQL | undefined =>
  actor.scope === "company"
    ? undefined
    : or(inBranches(actor, companyGoods.branchId), inBranches(actor, companyGoods.heldAtId));

/** الشحنة ثم مال التاجر ثم القضية ثم التعويض ثم البضاعة، كما في بقية الأقسام */
export async function lockGoods(tx: Tx, which: SQL | undefined): Promise<LockedGoods> {
  const [seen] = await tx.select().from(companyGoods).where(which);
  if (!seen) throw notFound("البضاعة");
  const shipment = await holdShipment(tx, seen.shipmentId);
  await lockMerchantMoney(tx, seen.merchantId);
  const about = await lockCase(tx, seen.caseId);
  return elevated(tx, async () => {
    const claim =
      seen.compensationId === null
        ? null
        : onlyRow(
            await tx
              .select()
              .from(compensations)
              .where(eq(compensations.id, seen.compensationId))
              .for("update"),
          );
    const row = onlyRow(
      await tx.select().from(companyGoods).where(eq(companyGoods.id, seen.id)).for("update"),
    );
    const [decision = null] = await tx
      .select()
      .from(goodsDecisions)
      .where(and(eq(goodsDecisions.goodsId, row.id), inArray(goodsDecisions.status, LIVE_DECISION)))
      .for("update");
    const approvals = decision ? await approvalsOf(tx, [decision.id]) : [];
    return { shipment, claim, row, decision, approvals, about };
  });
}

export const approvalsOf = (tx: Tx, decisionIds: number[]): Promise<EventRow[]> =>
  tx
    .select()
    .from(goodsEvents)
    .where(and(inArray(goodsEvents.decisionId, decisionIds), eq(goodsEvents.step, "approve")))
    .orderBy(asc(goodsEvents.id));

export const saveGoods = (tx: Tx, id: number, values: Partial<Values>): Promise<GoodsRow> =>
  elevated(tx, async () =>
    onlyRow(await tx.update(companyGoods).set(values).where(eq(companyGoods.id, id)).returning()),
  );

export const saveDecision = (
  tx: Tx,
  id: number,
  values: Partial<typeof goodsDecisions.$inferInsert>,
) => elevated(tx, () => tx.update(goodsDecisions).set(values).where(eq(goodsDecisions.id, id)));

export async function addGoodsEvent(
  tx: Tx,
  { goodsId, decisionId = null }: { goodsId: number; decisionId?: number | null },
  step: GoodsStep,
  actor: Who,
  note: string | null = null,
): Promise<void> {
  await elevated(tx, () =>
    tx.insert(goodsEvents).values({
      ...{ goodsId, decisionId, step, note },
      ...{ actorId: actor?.id ?? null, actorName: actor?.fullName ?? null },
    }),
  );
}

/** لم تصل في موعدها ففُتحت لها قضية، وعُرف الآن ما حدث لها */
export async function closeLateCase(
  tx: Tx,
  { lateCaseId }: GoodsRow,
  closing: Parameters<typeof closeCase>[2],
): Promise<void> {
  if (lateCaseId === null) return;
  const [open] = await elevated(tx, () =>
    tx.select({ closedAt: cases.closedAt }).from(cases).where(eq(cases.id, lateCaseId)),
  );
  if (open?.closedAt === null) await closeCase(tx, await lockCase(tx, lateCaseId), closing);
}
