/** أُعلن فقدان شحنة أو تلفها: يُنشأ طلب تعويضها وحده. وإذا ظهرت بعده يُلغى، أو يُسأل التاجر */
import {
  approvalFor,
  CASE_KINDS,
  type CaseKind,
  problemOf,
  reaches,
  suggestFor,
} from "@dahab/shared";
import { and, eq, isNull, notInArray } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { cases, compensations } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError, forbidden } from "../../lib/errors.ts";
import type { ShipmentHappening } from "../../lib/events.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { closeCase, lockCase } from "../cases/case-file.ts";
import { openCasesOf, openShipmentCase } from "../cases/shipment-cases.ts";
import { goodsOf } from "../company-goods/goods-sources.ts";
import type { OperationsService } from "../shipments/operations.service.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import { addStep, propose, saveCompensation } from "./compensation-file.ts";
import type { CompensationRow } from "./compensation-rules.ts";
import { moveClaims } from "./move-claims.ts";

/** يُبحث عنها، فظهورها يغيّر القرار. والتالفة موجودة أصلاً */
const SEARCHED: readonly CaseKind[] = ["missing", "late_return", "no_movement"];
const PAYABLE_KINDS = CASE_KINDS.filter((kind) => problemOf(kind).compensates);

export async function followLoss(tx: Tx, happening: ShipmentHappening): Promise<void> {
  const { type, before, after, actor, note } = happening;
  if (type !== "declare_lost" || !before) return;
  const suggestion = suggestFor(after, after.direction === "return");
  if (actor) await assertMayDeclare(tx, actor, after, suggestion.amount);
  if (await liveGoodsClaim(tx, after.id)) return;
  const reason = note ?? "أُعلن فقدانها";
  const [open] = await openCasesOf(tx, after.id, PAYABLE_KINDS);
  const caseId =
    open?.id ?? (await openShipmentCase(tx, before, { kind: "missing", actor, note: reason }));
  const about = await lockCase(tx, caseId);
  await propose(tx, about, after, {
    ...suggestion,
    isMass: await isInAccident(tx, about.branchId),
    involvesManager: about.isPrivate,
    note: reason,
    actor,
  });
}

/** قبل انتهاء مدة البحث يعلنها من توافق حدوده قيمتها، ومن فوقه لما زاد */
async function assertMayDeclare(tx: Tx, actor: Actor, row: ShipmentRow, amount: number | null) {
  const { rules } = await workplaceOf(tx, row.currentBranchId);
  const claim = { amount: amount ?? 0, monthTotal: 0, isMass: false, involvesManager: false };
  if (!reaches(actor.scope, approvalFor(claim, rules).scope)) {
    throw forbidden("قيمتها فوق حد موافقتك، فيعلن فقدانها من فوقك");
  }
}

/** حادث مفتوح في الفرع: تعويضاته يوافق عليها شخصان في الإدارة */
const isInAccident = async (tx: Tx, branchId: number | null): Promise<boolean> =>
  branchId !== null &&
  (await elevated(tx, () =>
    tx.$count(
      cases,
      and(eq(cases.kind, "accident"), eq(cases.branchId, branchId), isNull(cases.closedAt)),
    ),
  )) > 0;

/** بلا فرق بين ما دُفع وما ينتظر */
export const liveGoodsClaim = (tx: Tx, shipmentId: number): Promise<CompensationRow | undefined> =>
  elevated(tx, async () => {
    const [row] = await tx
      .select()
      .from(compensations)
      .where(
        and(
          eq(compensations.shipmentId, shipmentId),
          notInArray(compensations.reason, ["delay", "fee"]),
          notInArray(compensations.status, ["rejected", "taken_back"]),
        ),
      )
      .for("update");
    return row;
  });

/**
 * مُسحت شحنة أُعلن فقدانها. قبل أن يوافق أحد على تعويضها تعود لعملها ويُلغى.
 * وبعده يختار التاجر، فتبقى جانباً حتى يصل جوابه.
 */
export async function receiveLost(
  tx: Tx,
  actor: Actor,
  row: ShipmentRow,
  operations: OperationsService,
): Promise<ShipmentRow> {
  if (await goodsOf(tx, row.id)) {
    throw new AppError(409, "wrong_status", "صارت للشركة. مكانها صفحة «بضاعة الشركة»");
  }
  const claim = await liveGoodsClaim(tx, row.id);
  if (claim && !SEARCHED.includes((await lockCase(tx, claim.caseId)).kind)) {
    throw new AppError(409, "wrong_status", "أُعلن تلفها، ومكانها مخزن التالف");
  }
  if (claim && claim.status !== "proposed") {
    if ((await openCasesOf(tx, row.id, ["found_after_payment"])).length === 0) {
      await openShipmentCase(tx, row, {
        kind: "found_after_payment",
        actor,
        note: "مُسحت في المخزن بعد الموافقة على تعويضها",
        branchId: actor.branchId,
      });
    }
    return row;
  }
  const note = "وُجدت قبل دفع تعويضها";
  if (claim) {
    const ended = await saveCompensation(tx, claim.id, { status: "rejected", endedAt: new Date() });
    await addStep(tx, ended, "reject", null, note);
  }
  for (const { id } of await openCasesOf(tx, row.id, SEARCHED)) {
    await closeCase(tx, await lockCase(tx, id), { outcome: "found", actor, note });
    await moveClaims(tx, id);
  }
  return operations.apply(tx, actor, row, { operation: "recover" });
}
