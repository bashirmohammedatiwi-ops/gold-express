/** عدّ واحد بالفئات: ما يُسأل عنه معه في فرع يعمل بنظامين، وكيف يُقرأ بعده */
import { type CashCount, type OldSystemCount, usesOldSystem } from "@dahab/shared";
import { eq } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { branches, type cashCounts } from "../../db/schema/index.ts";
import { invalidField } from "../../lib/errors.ts";

type CountRow = typeof cashCounts.$inferSelect;

export const viewCount = (row: CountRow): CashCount => ({
  notes: row.notes,
  total: row.total,
  countedByName: row.countedByName,
  at: row.at.toISOString(),
  oldSystem:
    row.isOldCounted === null
      ? null
      : { isCounted: row.isOldCounted, witnessName: row.oldWitnessName },
});

export type OldAnswer = Pick<CountRow, "isOldCounted" | "oldWitnessName">;
/** لا نظام قديماً في الفرع، أو عدّ لم يعدّه أحد: صندوق أُفرغ أمام شاهده */
export const NOT_ASKED: OldAnswer = { isOldCounted: null, oldWitnessName: null };

/**
 * في الفرع نقد نظامين، والعدّ هنا للجديد وحده. نقد القديم الذي لا يُعدّ في الجلسة نفسها يسد نقصاً هنا
 * ثم يعود، فيُسأل عنه كل مرة ويُكتب الجواب ومن حضر. غيره من الفروع لا يُسأل.
 */
export async function oldSystemAnswer(
  tx: Tx,
  branchId: number | null,
  answer: OldSystemCount | null | undefined,
): Promise<OldAnswer> {
  if (branchId === null) return NOT_ASKED;
  const [branch] = await elevated(tx, () =>
    tx.select({ stage: branches.stage }).from(branches).where(eq(branches.id, branchId)),
  );
  if (!branch || !usesOldSystem(branch.stage)) return NOT_ASKED;
  if (!answer) throw invalidField("oldSystem", "هل عُدّ نقد النظام القديم في الجلسة نفسها؟");
  return {
    isOldCounted: answer.isCounted,
    oldWitnessName: answer.isCounted ? answer.witnessName : null,
  };
}
