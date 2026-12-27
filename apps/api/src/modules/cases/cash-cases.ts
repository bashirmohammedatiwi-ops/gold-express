/** فتح قضية بفرق ظهر عند عدّ النقد، وقضية المندوب الذي انقطع */
import type { CaseKind } from "@dahab/shared";
import { and, eq, isNull } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { cases } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { type CaseRow, closeCase, openCase, type Who } from "./case-file.ts";

interface CashDifference {
  /** ما ظهر فيه الفرق */
  subject:
    | { closingId: number }
    | { transferId: number }
    | { boxCheckId: number }
    /** صندوق أو مندوب ليلة نقل فرعه من النظام القديم */
    | { openingId: number }
    /** أُلغي تسليمها بعد أن وصل نقدها، فبقي أمانة لصاحبه */
    | { shipmentId: number };
  branchId: number | null;
  /** المعدود ناقص المطلوب. لا قضية إذا تطابقا */
  difference: number;
  /** بلا رقم لشركة توصيل: ليست من موظفينا */
  holder: { id: string | null; name: string };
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

/** بلّغ أنه فقد نقداً، ثم عُدّ ما معه: الناقص له قضيته، والمطابق يعني أنه وجده */
export async function closeLostCash(
  tx: Tx,
  actor: Actor,
  courierId: string,
  isShort: boolean,
): Promise<void> {
  const [row] = await openAbout(tx, courierId, "cash_lost");
  if (!row) return;
  await closeCase(tx, row, {
    outcome: isShort ? "counted_short" : "cash_found",
    actor,
    note: null,
  });
}

/** قضيته المفتوحة من هذا النوع، مقفلة */
export const openAbout = (tx: Tx, courierId: string, kind: CaseKind): Promise<CaseRow[]> =>
  elevated(tx, () =>
    tx
      .select()
      .from(cases)
      .where(and(eq(cases.kind, kind), eq(cases.heldById, courierId), isNull(cases.closedAt)))
      .orderBy(cases.id)
      .for("update"),
  );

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
