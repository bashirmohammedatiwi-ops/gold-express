import { aliasedTable, and, eq, gt, inArray, isNull, notExists, sql } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { merchantDues } from "../../db/schema/index.ts";

/** إذا دُفع حق التاجر يبقى سطره، ويُكتب إلغاؤه في سطر بعده */
export function deliveryStands(tx: Tx) {
  const undone = aliasedTable(merchantDues, "undone");
  const reversed = tx
    .select({ id: undone.id })
    .from(undone)
    .where(
      and(
        eq(undone.shipmentId, merchantDues.shipmentId),
        inArray(undone.kind, ["delivery_undone", "delivery_cancelled"]),
        gt(undone.id, merchantDues.id),
      ),
    );
  return sql<boolean>`${isNull(merchantDues.voidAt)} and ${notExists(reversed)}`;
}
