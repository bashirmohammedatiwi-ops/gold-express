/** ظهرت الشحنة أو عاد راجعها فأُغلقت قضيتها، وما زال فيها طلب مال للتاجر. ينتقل إلى قضية تناسبه */
import { type CaseKind, isFeeReason } from "@dahab/shared";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { cases, compensations } from "../../db/schema/index.ts";
import { openCase } from "../cases/case-file.ts";
import { followClaims, LIVE, saveCompensation } from "./compensation-file.ts";

/** من يناديها أغلق القضية */
export async function moveClaims(tx: Tx, fromId: number): Promise<void> {
  const live = await elevated(tx, () =>
    tx
      .select()
      .from(compensations)
      .where(and(eq(compensations.caseId, fromId), inArray(compensations.status, LIVE)))
      .orderBy(compensations.id)
      .for("update"),
  );
  for (const { id, reason, shipmentId } of live) {
    const caseId = await caseFor(tx, fromId, shipmentId, isFeeReason(reason));
    await saveCompensation(tx, id, { caseId });
    await followClaims(tx, caseId);
  }
}

/** قضيتها المفتوحة من النوع نفسه، أو جديدة بأطراف الأولى. فمن فتحها أو كان طرفاً فيها لا يقرر في هذه أيضاً */
async function caseFor(tx: Tx, fromId: number, shipmentId: number, isFee: boolean) {
  const kind: CaseKind = isFee ? "wrong_fee" : "damaged";
  const { from, open } = await elevated(tx, async () => ({
    from: onlyRow(await tx.select().from(cases).where(eq(cases.id, fromId))),
    open: await tx
      .select({ id: cases.id })
      .from(cases)
      .where(and(eq(cases.shipmentId, shipmentId), eq(cases.kind, kind), isNull(cases.closedAt))),
  }));
  if (open[0]) return open[0].id;
  return openCase(tx, {
    kind,
    shipmentId,
    merchantId: from.merchantId,
    branchId: from.branchId,
    otherBranchId: from.otherBranchId,
    holder: { id: from.heldById, name: from.heldByName ?? "" },
    isAboutManager: from.isPrivate,
    value: from.value,
    note: `انتهت القضية ${fromId}، وبقي فيها ${isFee ? "ردّ الأجرة" : "تعويض لتاجرها"}`,
    actor: from.openedBy === null ? null : { id: from.openedBy, fullName: from.openedByName ?? "" },
  });
}
