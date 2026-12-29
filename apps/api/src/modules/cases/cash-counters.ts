/** من عدّ النقد الذي ظهر فيه الفرق: عند المندوب، أو في الصندوق، أو في نقل بين مكانين */
import { inArray, or } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { cashCounts } from "../../db/schema/index.ts";
import type { CaseRow } from "./case-file.ts";

type Counted = Pick<CaseRow, "id" | "closingId" | "boxCheckId" | "transferId">;

const idsOf = (rows: readonly Counted[], key: "closingId" | "boxCheckId" | "transferId") =>
  rows.flatMap((row) => row[key] ?? []);

export async function countersOf(tx: Tx, rows: readonly Counted[]): Promise<Map<number, string[]>> {
  const counted = rows.filter(
    ({ closingId, boxCheckId, transferId }) => closingId ?? boxCheckId ?? transferId,
  );
  if (counted.length === 0) return new Map();
  const counts = await elevated(tx, () =>
    tx
      .select({
        closingId: cashCounts.closingId,
        boxCheckId: cashCounts.boxCheckId,
        transferId: cashCounts.transferId,
        countedBy: cashCounts.countedBy,
      })
      .from(cashCounts)
      .where(
        or(
          inArray(cashCounts.closingId, idsOf(counted, "closingId")),
          inArray(cashCounts.boxCheckId, idsOf(counted, "boxCheckId")),
          inArray(cashCounts.transferId, idsOf(counted, "transferId")),
        ),
      ),
  );
  return new Map(
    counted.map((row) => [
      row.id,
      counts
        .filter(
          (count) =>
            (row.closingId !== null && count.closingId === row.closingId) ||
            (row.boxCheckId !== null && count.boxCheckId === row.boxCheckId) ||
            (row.transferId !== null && count.transferId === row.transferId),
        )
        .map(({ countedBy }) => countedBy),
    ]),
  );
}
