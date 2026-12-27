/**
 * من أين تصير البضاعة لنا: تعويض دُفع عن تالفة، أو تاجر احتفظ بتعويض ما وُجد، أو تسليم جزئي دفعنا
 * فرقه. وما يحدث في التعويض أو عند شركة التوصيل بعد ذلك يغيّر ما دفعناه عنها.
 */
import { type CaseKind, GOODS_ARRIVE_DAYS, isTotalLoss, OBJECTION_ROUNDS } from "@dahab/shared";
import { and, eq, notInArray, sql } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { companyGoods, goodsDecisions } from "../../db/schema/index.ts";
import { AppError, invalidField } from "../../lib/errors.ts";
import type { CaseRow, Who } from "../cases/case-file.ts";
import { type CompensationRow, objectBy } from "../compensations/compensation-rules.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import { isPaidByCarrier } from "./goods-bearers.ts";
import { addGoodsEvent, type GoodsRow, saveGoods } from "./goods-file.ts";

/** قضايا التالف: البضاعة عندنا، ومكانها المخزن */
const DAMAGED: readonly CaseKind[] = [
  "damaged",
  "damaged_at_door",
  "return_damaged",
  "opened_parcel",
];

const arriveBy = () => new Date(Date.now() + GOODS_ARRIVE_DAYS * 86_400_000);
const freeAt = (row: CompensationRow): Date | null =>
  row.round < OBJECTION_ROUNDS ? objectBy(row) : row.approvedAt;

const aboutClaim = (row: CompensationRow) => ({
  ...{ compensationId: row.id, caseId: row.caseId, shipmentId: row.shipmentId },
  ...{ merchantId: row.merchantId, merchantName: row.merchantName },
  ...{ branchId: row.branchId, cost: row.paidAmount, freeAt: freeAt(row) },
});

const add = (tx: Tx, values: typeof companyGoods.$inferInsert): Promise<GoodsRow> =>
  elevated(tx, async () => onlyRow(await tx.insert(companyGoods).values(values).returning()));

/** البضاعة التي صارت لنا من هذه الشحنة. null إذا بقيت لتاجرها */
export const goodsOf = (tx: Tx, shipmentId: number): Promise<GoodsRow | null> =>
  elevated(tx, async () => {
    const [row] = await tx
      .select()
      .from(companyGoods)
      .where(
        and(
          eq(companyGoods.shipmentId, shipmentId),
          notInArray(companyGoods.status, ["returned", "given"]),
        ),
      );
    return row ?? null;
  });

/** دخل التعويض مستحق تاجرها. قد يكون ثاني مرة بعد قبول اعتراضه، فيزيد ما دفعناه وحده */
export async function followPaid(
  tx: Tx,
  row: CompensationRow,
  { kind }: Pick<CaseRow, "kind">,
): Promise<void> {
  const { cost, freeAt } = aboutClaim(row);
  const [known] = await elevated(tx, () =>
    tx
      .update(companyGoods)
      .set({ cost, freeAt })
      .where(eq(companyGoods.compensationId, row.id))
      .returning({ id: companyGoods.id }),
  );
  if (known || !isTotalLoss(row.reason) || !DAMAGED.includes(kind)) return;
  await add(tx, {
    ...{ ...aboutClaim(row), kind: "damaged", status: "awaited", arriveBy: arriveBy() },
  });
}

/** اختار التاجر المبلغ، أو لم يجب. هي في المخزن الذي مُسحت فيه، ومن وجدها يحفظها */
export async function keepFound(
  tx: Tx,
  row: CompensationRow,
  { branchId, openedBy, openedByName, openedAt }: CaseRow,
): Promise<void> {
  const goods = await add(tx, {
    ...{ ...aboutClaim(row), kind: "found", status: "stored" },
    ...{ heldAtId: branchId ?? row.branchId, storedAt: openedAt },
    ...{ keptBy: openedBy, keptByName: openedByName },
  });
  if (await isPaidByCarrier(tx, goods)) await saveGoods(tx, goods.id, { status: "theirs" });
}

/** دفعنا فرق ما لم يُسلَّم، فالقطع الباقية لنا. بعهدة الشركة حتى يستلمها مخزننا */
export async function expectLeftover(
  tx: Tx,
  { id, merchantId, merchantName, currentBranchId }: ShipmentRow,
  { caseId, carrierId, cost }: { caseId: number; carrierId: number; cost: number },
): Promise<void> {
  await add(tx, {
    ...{ kind: "leftover", status: "awaited", shipmentId: id, branchId: currentBranchId },
    ...{ merchantId, merchantName, caseId, carrierId, cost, arriveBy: arriveBy() },
  });
}

/** قبل أن تُحسب قيمتها على الشركة: ما بيعت به لا يُحسب، وما صدر فيه قرار لا يصير لها */
export async function assertChargeable(tx: Tx, shipmentId: number, amount: number): Promise<void> {
  const goods = await goodsOf(tx, shipmentId);
  if (!goods) return;
  const { isDecided, soldFor } = await soldOf(tx, goods.id);
  if (isDecided && amount >= goods.cost) {
    throw new AppError(409, "goods_decided", "صدر قرار ببيع هذه البضاعة أو إتلافها. ألغه أولاً");
  }
  if (soldFor > 0 && amount > goods.cost - soldFor) {
    throw invalidField("amount", "بيعت البضاعة، فلا يُحسب عليها أكثر مما بقي من قيمتها");
  }
}

/** دفعت قيمتها كلها، فالبضاعة لها. ما لم يصل مخزننا بقي عندها */
export async function followCarrierCharge(tx: Tx, shipmentId: number, actor: Who): Promise<void> {
  const goods = await goodsOf(tx, shipmentId);
  if (!goods || !["awaited", "stored"].includes(goods.status)) return;
  if (!(await isPaidByCarrier(tx, goods))) return;
  if (goods.status === "stored") {
    await saveGoods(tx, goods.id, { status: "theirs" });
    await cancelProposal(tx, goods.id, actor);
    return;
  }
  await saveGoods(tx, goods.id, { status: "given", endedAt: new Date() });
  await addGoodsEvent(tx, { goodsId: goods.id }, "hand_over", actor, "دفعت قيمتها وهي عندها");
}

/** ما اقتُرح قبل أن تصير لغيرنا. وما وُفق عليه منعه assertChargeable */
async function cancelProposal(tx: Tx, goodsId: number, actor: Who): Promise<void> {
  const [cancelled] = await elevated(tx, () =>
    tx
      .update(goodsDecisions)
      .set({ status: "cancelled", endedAt: new Date() })
      .where(and(eq(goodsDecisions.goodsId, goodsId), eq(goodsDecisions.status, "waiting")))
      .returning({ id: goodsDecisions.id }),
  );
  if (!cancelled) return;
  const about = { goodsId, decisionId: cancelled.id };
  await addGoodsEvent(tx, about, "cancel", actor, "دفعت شركة التوصيل قيمتها، فصارت لها");
}

/** ما بيعت به، وهل صدر فيها قرار */
export const soldOf = (tx: Tx, goodsId: number) =>
  elevated(tx, async () =>
    onlyRow(
      await tx
        .select({
          isDecided: sql<boolean>`coalesce(bool_or(${goodsDecisions.status} = 'approved'), false)`,
          soldFor: sql<number>`coalesce(sum(${goodsDecisions.soldFor})
            filter (where ${goodsDecisions.status} = 'done'), 0)`.mapWith(Number),
        })
        .from(goodsDecisions)
        .where(eq(goodsDecisions.goodsId, goodsId)),
    ),
  );
