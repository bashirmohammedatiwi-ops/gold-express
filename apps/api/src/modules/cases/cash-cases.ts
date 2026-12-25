/** فتح قضية بفرق ظهر عند عدّ النقد، وقضية المندوب الذي انقطع */
import { and, eq, isNull } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { cases } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { closeCase, openCase, type Who } from "./case-file.ts";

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
  actor: Who;
  note: string;
}

export async function openCashCase(tx: Tx, about: CashDifference): Promise<void> {
  const { subject, difference, ...rest } = about;
  if (difference === 0) return;
  await openCase(tx, {
    ...subject,
    ...rest,
    kind: difference < 0 ? "cash_shortage" : "cash_surplus",
    value: Math.abs(difference),
  });
}

export const isAbsenceOf = (courierId: string) =>
  and(eq(cases.kind, "courier_absent"), eq(cases.heldById, courierId), isNull(cases.closedAt));

/** أقفل نقده بنفسه، أو أُقفل حسابه إدارياً. لا أثر له إذا لم ينقطع */
export async function closeAbsence(
  tx: Tx,
  actor: Actor,
  courierId: string,
  outcome: "came_back" | "settled",
  note: string | null = null,
): Promise<void> {
  const [row] = await elevated(tx, () =>
    tx.select().from(cases).where(isAbsenceOf(courierId)).for("update"),
  );
  if (row) await closeCase(tx, row, { outcome, actor, note });
}
