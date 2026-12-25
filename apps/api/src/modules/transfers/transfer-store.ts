/** ما يُقرأ ويُكتب في كل خطوة من نقل النقد */
import { type AuditAction, type NoteCounts, type RemitSums, totalOf } from "@dahab/shared";
import { eq } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { cashCounts, cashTransfers, cashTransferWitnesses } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { boxOf, lockBox } from "../../lib/ledger.ts";
import { remitSums } from "./remit-sums.ts";
import type { TransferRow } from "./transfer-rules.ts";
import { countsOf } from "./transfer-view.ts";

/** التوريد يترك في الفرع ما يحتاجه. وغيره يُقاس على صندوق المرسل وحده */
export async function sumsOf(tx: Tx, actor: Actor, row: TransferRow): Promise<RemitSums> {
  if (row.kind === "remit") return remitSums(tx, row.branchId, actor.id);
  const own = await lockBox(tx, boxOf(actor));
  return { boxes: own, own, float: 0, payouts: 0, flagged: 0 };
}

export function countedBefore({ id, required, sums }: TransferRow) {
  if (required === null || sums === null) throw new Error(`transfer ${id} was not counted`);
  return { required, sums };
}

export async function addCount(
  tx: Tx,
  actor: Actor,
  transferId: number,
  side: "send" | "receive",
  notes: NoteCounts,
): Promise<number> {
  const total = totalOf(notes);
  await tx.insert(cashCounts).values({
    transferId,
    side,
    position: (await countsOf(tx, transferId, side)).length + 1,
    notes,
    total,
    countedBy: actor.id,
    countedByName: actor.fullName,
  });
  return total;
}

export const insert = (tx: Tx, values: typeof cashTransfers.$inferInsert) =>
  elevated(tx, async () => {
    const [row] = await tx.insert(cashTransfers).values(values).onConflictDoNothing().returning();
    return row;
  });
export const save = (tx: Tx, id: number, values: Partial<typeof cashTransfers.$inferInsert>) =>
  elevated(tx, () => tx.update(cashTransfers).set(values).where(eq(cashTransfers.id, id)));
export const dropWitnesses = (tx: Tx, transferId: number) =>
  elevated(tx, () =>
    tx.delete(cashTransferWitnesses).where(eq(cashTransferWitnesses.transferId, transferId)),
  );

export const log = (
  tx: Tx,
  actor: Actor,
  meta: RequestMeta,
  action: AuditAction,
  row: TransferRow,
  after: Record<string, unknown>,
) =>
  writeAudit(tx, meta, {
    actor,
    action,
    entity: { id: row.id, label: row.kind === "handover" ? "تسليم صندوق" : "نقد الفرع" },
    branchId: row.branchId,
    after,
  });
