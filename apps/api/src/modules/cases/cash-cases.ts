/** فتح قضية بفرق ظهر عند عدّ النقد، وقضية المندوب الذي انقطع */
import { and, eq, isNull } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { cases } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";

interface CashDifference {
  /** ما ظهر فيه الفرق */
  subject:
    | { closingId: number }
    | { transferId: number }
    | { boxCheckId: number }
    /** أُلغي تسليمها بعد أن وصل نقدها، فبقي أمانة لصاحبه */
    | { shipmentId: number };
  branchId: number | null;
  /** المعدود ناقص المطلوب. لا قضية إذا تطابقا */
  difference: number;
  holder: { id: string; name: string };
  actor: Actor;
  note: string;
}

export async function openCashCase(tx: Tx, about: CashDifference): Promise<void> {
  const { subject, branchId, difference, holder, actor, note } = about;
  if (difference === 0) return;
  await elevated(tx, () =>
    tx.insert(cases).values({
      ...subject,
      kind: difference < 0 ? "cash_shortage" : "cash_surplus",
      branchId,
      heldById: holder.id,
      heldByName: holder.name,
      value: Math.abs(difference),
      note,
      openedBy: actor.id,
      openedByName: actor.fullName,
    }),
  );
}

export const isAbsenceOf = (courierId: string) =>
  and(eq(cases.kind, "courier_absent"), eq(cases.heldById, courierId), isNull(cases.closedAt));

/** أقفل نقده بنفسه، أو أُقفل حسابه إدارياً. لا أثر له إذا لم ينقطع */
export const closeAbsence = (
  tx: Tx,
  actor: Actor,
  courierId: string,
  outcome: "came_back" | "settled",
  note: string | null = null,
) =>
  elevated(tx, () =>
    tx
      .update(cases)
      .set({ outcome, closedAt: new Date(), closedBy: actor.id, decisionNote: note })
      .where(isAbsenceOf(courierId)),
  );
